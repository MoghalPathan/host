// Data layer: one shared libSQL client, idempotent schema creation and typed query helpers.
// Local development uses .data/qriosera.db; production uses TURSO_DATABASE_URL.

// libSQL / SQLite persistence. Locally this is a file under `.data/qriosera.db`;
// in production set TURSO_DATABASE_URL (+ TURSO_AUTH_TOKEN) to use a hosted libSQL database.
// On Vercel without Turso configured it falls back to `/tmp` (ephemeral — good for a smoke test only).

import { createClient, type Client, type InValue } from "@libsql/client";
import fs from "node:fs";
import path from "node:path";

const SCHEMA: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS api_keys (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    prefix TEXT NOT NULL,
    last4 TEXT NOT NULL,
    key_hash TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL,
    last_used_at INTEGER,
    revoked_at INTEGER,
    rate_limit_rpm INTEGER NOT NULL DEFAULT 20
  )`,
  `CREATE INDEX IF NOT EXISTS idx_keys_user ON api_keys(user_id)`,
  `CREATE TABLE IF NOT EXISTS request_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    key_id TEXT,
    source TEXT NOT NULL,
    client_hash TEXT,
    created_at INTEGER NOT NULL,
    status INTEGER NOT NULL,
    error_code TEXT,
    prompt_tokens INTEGER NOT NULL DEFAULT 0,
    completion_tokens INTEGER NOT NULL DEFAULT 0,
    latency_ms INTEGER NOT NULL DEFAULT 0,
    prompt_preview TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_logs_user ON request_logs(user_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_logs_key ON request_logs(key_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_logs_client ON request_logs(client_hash, created_at)`,
  `CREATE TABLE IF NOT EXISTS showcase (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    title TEXT NOT NULL,
    prompt TEXT NOT NULL,
    continuation TEXT NOT NULL,
    params_json TEXT NOT NULL,
    prompt_tokens INTEGER NOT NULL DEFAULT 0,
    completion_tokens INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_showcase_created ON showcase(created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_showcase_user ON showcase(user_id)`,
];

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

type GlobalWithDb = typeof globalThis & { __qrioseraDb?: Promise<Client> };
const g = globalThis as GlobalWithDb;

/** Creates the tables and indexes if they do not exist. Exported so tests can build a throwaway DB. */
export async function applySchema(client: Client): Promise<Client> {
  for (const statement of SCHEMA) await client.execute(statement);
  return client;
}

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
  const res = await db.execute({ sql, args });
  return res.rows.map((row) => {
    const out: Record<string, unknown> = {};
    res.columns.forEach((col, i) => {
      out[col] = row[i];
    });
    return out as T;
  });
}

export async function dbGet<T>(db: Client, sql: string, args: InValue[] = []): Promise<T | null> {
  const rows = await dbAll<T>(db, sql, args);
  return rows[0] ?? null;
}

export async function dbRun(db: Client, sql: string, args: InValue[] = []) {
  return db.execute({ sql, args });
}
