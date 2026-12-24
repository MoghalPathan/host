// Usage aggregation, request logging and key-snapshot tests against a throwaway SQLite database.

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { Client } from "@libsql/client";
import { dbGet, dbRun } from "../src/lib/db";
import {
  getPublicPlatformStats,
  getUsageLogsForExport,
  getUsageSummary,
  logRequest,
  promptPreview,
  type LogSource,
} from "../src/lib/usage";
import { createTestDb, seedUser, type TestDb } from "./helpers";

interface SeedLog {
  id: string;
  userId?: string | null;
  keyId?: string | null;
  source?: LogSource;
  clientHash?: string | null;
  createdAt?: number;
  status?: number;
  errorCode?: string | null;
  promptTokens?: number;
  completionTokens?: number;
  latencyMs?: number;
  promptPreview?: string | null;
}

async function insertLog(db: Client, log: SeedLog): Promise<void> {
  await dbRun(
    db,
    `INSERT INTO request_logs
      (id, user_id, key_id, source, client_hash, created_at, status, error_code, prompt_tokens, completion_tokens, latency_ms, prompt_preview)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      log.id,
      log.userId ?? null,
      log.keyId ?? null,
      log.source ?? "api",
      log.clientHash ?? null,
      log.createdAt ?? Date.now(),
      log.status ?? 200,
      log.errorCode ?? null,
      log.promptTokens ?? 0,
      log.completionTokens ?? 0,
      log.latencyMs ?? 0,
      log.promptPreview ?? null,
    ],
  );
}

async function seedKey(
  db: Client,
  id: string,
  userId: string,
  name = `Key ${id}`,
): Promise<void> {
  await dbRun(
    db,
    `INSERT INTO api_keys (id, user_id, name, prefix, last4, key_hash, created_at, rate_limit_rpm)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, userId, name, "qs_live_test", "test", `hash_${id}`, Date.now(), 20],
  );
}

describe("promptPreview and logRequest", () => {
  let ctx: TestDb;
  before(async () => {
    ctx = await createTestDb();
  });
  after(() => ctx.cleanup());

  it("collapses whitespace and caps previews at 140 characters", () => {
    assert.equal(promptPreview("  Once   upon\n a time\t"), "Once upon a time");
    assert.equal(promptPreview("x".repeat(200)).length, 140);
  });

  it("writes rows with defaults and never throws when the database is unavailable", async () => {
    await logRequest(ctx.db, { id: "log_1", userId: null, keyId: null, source: "demo", status: 200, clientHash: "abc" });
    const closed = await createTestDb();
    const { db, cleanup } = closed;
    db.close();
    await logRequest(db, { id: "log_closed", userId: null, keyId: null, source: "demo", status: 200 });
    cleanup();
  });

  it("falls back to a null key_id when the key disappears mid-flight, keeping the label snapshot", async () => {
    const userId = await seedUser(ctx.db, "usr_log_fk", "log-fk@example.com");
    await logRequest(ctx.db, {
      id: "log_fk",
      userId,
      keyId: "key_missing",
      keyName: "Vanished key",
      keyPrefix: "qs_live_vani",
      source: "api",
      status: 200,
    });
    const row = await dbGet<{ key_id: string | null; key_name: string | null }>(
      ctx.db,
      "SELECT key_id, key_name FROM request_logs WHERE id = ?",
      ["log_fk"],
    );
    assert.equal(row?.key_id, null);
    assert.equal(row?.key_name, "Vanished key");
  });

  it("keeps the key label snapshot after the key row is deleted", async () => {
    const local = await createTestDb();
    try {
      const userId = await seedUser(local.db, "usr_snapshot", "snapshot@example.com");
      await seedKey(local.db, "key_snap", userId, "Laptop key");
      await logRequest(local.db, {
        id: "log_snap",
        userId,
        keyId: "key_snap",
        keyName: "Laptop key",
        keyPrefix: "qs_live_test",
        source: "api",
        status: 200,
      });
      await dbRun(local.db, "DELETE FROM api_keys WHERE id = ?", ["key_snap"]);

      const row = await dbGet<{ key_id: string | null; key_name: string | null; key_prefix: string | null }>(
        local.db,
        "SELECT key_id, key_name, key_prefix FROM request_logs WHERE id = ?",
        ["log_snap"],
      );
      assert.equal(row?.key_id, null, "foreign key sets key_id to NULL");
      assert.equal(row?.key_name, "Laptop key");
      assert.equal(row?.key_prefix, "qs_live_test");

      const summary = await getUsageSummary(local.db, userId, 14);
      assert.equal(summary.recent[0].key_id, null);
      assert.equal(summary.recent[0].key_name, "Laptop key");
      assert.equal(summary.recent[0].key_prefix, "qs_live_test");
    } finally {
      local.cleanup();
    }
  });
});

describe("usage aggregation", () => {
  let ctx: TestDb;
  let userId: string;
  let otherId: string;
  before(async () => {
    ctx = await createTestDb();
    userId = await seedUser(ctx.db, "usr_usage", "usage@example.com");
    otherId = await seedUser(ctx.db, "usr_usage_other", "usage-other@example.com");
    await seedKey(ctx.db, "key_usage", userId);
    await seedKey(ctx.db, "key_other", otherId);

    const now = Date.now();
    await insertLog(ctx.db, {
      id: "u200",
      userId,
      keyId: "key_usage",
      source: "api",
      status: 200,
      promptTokens: 5,
      completionTokens: 10,
      latencyMs: 100,
      promptPreview: "hello",
      createdAt: now - 2000,
    });
    await insertLog(ctx.db, {
      id: "u400",
      userId,
      keyId: "key_usage",
      source: "api",
      status: 400,
      errorCode: "invalid_value",
      promptTokens: 2,
      latencyMs: 20,
      createdAt: now - 1000,
    });
    await insertLog(ctx.db, { id: "u429", userId, keyId: "key_usage", source: "api", status: 429, createdAt: now - 500 });
    await insertLog(ctx.db, {
      id: "upg",
      userId,
      keyId: null,
      source: "playground",
      status: 200,
      promptTokens: 3,
      completionTokens: 7,
      latencyMs: 250,
      createdAt: now - 300,
    });
    await insertLog(ctx.db, { id: "udemo", userId, source: "demo", status: 200, completionTokens: 99, createdAt: now - 100 });
    await insertLog(ctx.db, { id: "uother", userId: otherId, keyId: "key_other", source: "api", status: 200, completionTokens: 50 });
  });
  after(() => ctx.cleanup());

  it("aggregates totals, series, per-key stats and recent logs while excluding 429 and demo rows", async () => {
    const summary = await getUsageSummary(ctx.db, userId, 3);
    assert.equal(summary.days, 3);
    assert.equal(summary.series.length, 3);
    assert.equal(summary.totals.requests, 3);
    assert.equal(summary.totals.errors, 1);
    assert.equal(summary.totals.prompt_tokens, 5 + 2 + 3);
    assert.equal(summary.totals.completion_tokens, 10 + 7);
    assert.equal(summary.totals.total_tokens, summary.totals.prompt_tokens + summary.totals.completion_tokens);
    assert.equal(summary.totals.avg_latency_ms, 175);

    const today = summary.series[summary.series.length - 1];
    assert.equal(today.requests, 3);
    assert.equal(today.tokens, 17);
    assert.equal(today.errors, 1);
    assert.equal(summary.series[0].requests, 0);

    assert.equal(summary.keys.length, 1);
    assert.equal(summary.keys[0].key_id, "key_usage");
    assert.equal(summary.keys[0].requests, 2);
    assert.equal(summary.keys[0].tokens, 10);
    assert.equal(summary.keys[0].errors, 1);
    assert.equal(summary.active_keys, 1);

    assert.deepEqual(
      summary.recent.map((r) => r.id),
      ["upg", "u400", "u200"],
    );
    assert.equal(summary.recent[0].key_name, null);
    assert.equal(summary.recent[2].key_name, "Key key_usage");
    assert.ok(!summary.recent.some((r) => r.id === "u429" || r.id === "udemo" || r.id === "uother"));
  });

  it("clamps the requested range and isolates accounts", async () => {
    assert.equal((await getUsageSummary(ctx.db, userId, 0)).days, 14);
    assert.equal((await getUsageSummary(ctx.db, userId, -5)).days, 1);
    assert.equal((await getUsageSummary(ctx.db, userId, 1000)).days, 90);
    const other = await getUsageSummary(ctx.db, otherId, 7);
    assert.equal(other.totals.requests, 1);
    assert.equal(other.totals.completion_tokens, 50);
  });

  it("exports only the account's API/playground rows in the window, newest first, without 429s", async () => {
    const rows = await getUsageLogsForExport(ctx.db, userId, 7);
    assert.deepEqual(
      rows.map((r) => r.id),
      ["upg", "u400", "u200"],
    );
    assert.equal(rows[2].key_name, "Key key_usage");
    assert.equal(rows[0].key_name, null);
    assert.ok(!rows.some((r) => r.id === "u429" || r.id === "udemo" || r.id === "uother"));
  });
});

describe("getPublicPlatformStats", () => {
  it("counts every non-429 row but only status-200 rows contribute tokens and latency", async () => {
    const ctx = await createTestDb();
    try {
      const userId = await seedUser(ctx.db, "usr_stats", "stats@example.com");
      await seedKey(ctx.db, "key_stats", userId);
      const now = Date.now();
      await insertLog(ctx.db, { id: "s1", userId, keyId: "key_stats", status: 200, completionTokens: 12, latencyMs: 100, createdAt: now - 1000 });
      await insertLog(ctx.db, { id: "s2", userId, keyId: "key_stats", status: 200, completionTokens: 8, latencyMs: 201, createdAt: now - 500 });
      await insertLog(ctx.db, { id: "s3", userId, keyId: "key_stats", status: 502, errorCode: "upstream_unreachable", createdAt: now - 200 });
      await insertLog(ctx.db, { id: "s429", userId, keyId: "key_stats", status: 429, completionTokens: 999, latencyMs: 999, createdAt: now });
      await insertLog(ctx.db, { id: "sdemo", source: "demo", status: 200, completionTokens: 5, latencyMs: 50, createdAt: now - 2 * 86_400_000 });

      const stats = await getPublicPlatformStats(ctx.db);
      assert.equal(stats.total_requests, 4);
      assert.equal(stats.successful_generations, 3);
      assert.equal(stats.completion_tokens, 25);
      assert.equal(stats.avg_latency_ms, 117);
      assert.equal(stats.requests_24h, 3);
      assert.equal(stats.first_request_at, now - 2 * 86_400_000);
    } finally {
      ctx.cleanup();
    }
  });

  it("returns zeroed stats for an empty database", async () => {
    const ctx = await createTestDb();
    try {
      const stats = await getPublicPlatformStats(ctx.db);
      assert.deepEqual(stats, {
        total_requests: 0,
        successful_generations: 0,
        completion_tokens: 0,
        avg_latency_ms: null,
        requests_24h: 0,
        first_request_at: null,
      });
    } finally {
      ctx.cleanup();
    }
  });
});
