// Schema v3: fresh database guarantees, legacy v1 → v3 migration, incremental v2 → v3
// migration and referential actions.

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { createClient, type Client } from "@libsql/client";
import {
  applySchema,
  dbAll,
  dbGet,
  dbRun,
  OFFICIAL_USER_EMAIL,
  OFFICIAL_USER_ID,
  OFFICIAL_USER_NAME,
  SCHEMA_MIGRATION_V2,
  SCHEMA_MIGRATION_V3,
  SCHEMA_V2_STATEMENTS,
  SCHEMA_VERSION,
} from "../src/lib/db";
import { LIMITS } from "../src/lib/model-info";
import { createTestDb } from "./helpers";

const LEGACY_SCHEMA: string[] = [
  `CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password_hash TEXT NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)`,
  `CREATE INDEX idx_sessions_user ON sessions(user_id)`,
  `CREATE TABLE api_keys (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL, prefix TEXT NOT NULL, last4 TEXT NOT NULL, key_hash TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL, last_used_at INTEGER, revoked_at INTEGER, rate_limit_rpm INTEGER NOT NULL DEFAULT 20)`,
  `CREATE INDEX idx_keys_user ON api_keys(user_id)`,
  `CREATE TABLE request_logs (id TEXT PRIMARY KEY, user_id TEXT, key_id TEXT, source TEXT NOT NULL, client_hash TEXT, created_at INTEGER NOT NULL, status INTEGER NOT NULL, error_code TEXT, prompt_tokens INTEGER NOT NULL DEFAULT 0, completion_tokens INTEGER NOT NULL DEFAULT 0, latency_ms INTEGER NOT NULL DEFAULT 0, prompt_preview TEXT)`,
  `CREATE INDEX idx_logs_user ON request_logs(user_id, created_at)`,
  `CREATE INDEX idx_logs_key ON request_logs(key_id, created_at)`,
  `CREATE INDEX idx_logs_client ON request_logs(client_hash, created_at)`,
  `CREATE TABLE showcase (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, author_name TEXT NOT NULL, title TEXT NOT NULL, prompt TEXT NOT NULL, continuation TEXT NOT NULL, params_json TEXT NOT NULL, prompt_tokens INTEGER NOT NULL DEFAULT 0, completion_tokens INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)`,
  `CREATE INDEX idx_showcase_created ON showcase(created_at)`,
  `CREATE INDEX idx_showcase_user ON showcase(user_id)`,
];

function tempFileDb(): { db: Client; cleanup: () => void } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qriosera-db-"));
  const file = path.join(dir, "legacy.db").replace(/\\/g, "/");
  const db = createClient({ url: `file:${file}` });
  return {
    db,
    cleanup: () => {
      try {
        db.close();
      } catch {
        // already closed
      }
      try {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      } catch {
        // best-effort temp cleanup
      }
    },
  };
}

async function legacyDb(): Promise<{ db: Client; cleanup: () => void }> {
  const ctx = tempFileDb();
  for (const sql of LEGACY_SCHEMA) await ctx.db.execute(sql);
  return ctx;
}

describe("fresh schema v3", () => {
  it("records the schema version, seeds reference rows and enables foreign keys", async () => {
    const ctx = await createTestDb();
    try {
      const migrations = await dbAll<{ version: number; name: string }>(
        ctx.db,
        "SELECT version, name FROM schema_migrations ORDER BY version",
      );
      assert.deepEqual(migrations, [
        { version: 2, name: SCHEMA_MIGRATION_V2 },
        { version: SCHEMA_VERSION, name: SCHEMA_MIGRATION_V3 },
      ]);

      const sources = await dbAll<{ id: string }>(ctx.db, "SELECT id FROM log_sources ORDER BY id");
      assert.deepEqual(sources.map((s) => s.id), ["api", "demo", "playground"]);

      const tables = new Set(
        (await dbAll<{ name: string }>(ctx.db, "SELECT name FROM sqlite_master WHERE type = 'table'")).map((t) => t.name),
      );
      assert.ok(tables.has("user_recovery_codes"));
      assert.ok(tables.has("showcase_reports"));
      const userColumns = (await dbAll<{ name: string }>(ctx.db, "PRAGMA table_info(users)")).map((c) => c.name);
      for (const column of ["totp_secret", "totp_enabled_at", "totp_last_step"]) {
        assert.ok(userColumns.includes(column), `users.${column}`);
      }
      const sessionColumns = (await dbAll<{ name: string }>(ctx.db, "PRAGMA table_info(sessions)")).map((c) => c.name);
      for (const column of ["session_id", "user_agent"]) {
        assert.ok(sessionColumns.includes(column), `sessions.${column}`);
      }
      const showcaseColumns = (await dbAll<{ name: string }>(ctx.db, "PRAGMA table_info(showcase)")).map((c) => c.name);
      for (const column of ["hidden_at", "hidden_reason"]) {
        assert.ok(showcaseColumns.includes(column), `showcase.${column}`);
      }

      const official = await dbGet<{ id: string; email: string; name: string }>(
        ctx.db,
        "SELECT id, email, name FROM users WHERE id = ?",
        [OFFICIAL_USER_ID],
      );
      assert.deepEqual(official, { id: OFFICIAL_USER_ID, email: OFFICIAL_USER_EMAIL, name: OFFICIAL_USER_NAME });

      // Re-applying is a no-op and keeps exactly one official account.
      await applySchema(ctx.db);
      const count = await dbGet<{ c: number }>(ctx.db, "SELECT COUNT(*) AS c FROM users WHERE id = ?", [OFFICIAL_USER_ID]);
      assert.equal(Number(count?.c), 1);

      // Foreign key enforcement is on for this connection.
      await assert.rejects(
        () =>
          dbRun(ctx.db, "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)", [
            "f".repeat(64),
            "usr_missing",
            1000,
            2000,
          ]),
        /FOREIGN KEY/i,
      );
    } finally {
      ctx.cleanup();
    }
  });

  it("enforces CHECK constraints for emails, key limits and showcase params", async () => {
    const ctx = await createTestDb();
    try {
      await assert.rejects(
        () =>
          dbRun(ctx.db, "INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)", [
            "usr_bad",
            "not-an-email",
            "Bad",
            "hash",
            1000,
          ]),
        /CHECK/i,
      );
      const userId = "usr_checks";
      await dbRun(ctx.db, "INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)", [
        userId,
        "checks@example.com",
        "Checks",
        "hash",
        1_700_000_000_000,
      ]);
      await assert.rejects(
        () =>
          dbRun(
            ctx.db,
            "INSERT INTO api_keys (id, user_id, name, prefix, last4, key_hash, created_at, rate_limit_rpm) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            ["key_zero", userId, "Key", "qs_live_test", "abcd", "hash_zero", 1000, 0],
          ),
        /CHECK/i,
      );
      await assert.rejects(
        () =>
          dbRun(
            ctx.db,
            `INSERT INTO showcase (id, user_id, author_name, title, prompt, continuation, max_new_tokens, temperature, top_k, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            ["pub_bad", userId, "Checks", "Title", "Prompt", "Text", 999, 0.8, 40, 1000],
          ),
        /CHECK/i,
      );
    } finally {
      ctx.cleanup();
    }
  });

  it("sets request_logs.key_id to NULL on key deletion while keeping the label snapshot", async () => {
    const ctx = await createTestDb();
    try {
      const userId = "usr_snap";
      await dbRun(ctx.db, "INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)", [
        userId,
        "snap@example.com",
        "Snap",
        "hash",
        1000,
      ]);
      await dbRun(
        ctx.db,
        "INSERT INTO api_keys (id, user_id, name, prefix, last4, key_hash, created_at, rate_limit_rpm) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        ["key_snap", userId, "Snapshot key", "qs_live_test", "wxyz", "hash_snap", 1000, 20],
      );
      await dbRun(
        ctx.db,
        `INSERT INTO request_logs (id, user_id, key_id, key_name, key_prefix, source, status, created_at)
         VALUES (?, ?, ?, ?, ?, 'api', 200, ?)`,
        ["log_snap", userId, "key_snap", "Snapshot key", "qs_live_test", 2000],
      );
      await dbRun(ctx.db, "DELETE FROM api_keys WHERE id = ?", ["key_snap"]);
      const row = await dbGet<{ key_id: string | null; key_name: string | null; key_prefix: string | null }>(
        ctx.db,
        "SELECT key_id, key_name, key_prefix FROM request_logs WHERE id = ?",
        ["log_snap"],
      );
      assert.deepEqual(row, { key_id: null, key_name: "Snapshot key", key_prefix: "qs_live_test" });
    } finally {
      ctx.cleanup();
    }
  });
});

describe("legacy v1 → v2 migration", () => {
  it("migrates valid rows, repairs bad data and preserves the official Showcase rows", async () => {
    const legacy = await legacyDb();
    try {
      const db = legacy.db;
      const seedTime = 1_700_000_000_000;
      // Users: one valid row (mixed-case email, blank name), one with an invalid email.
      await dbRun(db, "INSERT INTO users VALUES (?, ?, ?, ?, ?)", ["usr_ok", "  Mixed@Example.COM ", "   ", "hash_ok", seedTime]);
      await dbRun(db, "INSERT INTO users VALUES (?, ?, ?, ?, ?)", ["usr_bad_email", "nope", "Bad", "hash_bad", seedTime]);

      // Sessions: valid, unknown user, malformed token hash, inverted expiry.
      await dbRun(db, "INSERT INTO sessions VALUES (?, ?, ?, ?)", ["a".repeat(64), "usr_ok", seedTime, seedTime + 60_000]);
      await dbRun(db, "INSERT INTO sessions VALUES (?, ?, ?, ?)", ["b".repeat(64), "usr_missing", seedTime, seedTime + 60_000]);
      await dbRun(db, "INSERT INTO sessions VALUES (?, ?, ?, ?)", ["too-short", "usr_ok", seedTime, seedTime + 60_000]);
      await dbRun(db, "INSERT INTO sessions VALUES (?, ?, ?, ?)", ["c".repeat(64), "usr_ok", seedTime, seedTime - 5]);

      // API keys: valid with rate_limit_rpm = 0 and odd fields, one orphaned.
      await dbRun(
        db,
        "INSERT INTO api_keys VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        ["key_ok", "usr_ok", "  Main   key  ", "short", "12", "hash_key_ok", seedTime, null, seedTime - 100, 0],
      );
      await dbRun(
        db,
        "INSERT INTO api_keys VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        ["key_orphan", "usr_missing", "Orphan", "qs_live_orphan", "abcd", "hash_key_orphan", seedTime, null, null, 20],
      );

      // Request logs: valid API row, dangling key row, malformed orphan row.
      const insertLogLegacy = (
        id: string,
        userId: string | null,
        keyId: string | null,
        source: string,
        clientHash: string | null,
        createdAt: number,
        status: number,
        errorCode: string | null,
        promptTokens: number,
        completionTokens: number,
        latencyMs: number,
        preview: string | null,
      ) =>
        dbRun(db, "INSERT INTO request_logs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [
          id,
          userId,
          keyId,
          source,
          clientHash,
          createdAt,
          status,
          errorCode,
          promptTokens,
          completionTokens,
          latencyMs,
          preview,
        ]);
      await insertLogLegacy("log_api", "usr_ok", "key_ok", "api", null, seedTime + 10, 200, null, 5, 7, 120, "hello");
      await insertLogLegacy("log_dangling", "usr_ok", "key_missing", "playground", null, seedTime + 20, 400, " invalid_value ", 2, 0, 5, null);
      await insertLogLegacy(
        "log_orphan",
        "usr_missing",
        "key_missing",
        "strange",
        "h".repeat(200),
        0,
        999,
        "   ",
        -5,
        -1,
        -2,
        "p".repeat(300),
      );

      // Showcase: official seed row, community row with invalid params JSON, clamped row, orphans.
      await dbRun(
        db,
        "INSERT INTO showcase VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
          "pub_official_migrated",
          OFFICIAL_USER_ID,
          " QrioSera ",
          "Official migrated story",
          "Once upon a time,",
          " a lighthouse blinked twice.",
          JSON.stringify({ max_new_tokens: 120, temperature: 0.75, top_k: 40 }),
          4,
          9,
          seedTime + 1,
        ],
      );
      await dbRun(
        db,
        "INSERT INTO showcase VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        ["pub_community", "usr_ok", "", "  A   title  ", "A prompt", "A continuation", "{not json", 2, 3, seedTime + 2],
      );
      await dbRun(
        db,
        "INSERT INTO showcase VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
          "pub_clamped",
          "usr_ok",
          "Ada",
          "t".repeat(90),
          "p".repeat(600),
          "c".repeat(4100),
          JSON.stringify({ max_new_tokens: 9_999, temperature: 9, top_k: 0 }),
          -1,
          -1,
          seedTime + 3,
        ],
      );
      await dbRun(
        db,
        "INSERT INTO showcase VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        ["pub_orphan", "usr_missing", "Ghost", "Ghost", "Prompt", "Text", "{}", 1, 1, seedTime + 4],
      );
      await dbRun(
        db,
        "INSERT INTO showcase VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        ["pub_blank", "usr_ok", "Blank", "Blank", "   ", "Text", "{}", 1, 1, seedTime + 5],
      );

      await applySchema(db);

      // Legacy tables are gone and the migration is recorded.
      const tables = await dbAll<{ name: string }>(
        db,
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE '%legacy%'",
      );
      assert.equal(tables.length, 0);
      const versions = await dbAll<{ version: number; name: string }>(
        db,
        "SELECT version, name FROM schema_migrations ORDER BY version",
      );
      assert.deepEqual(versions, [
        { version: 2, name: SCHEMA_MIGRATION_V2 },
        { version: SCHEMA_VERSION, name: SCHEMA_MIGRATION_V3 },
      ]);

      // Users: official + repaired valid user; invalid email dropped.
      const users = await dbAll<{ id: string; email: string; name: string }>(db, "SELECT id, email, name FROM users ORDER BY id");
      assert.deepEqual(users, [
        { id: OFFICIAL_USER_ID, email: OFFICIAL_USER_EMAIL, name: OFFICIAL_USER_NAME },
        { id: "usr_ok", email: "mixed@example.com", name: "QrioSera user" },
      ]);

      // Sessions: only valid references and hashes survive; inverted expiry is repaired.
      const sessions = await dbAll<{ token_hash: string; expires_at: number }>(db, "SELECT token_hash, expires_at FROM sessions ORDER BY token_hash");
      assert.deepEqual(sessions, [
        { token_hash: "a".repeat(64), expires_at: seedTime + 60_000 },
        { token_hash: "c".repeat(64), expires_at: seedTime + 1 },
      ]);

      // API keys: repaired fields, rate limit fallback to 20, revoked clamped to created_at, orphan dropped.
      const keys = await dbAll<{ id: string; name: string; prefix: string; last4: string; revoked_at: number; rate_limit_rpm: number }>(
        db,
        "SELECT id, name, prefix, last4, revoked_at, rate_limit_rpm FROM api_keys ORDER BY id",
      );
      assert.deepEqual(keys, [
        {
          id: "key_ok",
          name: "Main   key",
          prefix: "qs_live_legacy",
          last4: "0012",
          revoked_at: seedTime,
          rate_limit_rpm: 20,
        },
      ]);

      // Logs: orphan repaired, bad values clamped, key snapshot copied from the legacy key.
      const logs = await dbAll<Record<string, unknown>>(
        db,
        `SELECT id, user_id, key_id, key_name, key_prefix, source, client_hash, created_at, status, error_code,
                prompt_tokens, completion_tokens, latency_ms, prompt_preview
           FROM request_logs ORDER BY id`,
      );
      assert.equal(logs.length, 3);
      const apiLog = logs.find((l) => l.id === "log_api")!;
      assert.equal(apiLog.user_id, "usr_ok");
      assert.equal(apiLog.key_id, "key_ok");
      assert.equal(apiLog.key_name, "Main   key");
      assert.equal(apiLog.key_prefix, "qs_live_legacy");
      assert.equal(apiLog.source, "api");
      assert.equal(apiLog.status, 200);
      const dangling = logs.find((l) => l.id === "log_dangling")!;
      assert.equal(dangling.key_id, null);
      assert.equal(dangling.key_name, null);
      assert.equal(dangling.source, "playground");
      assert.equal(dangling.error_code, "invalid_value");
      const orphan = logs.find((l) => l.id === "log_orphan")!;
      assert.equal(orphan.user_id, null);
      assert.equal(orphan.key_id, null);
      assert.equal(orphan.source, "demo");
      assert.equal(orphan.created_at, 1735689600000);
      assert.equal(orphan.status, 500);
      assert.equal(orphan.error_code, null);
      assert.equal(orphan.prompt_tokens, 0);
      assert.equal(orphan.completion_tokens, 0);
      assert.equal(orphan.latency_ms, 0);
      assert.equal(String(orphan.client_hash).length, 128);
      assert.equal(String(orphan.prompt_preview).length, 140);

      // Showcase: typed params, repaired text, clamped values, orphans skipped.
      const showcase = await dbAll<Record<string, unknown>>(
        db,
        `SELECT id, user_id, author_name, title, prompt, continuation, max_new_tokens, temperature, top_k,
                prompt_tokens, completion_tokens, created_at
           FROM showcase ORDER BY id`,
      );
      assert.deepEqual(
        showcase.map((s) => s.id),
        ["pub_clamped", "pub_community", "pub_official_migrated"],
      );
      const official = showcase.find((s) => s.id === "pub_official_migrated")!;
      assert.equal(official.user_id, "official");
      assert.equal(official.author_name, "QrioSera");
      assert.equal(official.max_new_tokens, 120);
      assert.equal(official.temperature, 0.75);
      assert.equal(official.top_k, 40);
      assert.equal(official.prompt_tokens, 4);
      assert.equal(official.completion_tokens, 9);
      assert.equal(official.created_at, seedTime + 1);

      const community = showcase.find((s) => s.id === "pub_community")!;
      assert.equal(community.author_name, "QrioSera user");
      assert.equal(community.title, "A title");
      assert.equal(community.max_new_tokens, LIMITS.defaultMaxNewTokens);
      assert.equal(community.temperature, LIMITS.defaultTemperature);
      assert.equal(community.top_k, LIMITS.defaultTopK);

      const clamped = showcase.find((s) => s.id === "pub_clamped")!;
      assert.equal(String(clamped.title).length, 70);
      assert.equal(Array.from(String(clamped.prompt)).length, 500);
      assert.equal(Array.from(String(clamped.continuation)).length, 4000);
      assert.equal(clamped.max_new_tokens, LIMITS.maxNewTokens);
      assert.equal(clamped.temperature, LIMITS.maxTemperature);
      assert.equal(clamped.top_k, LIMITS.minTopK);
      assert.equal(clamped.prompt_tokens, 0);
      assert.equal(clamped.completion_tokens, 0);

      // Integrity holds, enforcement is back on, and a second run is a no-op.
      assert.equal((await db.execute("PRAGMA foreign_key_check")).rows.length, 0);
      await applySchema(db);
      const logCount = await dbGet<{ c: number }>(db, "SELECT COUNT(*) AS c FROM request_logs");
      assert.equal(Number(logCount?.c), 3);

      // Deleting the user cascades through sessions, keys, logs and community showcase rows.
      await dbRun(db, "DELETE FROM users WHERE id = ?", ["usr_ok"]);
      assert.equal(Number((await dbGet<{ c: number }>(db, "SELECT COUNT(*) AS c FROM sessions"))?.c), 0);
      assert.equal(Number((await dbGet<{ c: number }>(db, "SELECT COUNT(*) AS c FROM api_keys"))?.c), 0);
      // Logs owned by the user go with the account; the orphaned demo log (user_id NULL) stays.
      const remainingLogs = await dbAll<{ id: string }>(db, "SELECT id FROM request_logs");
      assert.deepEqual(remainingLogs.map((l) => l.id), ["log_orphan"]);
      const remainingShowcase = await dbAll<{ id: string }>(db, "SELECT id FROM showcase");
      assert.deepEqual(remainingShowcase.map((s) => s.id), ["pub_official_migrated"]);
    } finally {
      legacy.cleanup();
    }
  });

  it("migrates a partial legacy database that lacks api_keys or showcase", async () => {
    const legacy = tempFileDb();
    try {
      const db = legacy.db;
      await db.execute(
        "CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password_hash TEXT NOT NULL, created_at INTEGER NOT NULL)",
      );
      await db.execute(
        "CREATE TABLE request_logs (id TEXT PRIMARY KEY, user_id TEXT, key_id TEXT, source TEXT NOT NULL, client_hash TEXT, created_at INTEGER NOT NULL, status INTEGER NOT NULL, error_code TEXT, prompt_tokens INTEGER NOT NULL DEFAULT 0, completion_tokens INTEGER NOT NULL DEFAULT 0, latency_ms INTEGER NOT NULL DEFAULT 0, prompt_preview TEXT)",
      );
      await dbRun(db, "INSERT INTO users VALUES (?, ?, ?, ?, ?)", ["usr_only", "only@example.com", "Only", "hash", 1_700_000_000_000]);
      await dbRun(db, "INSERT INTO request_logs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [
        "log_only",
        "usr_only",
        null,
        "api",
        null,
        1_700_000_000_100,
        200,
        null,
        3,
        4,
        50,
        "hi",
      ]);

      await applySchema(db);
      const log = await dbGet<{ key_id: string | null; key_name: string | null; source: string }>(
        db,
        "SELECT key_id, key_name, source FROM request_logs WHERE id = ?",
        ["log_only"],
      );
      assert.deepEqual(log, { key_id: null, key_name: null, source: "api" });
      const official = await dbGet<{ id: string }>(db, "SELECT id FROM users WHERE id = ?", [OFFICIAL_USER_ID]);
      assert.ok(official);
      assert.equal((await db.execute("PRAGMA foreign_key_check")).rows.length, 0);
    } finally {
      legacy.cleanup();
    }
  });
});

describe("v2 → v3 migration", () => {
  async function v2Db(): Promise<{ db: Client; cleanup: () => void }> {
    const ctx = tempFileDb();
    for (const sql of SCHEMA_V2_STATEMENTS) await ctx.db.execute(sql);
    await dbRun(ctx.db, "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)", [
      2,
      SCHEMA_MIGRATION_V2,
      1_700_000_000_000,
    ]);
    for (const [id, label] of [
      ["api", "API"],
      ["playground", "Playground"],
      ["demo", "Public demo"],
    ]) {
      await dbRun(ctx.db, "INSERT INTO log_sources (id, label) VALUES (?, ?)", [id, label]);
    }
    const now = 1_700_000_000_000;
    await dbRun(ctx.db, "INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)", [
      "usr_v2",
      "v2@example.com",
      "Version Two",
      "hash_v2",
      now,
    ]);
    await dbRun(
      ctx.db,
      "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
      ["a".repeat(64), "usr_v2", now, now + 86_400_000],
    );
    await dbRun(
      ctx.db,
      "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
      ["b".repeat(64), "usr_v2", now + 1000, now + 86_400_000],
    );
    await dbRun(
      ctx.db,
      `INSERT INTO showcase (id, user_id, author_name, title, prompt, continuation,
                             max_new_tokens, temperature, top_k, prompt_tokens, completion_tokens, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ["pub_v2", "usr_v2", "Version Two", "V2 story", "Once upon a time,", " a v2 story lived on.", 100, 0.8, 40, 5, 6, now],
    );
    return ctx;
  }

  it("upgrades a v2 database in place, backfills session ids and enforces moderation constraints", async () => {
    const ctx = await v2Db();
    try {
      const db = ctx.db;
      await applySchema(db);

      const migrations = await dbAll<{ version: number; name: string }>(
        db,
        "SELECT version, name FROM schema_migrations ORDER BY version",
      );
      assert.deepEqual(migrations, [
        { version: 2, name: SCHEMA_MIGRATION_V2 },
        { version: SCHEMA_VERSION, name: SCHEMA_MIGRATION_V3 },
      ]);

      // Existing sessions survive and each receives a distinct public id; user_agent starts NULL.
      const sessions = await dbAll<{ token_hash: string; session_id: string; user_agent: string | null }>(
        db,
        "SELECT token_hash, session_id, user_agent FROM sessions ORDER BY created_at",
      );
      assert.equal(sessions.length, 2);
      for (const session of sessions) {
        assert.match(session.session_id, /^ses_[0-9a-f]{24}$/);
        assert.equal(session.user_agent, null);
      }
      assert.notEqual(sessions[0].session_id, sessions[1].session_id);
      assert.deepEqual(
        sessions.map((s) => s.token_hash),
        ["a".repeat(64), "b".repeat(64)],
      );

      await assert.rejects(
        () =>
          dbRun(
            db,
            "INSERT INTO sessions (token_hash, user_id, created_at, expires_at, session_id) VALUES (?, ?, ?, ?, ?)",
            ["c".repeat(64), "usr_v2", 2_000, 3_000, sessions[0].session_id],
          ),
        /UNIQUE/i,
      );

      const user = await dbGet<{ totp_secret: string | null; totp_enabled_at: number | null; totp_last_step: number | null }>(
        db,
        "SELECT totp_secret, totp_enabled_at, totp_last_step FROM users WHERE id = ?",
        ["usr_v2"],
      );
      assert.deepEqual({ ...user }, { totp_secret: null, totp_enabled_at: null, totp_last_step: null });
      const story = await dbGet<{ hidden_at: number | null; hidden_reason: string | null }>(
        db,
        "SELECT hidden_at, hidden_reason FROM showcase WHERE id = ?",
        ["pub_v2"],
      );
      assert.deepEqual({ ...story }, { hidden_at: null, hidden_reason: null });

      // New tables accept valid rows and enforce their CHECK constraints.
      const codeHash = "d".repeat(64);
      await dbRun(db, "INSERT INTO user_recovery_codes (user_id, code_hash, created_at) VALUES (?, ?, ?)", [
        "usr_v2",
        codeHash,
        1_700_000_000_100,
      ]);
      await dbRun(
        db,
        "INSERT INTO showcase_reports (id, showcase_id, reporter_hash, reason, created_at) VALUES (?, ?, ?, ?, ?)",
        ["rep_v2", "pub_v2", "user:usr_reporter", "Spam", 1_700_000_000_200],
      );
      await assert.rejects(
        () =>
          dbRun(
            db,
            "INSERT INTO showcase_reports (id, showcase_id, reporter_hash, reason, created_at, resolved_at) VALUES (?, ?, ?, ?, ?, ?)",
            ["rep_bad", "pub_v2", "user:usr_reporter", "Spam", 1_000, 2_000],
          ),
        /CHECK/i,
      );
      await assert.rejects(
        () =>
          dbRun(
            db,
            "INSERT INTO user_recovery_codes (user_id, code_hash, created_at) VALUES (?, ?, ?)",
            ["usr_v2", "too-short", 1_000],
          ),
        /CHECK/i,
      );

      // Deleting the showcase story cascades to its reports.
      await dbRun(db, "DELETE FROM showcase WHERE id = ?", ["pub_v2"]);
      assert.equal(Number((await dbGet<{ c: number }>(db, "SELECT COUNT(*) AS c FROM showcase_reports"))?.c), 0);

      // Re-running is a no-op and leaves exactly the two migration rows.
      await applySchema(db);
      assert.equal(Number((await dbGet<{ c: number }>(db, "SELECT COUNT(*) AS c FROM schema_migrations"))?.c), 2);
      assert.equal((await db.execute("PRAGMA foreign_key_check")).rows.length, 0);

      // Deleting the user removes sessions and recovery codes through foreign keys.
      await dbRun(db, "DELETE FROM users WHERE id = ?", ["usr_v2"]);
      assert.equal(Number((await dbGet<{ c: number }>(db, "SELECT COUNT(*) AS c FROM sessions"))?.c), 0);
      assert.equal(Number((await dbGet<{ c: number }>(db, "SELECT COUNT(*) AS c FROM user_recovery_codes"))?.c), 0);
      assert.equal((await db.execute("PRAGMA foreign_key_check")).rows.length, 0);
    } finally {
      ctx.cleanup();
    }
  });

  it("refuses a database newer than the build supports", async () => {
    const ctx = tempFileDb();
    try {
      await ctx.db.execute(
        "CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL)",
      );
      await dbRun(ctx.db, "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)", [99, "future", 1]);
      await assert.rejects(() => applySchema(ctx.db), /newer than this build supports/);
    } finally {
      ctx.cleanup();
    }
  });
});
