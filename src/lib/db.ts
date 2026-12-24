// Data layer: one shared libSQL client, versioned schema migrations and typed query helpers.
//
// Schema history
//   v1  flat tables with app-enforced references (users, sessions, api_keys, request_logs, showcase)
//   v2  normalized schema: foreign keys with explicit delete actions, CHECK constraints, a
//       `log_sources` lookup table, typed Showcase sampling columns instead of `params_json`,
//       a reserved `official` account for starter stories, and an atomic rate-limit event table.
//   v3  account security and moderation: TOTP enrollment columns on `users`, hashed one-time
//       recovery codes, a public `session_id` and `user_agent` on `sessions`, and hidden flags
//       plus a `showcase_reports` table for moderator review.
//
// Local development uses .data/qriosera.db; production mounts QRIOSERA_DATA_DIR or sets
// TURSO_DATABASE_URL (+ TURSO_AUTH_TOKEN). Existing v1 databases are migrated in place, once,
// inside a transaction on first use; v2 databases upgrade incrementally to v3.

import { createClient, type Client, type InStatement, type InValue, type ResultSet } from "@libsql/client";
import fs from "node:fs";
import path from "node:path";
import { parseShowcaseParamsJson } from "./showcase-params";

export const SCHEMA_VERSION = 3;
export const SCHEMA_MIGRATION_V2 = "normalized_schema";
export const SCHEMA_MIGRATION_V3 = "two_factor_sessions_moderation";

/** Reserved system account that owns the official Showcase starter stories. */
export const OFFICIAL_USER_ID = "official";
export const OFFICIAL_USER_EMAIL = "official@qriosera.invalid";
export const OFFICIAL_USER_NAME = "QrioSera";
/** 2025-01-01T00:00:00Z: stable timestamp for seeded rows so migrations stay deterministic. */
const SEED_CREATED_AT = 1735689600000;
// scrypt hash of a discarded random secret. The format is valid so login timing stays uniform,
// but no password is known for this account and it can never be signed into.
const OFFICIAL_PASSWORD_HASH =
  "scrypt$16384$8$1$zSXsOqXh2uTdY8tD4uULzw$FZ228-qQd94q3plJVksaFlnjFYQfEZ0Emwf99Q4MfPRV2t4yeL8kIFSTbm13CjQF4KG8bXTXkw2XGrAVrCaA7Q";

const LOG_SOURCES: ReadonlyArray<{ id: string; label: string }> = [
  { id: "api", label: "API" },
  { id: "playground", label: "Playground" },
  { id: "demo", label: "Public demo" },
];

const TABLES_V2: string[] = [
  `CREATE TABLE schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at INTEGER NOT NULL
  )`,
  `CREATE TABLE log_sources (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL
  )`,
  `CREATE TABLE users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE
      CHECK (length(email) BETWEEN 3 AND 254 AND email = lower(email) AND instr(email, '@') > 1),
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
    password_hash TEXT NOT NULL CHECK (length(password_hash) > 0),
    created_at INTEGER NOT NULL CHECK (created_at > 0)
  )`,
  `CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY CHECK (length(token_hash) = 64),
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL CHECK (created_at > 0),
    expires_at INTEGER NOT NULL CHECK (expires_at > created_at)
  )`,
  `CREATE TABLE api_keys (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 48),
    prefix TEXT NOT NULL CHECK (length(prefix) BETWEEN 8 AND 32),
    last4 TEXT NOT NULL CHECK (length(last4) = 4),
    key_hash TEXT NOT NULL UNIQUE CHECK (length(key_hash) > 0),
    created_at INTEGER NOT NULL CHECK (created_at > 0),
    last_used_at INTEGER,
    revoked_at INTEGER,
    rate_limit_rpm INTEGER NOT NULL DEFAULT 20 CHECK (rate_limit_rpm > 0),
    CHECK (revoked_at IS NULL OR revoked_at >= created_at)
  )`,
  `CREATE TABLE request_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    key_id TEXT REFERENCES api_keys(id) ON DELETE SET NULL,
    -- Display snapshot so a log keeps its key label after the key row is deleted.
    key_name TEXT CHECK (key_name IS NULL OR length(key_name) <= 48),
    key_prefix TEXT CHECK (key_prefix IS NULL OR length(key_prefix) BETWEEN 8 AND 32),
    source TEXT NOT NULL REFERENCES log_sources(id),
    client_hash TEXT CHECK (client_hash IS NULL OR length(client_hash) BETWEEN 1 AND 128),
    created_at INTEGER NOT NULL CHECK (created_at > 0),
    status INTEGER NOT NULL CHECK (status BETWEEN 100 AND 599),
    error_code TEXT CHECK (error_code IS NULL OR length(error_code) <= 64),
    prompt_tokens INTEGER NOT NULL DEFAULT 0 CHECK (prompt_tokens >= 0),
    completion_tokens INTEGER NOT NULL DEFAULT 0 CHECK (completion_tokens >= 0),
    latency_ms INTEGER NOT NULL DEFAULT 0 CHECK (latency_ms >= 0),
    prompt_preview TEXT CHECK (prompt_preview IS NULL OR length(prompt_preview) <= 140)
  )`,
  `CREATE TABLE showcase (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    author_name TEXT NOT NULL CHECK (length(author_name) BETWEEN 1 AND 60),
    title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 70),
    prompt TEXT NOT NULL CHECK (length(prompt) BETWEEN 1 AND 500),
    continuation TEXT NOT NULL CHECK (length(continuation) BETWEEN 1 AND 4000),
    max_new_tokens INTEGER NOT NULL CHECK (max_new_tokens BETWEEN 1 AND 300),
    temperature REAL NOT NULL CHECK (temperature >= 0.1 AND temperature <= 1.5),
    top_k INTEGER NOT NULL CHECK (top_k BETWEEN 1 AND 200),
    prompt_tokens INTEGER NOT NULL DEFAULT 0 CHECK (prompt_tokens >= 0),
    completion_tokens INTEGER NOT NULL DEFAULT 0 CHECK (completion_tokens >= 0),
    created_at INTEGER NOT NULL CHECK (created_at > 0)
  )`,
  `CREATE TABLE rate_limit_events (
    bucket TEXT NOT NULL CHECK (length(bucket) BETWEEN 1 AND 160),
    event_id TEXT NOT NULL CHECK (length(event_id) BETWEEN 1 AND 64),
    created_at INTEGER NOT NULL CHECK (created_at > 0),
    expires_at INTEGER NOT NULL CHECK (expires_at > created_at),
    PRIMARY KEY (bucket, event_id)
  ) WITHOUT ROWID`,
];

const INDEXES_V2: string[] = [
  `CREATE INDEX idx_sessions_user ON sessions(user_id)`,
  `CREATE INDEX idx_sessions_expires ON sessions(expires_at)`,
  `CREATE INDEX idx_keys_user ON api_keys(user_id)`,
  `CREATE INDEX idx_logs_user ON request_logs(user_id, created_at)`,
  `CREATE INDEX idx_logs_key ON request_logs(key_id, created_at)`,
  `CREATE INDEX idx_logs_client ON request_logs(client_hash, created_at)`,
  `CREATE INDEX idx_logs_created ON request_logs(created_at)`,
  `CREATE INDEX idx_showcase_created ON showcase(created_at)`,
  `CREATE INDEX idx_showcase_user ON showcase(user_id)`,
  `CREATE INDEX idx_rate_events_expires ON rate_limit_events(expires_at)`,
  `CREATE INDEX idx_rate_events_bucket ON rate_limit_events(bucket, created_at)`,
];

/** The exact v2 schema statements, exported so migration tests can build a v2 fixture. */
export const SCHEMA_V2_STATEMENTS: readonly string[] = [...TABLES_V2, ...INDEXES_V2];

const COLUMNS_V3: string[] = [
  "ALTER TABLE users ADD COLUMN totp_secret TEXT",
  "ALTER TABLE users ADD COLUMN totp_enabled_at INTEGER",
  "ALTER TABLE users ADD COLUMN totp_last_step INTEGER",
  "ALTER TABLE sessions ADD COLUMN session_id TEXT",
  "ALTER TABLE sessions ADD COLUMN user_agent TEXT CHECK (user_agent IS NULL OR length(user_agent) <= 200)",
  "ALTER TABLE showcase ADD COLUMN hidden_at INTEGER",
  "ALTER TABLE showcase ADD COLUMN hidden_reason TEXT CHECK (hidden_reason IS NULL OR length(hidden_reason) <= 200)",
];

// Sessions created before v3 have no public id; give each one a random, non-secret id so the
// owner can list and revoke it from Settings without ever exposing the token hash.
const BACKFILL_V3: string[] = [
  "UPDATE sessions SET session_id = 'ses_' || lower(hex(randomblob(12))) WHERE session_id IS NULL",
];

const TABLES_V3: string[] = [
  `CREATE TABLE user_recovery_codes (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash TEXT NOT NULL CHECK (length(code_hash) = 64),
    created_at INTEGER NOT NULL CHECK (created_at > 0),
    used_at INTEGER,
    PRIMARY KEY (user_id, code_hash)
  ) WITHOUT ROWID`,
  `CREATE TABLE showcase_reports (
    id TEXT PRIMARY KEY,
    showcase_id TEXT NOT NULL REFERENCES showcase(id) ON DELETE CASCADE,
    reporter_hash TEXT NOT NULL CHECK (length(reporter_hash) BETWEEN 1 AND 128),
    reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 300),
    created_at INTEGER NOT NULL CHECK (created_at > 0),
    resolved_at INTEGER,
    resolution TEXT CHECK (resolution IS NULL OR resolution IN ('hidden', 'dismissed')),
    CHECK ((resolved_at IS NULL) = (resolution IS NULL))
  )`,
];

const INDEXES_V3: string[] = [
  `CREATE UNIQUE INDEX idx_sessions_session_id ON sessions(session_id)`,
  `CREATE INDEX idx_showcase_reports_showcase ON showcase_reports(showcase_id, created_at)`,
  `CREATE INDEX idx_showcase_reports_open ON showcase_reports(resolved_at, created_at)`,
];

const LEGACY_TABLES = ["users", "sessions", "api_keys", "request_logs", "showcase"] as const;
const LEGACY_INDEXES = [
  "idx_sessions_user",
  "idx_keys_user",
  "idx_logs_user",
  "idx_logs_key",
  "idx_logs_client",
  "idx_showcase_created",
  "idx_showcase_user",
];

type Executor = Pick<Client, "execute">;
type DbTransaction = Awaited<ReturnType<Client["transaction"]>>;

function openClient(): Client {
  const url = process.env.TURSO_DATABASE_URL || process.env.LIBSQL_URL;
  if (url) {
    return createClient({
      url,
      authToken: process.env.TURSO_AUTH_TOKEN || process.env.LIBSQL_AUTH_TOKEN,
    });
  }
  // Local development: a SQLite file next to the project.
  // Production containers mount a persistent volume and set QRIOSERA_DATA_DIR.
  // Vercel's filesystem is read-only except for /tmp, so use that there (non-persistent fallback).
  const dir =
    process.env.QRIOSERA_DATA_DIR?.trim() || (process.env.VERCEL ? "/tmp" : path.join(process.cwd(), ".data"));
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "qriosera.db").replace(/\\/g, "/");
  return createClient({ url: `file:${file}` });
}

function mapRows<T>(columns: string[], rows: ReadonlyArray<ArrayLike<unknown>>): T[] {
  return rows.map((row) => {
    const out: Record<string, unknown> = {};
    columns.forEach((col, i) => {
      out[col] = row[i];
    });
    return out as T;
  });
}

async function selectAll<T>(exec: Executor, sql: string, args: InValue[] = []): Promise<T[]> {
  const res: ResultSet = await exec.execute({ sql, args });
  return mapRows<T>(res.columns, res.rows);
}

async function listTables(exec: Executor): Promise<Set<string>> {
  const rows = await selectAll<{ name: string }>(exec, "SELECT name FROM sqlite_master WHERE type = 'table'");
  return new Set(rows.map((r) => r.name));
}

async function seedReferenceRows(exec: Executor): Promise<void> {
  for (const source of LOG_SOURCES) {
    await exec.execute({
      sql: "INSERT OR IGNORE INTO log_sources (id, label) VALUES (?, ?)",
      args: [source.id, source.label],
    });
  }
  await exec.execute({
    sql: `INSERT OR IGNORE INTO users (id, email, name, password_hash, created_at)
          VALUES (?, ?, ?, ?, ?)`,
    args: [OFFICIAL_USER_ID, OFFICIAL_USER_EMAIL, OFFICIAL_USER_NAME, OFFICIAL_PASSWORD_HASH, SEED_CREATED_AT],
  });
}

async function createTablesV2(exec: Executor): Promise<void> {
  for (const statement of TABLES_V2) await exec.execute(statement);
  for (const statement of INDEXES_V2) await exec.execute(statement);
  await seedReferenceRows(exec);
}

async function applyV3Schema(exec: Executor): Promise<void> {
  for (const statement of COLUMNS_V3) await exec.execute(statement);
  for (const statement of BACKFILL_V3) await exec.execute(statement);
  for (const statement of TABLES_V3) await exec.execute(statement);
  for (const statement of INDEXES_V3) await exec.execute(statement);
}

async function recordMigration(exec: Executor, version: number, name: string, appliedAt = Date.now()): Promise<void> {
  await exec.execute({
    sql: "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
    args: [version, name, appliedAt],
  });
}

function cleanLine(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

function truncateCodePoints(text: string, max: number): string {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  return chars.slice(0, max).join("");
}

function nonNegativeInt(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(Math.trunc(n), Number.MAX_SAFE_INTEGER);
}

function legacyTimestamp(alias: string): string {
  return `CASE WHEN ${alias}.created_at > 0 THEN CAST(${alias}.created_at AS INTEGER) ELSE ${SEED_CREATED_AT} END`;
}

interface LegacyShowcaseRow {
  id?: unknown;
  user_id?: unknown;
  author_name?: unknown;
  title?: unknown;
  prompt?: unknown;
  continuation?: unknown;
  params_json?: unknown;
  prompt_tokens?: unknown;
  completion_tokens?: unknown;
  created_at?: unknown;
}

/**
 * Copies a v1 database into the normalized v2 tables. Must run inside a transaction with
 * `PRAGMA foreign_keys = OFF`; the caller re-enables enforcement afterwards. Orphaned
 * references, malformed values and rows that would violate a CHECK constraint are repaired
 * or dropped rather than aborting the migration.
 */
async function copyLegacyData(tx: DbTransaction, present: Set<string>): Promise<Record<string, number | string>> {
  const report: Record<string, number | string> = {};

  if (present.has("users")) {
    await tx.execute(
      `INSERT OR IGNORE INTO users (id, email, name, password_hash, created_at)
       SELECT id,
              lower(trim(email)),
              CASE WHEN trim(coalesce(name, '')) = '' THEN 'QrioSera user' ELSE substr(trim(name), 1, 60) END,
              CASE WHEN password_hash IS NULL OR password_hash = '' THEN '!disabled' ELSE password_hash END,
              CASE WHEN created_at > 0 THEN CAST(created_at AS INTEGER) ELSE ${SEED_CREATED_AT} END
         FROM users_legacy
        WHERE id IS NOT NULL AND trim(id) <> '' AND id <> 'official'
          AND email IS NOT NULL AND instr(trim(email), '@') > 1
          AND length(trim(email)) BETWEEN 3 AND 254`,
    );
  }

  if (present.has("sessions")) {
    await tx.execute(
      `INSERT OR IGNORE INTO sessions (token_hash, user_id, created_at, expires_at)
       SELECT s.token_hash,
              s.user_id,
              CASE WHEN s.created_at > 0 THEN CAST(s.created_at AS INTEGER) ELSE ${SEED_CREATED_AT} END,
              CASE
                WHEN CAST(coalesce(s.expires_at, 0) AS INTEGER) >
                     (CASE WHEN s.created_at > 0 THEN CAST(s.created_at AS INTEGER) ELSE ${SEED_CREATED_AT} END)
                  THEN CAST(s.expires_at AS INTEGER)
                ELSE (CASE WHEN s.created_at > 0 THEN CAST(s.created_at AS INTEGER) ELSE ${SEED_CREATED_AT} END) + 1
              END
         FROM sessions_legacy s
        WHERE s.token_hash IS NOT NULL AND length(s.token_hash) = 64
          AND EXISTS (SELECT 1 FROM users u WHERE u.id = s.user_id)`,
    );
  }

  if (present.has("api_keys")) {
    const created = legacyTimestamp("k");
    await tx.execute(
      `INSERT OR IGNORE INTO api_keys
              (id, user_id, name, prefix, last4, key_hash, created_at, last_used_at, revoked_at, rate_limit_rpm)
       SELECT k.id,
              k.user_id,
              CASE WHEN trim(coalesce(k.name, '')) = '' THEN 'Default key' ELSE substr(trim(k.name), 1, 48) END,
              CASE WHEN k.prefix IS NOT NULL AND length(k.prefix) BETWEEN 8 AND 32 THEN k.prefix ELSE 'qs_live_legacy' END,
              CASE WHEN k.last4 IS NOT NULL AND length(k.last4) = 4 THEN k.last4 ELSE substr('0000' || coalesce(k.last4, ''), -4) END,
              k.key_hash,
              ${created},
              CASE WHEN k.last_used_at IS NOT NULL AND CAST(k.last_used_at AS INTEGER) > 0
                   THEN CAST(k.last_used_at AS INTEGER) ELSE NULL END,
              CASE WHEN k.revoked_at IS NOT NULL THEN MAX(CAST(k.revoked_at AS INTEGER), ${created}) ELSE NULL END,
              CASE WHEN CAST(coalesce(k.rate_limit_rpm, 0) AS INTEGER) > 0
                   THEN CAST(k.rate_limit_rpm AS INTEGER) ELSE 20 END
         FROM api_keys_legacy k
        WHERE k.id IS NOT NULL AND trim(k.id) <> ''
          AND k.key_hash IS NOT NULL AND length(k.key_hash) > 0
          AND EXISTS (SELECT 1 FROM users u WHERE u.id = k.user_id)`,
    );
  }

  if (present.has("request_logs")) {
    const legacyKeys = present.has("api_keys");
    const keyLookup = (column: string) =>
      legacyKeys
        ? `(SELECT ${column} FROM api_keys_legacy k WHERE k.id = r.key_id)`
        : "NULL";
    await tx.execute(
      `INSERT OR IGNORE INTO request_logs
              (id, user_id, key_id, key_name, key_prefix, source, client_hash, created_at, status, error_code,
               prompt_tokens, completion_tokens, latency_ms, prompt_preview)
       SELECT r.id,
              CASE WHEN EXISTS (SELECT 1 FROM users u WHERE u.id = r.user_id) THEN r.user_id ELSE NULL END,
              CASE WHEN r.key_id IS NOT NULL AND EXISTS (SELECT 1 FROM api_keys k WHERE k.id = r.key_id)
                   THEN r.key_id ELSE NULL END,
              ${keyLookup("CASE WHEN trim(coalesce(k.name, '')) = '' THEN 'Default key' ELSE substr(trim(k.name), 1, 48) END")},
              ${keyLookup("CASE WHEN length(k.prefix) BETWEEN 8 AND 32 THEN k.prefix ELSE 'qs_live_legacy' END")},
              CASE WHEN r.source IN ('api', 'playground', 'demo') THEN r.source
                   WHEN EXISTS (SELECT 1 FROM users u WHERE u.id = r.user_id) THEN 'api'
                   ELSE 'demo' END,
              CASE WHEN r.client_hash IS NULL OR r.client_hash = '' THEN NULL ELSE substr(r.client_hash, 1, 128) END,
              CASE WHEN r.created_at > 0 THEN CAST(r.created_at AS INTEGER) ELSE ${SEED_CREATED_AT} END,
              CASE WHEN CAST(coalesce(r.status, 0) AS INTEGER) BETWEEN 100 AND 599
                   THEN CAST(r.status AS INTEGER) ELSE 500 END,
              CASE WHEN r.error_code IS NULL OR trim(r.error_code) = '' THEN NULL ELSE substr(trim(r.error_code), 1, 64) END,
              CASE WHEN CAST(coalesce(r.prompt_tokens, 0) AS INTEGER) > 0
                   THEN CAST(r.prompt_tokens AS INTEGER) ELSE 0 END,
              CASE WHEN CAST(coalesce(r.completion_tokens, 0) AS INTEGER) > 0
                   THEN CAST(r.completion_tokens AS INTEGER) ELSE 0 END,
              CASE WHEN CAST(coalesce(r.latency_ms, 0) AS INTEGER) > 0
                   THEN CAST(r.latency_ms AS INTEGER) ELSE 0 END,
              CASE WHEN r.prompt_preview IS NULL THEN NULL ELSE substr(r.prompt_preview, 1, 140) END
         FROM request_logs_legacy r
        WHERE r.id IS NOT NULL AND trim(r.id) <> ''`,
    );
  }

  if (present.has("showcase")) {
    const userIds = new Set(
      (await selectAll<{ id: string }>(tx, "SELECT id FROM users")).map((row) => row.id),
    );
    const legacy = await selectAll<LegacyShowcaseRow>(tx, "SELECT * FROM showcase_legacy");
    let copied = 0;
    let skipped = 0;
    for (const row of legacy) {
      const id = typeof row.id === "string" ? row.id.trim() : "";
      const userId = typeof row.user_id === "string" ? row.user_id : "";
      const prompt = typeof row.prompt === "string" ? row.prompt : "";
      const continuation = typeof row.continuation === "string" ? row.continuation : "";
      if (!id || !userIds.has(userId) || prompt.trim().length === 0 || continuation.trim().length === 0) {
        skipped++;
        continue;
      }
      const promptSafe = truncateCodePoints(prompt, 500);
      const continuationSafe = truncateCodePoints(continuation, 4000);
      let title = cleanLine(row.title);
      if (!title) title = truncateCodePoints(cleanLine(promptSafe), 58);
      title = truncateCodePoints(title || "Untitled story", 70);
      let author = cleanLine(row.author_name);
      if (!author) author = userId === OFFICIAL_USER_ID ? OFFICIAL_USER_NAME : "QrioSera user";
      author = truncateCodePoints(author, 60) || "QrioSera user";
      const params = parseShowcaseParamsJson(row.params_json);
      const createdAt = Number(row.created_at);
      const res = await tx.execute({
        sql: `INSERT OR IGNORE INTO showcase
                (id, user_id, author_name, title, prompt, continuation, max_new_tokens, temperature, top_k,
                 prompt_tokens, completion_tokens, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          id,
          userId,
          author,
          title,
          promptSafe,
          continuationSafe,
          params.max_new_tokens,
          params.temperature,
          params.top_k,
          nonNegativeInt(row.prompt_tokens),
          nonNegativeInt(row.completion_tokens),
          Number.isFinite(createdAt) && createdAt > 0 ? Math.trunc(createdAt) : SEED_CREATED_AT,
        ],
      });
      if (res.rowsAffected > 0) copied++;
      else skipped++;
    }
    report.showcase_copied = copied;
    report.showcase_skipped = skipped;
  }

  return report;
}

async function migrateLegacy(client: Client, present: Set<string>): Promise<void> {
  // Foreign key enforcement must be toggled outside a transaction.
  await client.execute("PRAGMA foreign_keys = OFF");
  const tx = await client.transaction("write");
  try {
    for (const name of LEGACY_TABLES) {
      if (present.has(name)) await tx.execute(`ALTER TABLE ${name} RENAME TO ${name}_legacy`);
    }
    for (const index of LEGACY_INDEXES) await tx.execute(`DROP INDEX IF EXISTS ${index}`);

    await createTablesV2(tx);
    const report = await copyLegacyData(tx, present);

    for (const name of [...LEGACY_TABLES].reverse()) {
      await tx.execute(`DROP TABLE IF EXISTS ${name}_legacy`);
    }

    const violations = await tx.execute("PRAGMA foreign_key_check");
    if (violations.rows.length > 0) {
      throw new Error(`migration produced ${violations.rows.length} foreign key violation(s)`);
    }

    await recordMigration(tx, 2, SCHEMA_MIGRATION_V2);
    await applyV3Schema(tx);
    await recordMigration(tx, 3, SCHEMA_MIGRATION_V3);
    await tx.commit();
    console.info("[db] migrated legacy schema to v3:", JSON.stringify(report));
  } catch (err) {
    try {
      await tx.rollback();
    } catch {
      // transaction already closed
    }
    throw err;
  } finally {
    try {
      tx.close();
    } catch {
      // already closed
    }
    await client.execute("PRAGMA foreign_keys = ON");
  }
}

async function createFresh(client: Client): Promise<void> {
  await client.execute("PRAGMA foreign_keys = ON");
  const tx = await client.transaction("write");
  try {
    await createTablesV2(tx);
    await recordMigration(tx, 2, SCHEMA_MIGRATION_V2);
    await applyV3Schema(tx);
    await recordMigration(tx, 3, SCHEMA_MIGRATION_V3);
    const violations = await tx.execute("PRAGMA foreign_key_check");
    if (violations.rows.length > 0) {
      throw new Error(`fresh schema produced ${violations.rows.length} foreign key violation(s)`);
    }
    await tx.commit();
  } catch (err) {
    try {
      await tx.rollback();
    } catch {
      // transaction already closed
    }
    throw err;
  } finally {
    try {
      tx.close();
    } catch {
      // already closed
    }
  }
}

/** Upgrades an existing v2 database to v3 inside one transaction. */
async function migrateV2ToV3(client: Client): Promise<void> {
  const tx = await client.transaction("write");
  try {
    await applyV3Schema(tx);
    await recordMigration(tx, 3, SCHEMA_MIGRATION_V3);
    const violations = await tx.execute("PRAGMA foreign_key_check");
    if (violations.rows.length > 0) {
      throw new Error(`v3 migration produced ${violations.rows.length} foreign key violation(s)`);
    }
    await tx.commit();
    console.info("[db] migrated schema v2 -> v3");
  } catch (err) {
    try {
      await tx.rollback();
    } catch {
      // transaction already closed
    }
    throw err;
  } finally {
    try {
      tx.close();
    } catch {
      // already closed
    }
  }
}

/**
 * Creates or migrates the schema. Safe to call repeatedly: a fresh database is built at the
 * current version, a legacy v1 database is upgraded once inside a transaction, a v2 database
 * is upgraded incrementally to v3, and an up-to-date database only gets a quick reference-row
 * check.
 */
export async function applySchema(client: Client): Promise<Client> {
  await client.execute("PRAGMA foreign_keys = ON");
  await client.execute("PRAGMA busy_timeout = 5000");
  try {
    await client.execute("PRAGMA journal_mode = WAL");
  } catch {
    // Remote libSQL databases manage their own journal; local files accept WAL.
  }

  const existing = await listTables(client);
  if (existing.has("schema_migrations")) {
    const row = await client.execute("SELECT MAX(version) AS version FROM schema_migrations");
    const version = Number(row.rows[0]?.[0] ?? 0);
    if (version < 2) {
      // No shipped v1 database had a schema_migrations table, so a lower version is unsupported.
      throw new Error(`Unsupported schema version ${version}; expected 2 or ${SCHEMA_VERSION}. Restore from backup.`);
    }
    if (version > SCHEMA_VERSION) {
      throw new Error(`Database schema version ${version} is newer than this build supports (${SCHEMA_VERSION}).`);
    }
    if (version < SCHEMA_VERSION) {
      await migrateV2ToV3(client);
    }
    await seedReferenceRows(client);
    return client;
  }

  const isLegacy = LEGACY_TABLES.some((name) => existing.has(name));
  if (isLegacy) {
    await migrateLegacy(client, existing);
  } else {
    await createFresh(client);
  }
  return client;
}

type GlobalWithDb = typeof globalThis & { __qrioseraDb?: Promise<Client> };
const g = globalThis as GlobalWithDb;

/** Returns the shared database client, running idempotent migrations on first use. */
export function getDb(): Promise<Client> {
  if (!g.__qrioseraDb) {
    g.__qrioseraDb = (async () => {
      const client = openClient();
      await applySchema(client);
      return client;
    })().catch((err) => {
      g.__qrioseraDb = undefined;
      throw err;
    });
  }
  return g.__qrioseraDb;
}

export async function dbAll<T>(db: Client, sql: string, args: InValue[] = []): Promise<T[]> {
  return selectAll<T>(db, sql, args);
}

export async function dbGet<T>(db: Client, sql: string, args: InValue[] = []): Promise<T | null> {
  const rows = await dbAll<T>(db, sql, args);
  return rows[0] ?? null;
}

export async function dbRun(db: Client, sql: string, args: InValue[] = []) {
  return db.execute({ sql, args });
}

/** Runs a batch of statements atomically in a write transaction. */
export async function dbBatch(db: Client, statements: InStatement[]) {
  return db.batch(statements, "write");
}
