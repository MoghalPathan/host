// Shared helpers for the node:test suites: throwaway libSQL databases and user rows.

import { createClient, type Client } from "@libsql/client";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { applySchema, dbRun } from "../src/lib/db";

export interface TestDb {
  db: Client;
  dir: string;
  cleanup: () => void;
}

/** A fresh, schema-initialised SQLite database in a temp directory. */
export async function createTestDb(): Promise<TestDb> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qriosera-test-"));
  const file = path.join(dir, "test.db").replace(/\\/g, "/");
  const db = createClient({ url: `file:${file}` });
  await applySchema(db);
  return {
    db,
    dir,
    cleanup: () => {
      try {
        db.close();
      } catch {
        // already closed
      }
      try {
        // libSQL can hold the file handle briefly on Windows; retry, then leave the temp dir if needed.
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      } catch {
        // best-effort temp cleanup
      }
    },
  };
}

export async function seedUser(db: Client, id = "usr_test", email = "tester@example.com"): Promise<string> {
  await dbRun(db, "INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)", [
    id,
    email,
    "Test User",
    "not-a-real-hash",
    Date.now(),
  ]);
  return id;
}

/** Returns the parsed JSON body of a fetch Response created by a route handler. */
export async function readJson<T = Record<string, unknown>>(res: Response): Promise<T> {
  return (await res.json()) as T;
}
