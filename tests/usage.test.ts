// Usage and rate-limit tests against a throwaway SQLite database.

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { Client } from "@libsql/client";
import { dbRun } from "../src/lib/db";
import { ApiError } from "../src/lib/http";
import { LIMITS } from "../src/lib/model-info";
import {
  checkAccountPlaygroundLimit,
  checkDemoRateLimit,
  checkKeyRateLimits,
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
  rateLimitRpm: number = LIMITS.requestsPerMinute,
): Promise<void> {
  await dbRun(
    db,
    `INSERT INTO api_keys (id, user_id, name, prefix, last4, key_hash, created_at, rate_limit_rpm)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, userId, `Key ${id}`, "qs_live_test", "test", `hash_${id}`, Date.now(), rateLimitRpm],
  );
}

function isApiError(status: number, code: string) {
  return (err: unknown) => {
    assert.ok(err instanceof ApiError, `expected ApiError, got ${String(err)}`);
    assert.equal(err.status, status);
    assert.equal(err.code, code);
    return true;
  };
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
});

describe("checkKeyRateLimits", () => {
  let ctx: TestDb;
  let userId: string;
  before(async () => {
    ctx = await createTestDb();
    userId = await seedUser(ctx.db, "usr_rl", "rl@example.com");
  });
  after(() => ctx.cleanup());

  it("allows requests under the per-key minute limit and reports remaining", async () => {
    await seedKey(ctx.db, "key_a", userId, 3);
    await insertLog(ctx.db, { id: "a1", userId, keyId: "key_a" });
    await insertLog(ctx.db, { id: "a2", userId, keyId: "key_a" });

    const rate = await checkKeyRateLimits(ctx.db, { id: "key_a", user_id: userId, rate_limit_rpm: 3 });
    assert.equal(rate.limit, 3);
    assert.equal(rate.remaining, 1);
    assert.ok(rate.resetSeconds > 0 && rate.resetSeconds <= 60);
  });

  it("rejects once the minute window is full with 429 and Retry-After", async () => {
    await insertLog(ctx.db, { id: "a3", userId, keyId: "key_a" });
    await assert.rejects(
      () => checkKeyRateLimits(ctx.db, { id: "key_a", user_id: userId, rate_limit_rpm: 3 }),
      (err: unknown) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.status, 429);
        assert.equal(err.code, "rate_limit_exceeded");
        assert.equal(err.type, "rate_limit_error");
        assert.equal(err.headers["x-ratelimit-limit-requests"], "3");
        assert.equal(err.headers["x-ratelimit-remaining-requests"], "0");
        assert.ok(Number(err.headers["retry-after"]) >= 1);
        return true;
      },
    );
  });

  it("ignores 429 rows and rows outside the minute window", async () => {
    await seedKey(ctx.db, "key_b", userId, 2);
    const now = Date.now();
    await insertLog(ctx.db, { id: "b1", userId, keyId: "key_b", status: 200, createdAt: now });
    await insertLog(ctx.db, { id: "b2", userId, keyId: "key_b", status: 429, createdAt: now });
    await insertLog(ctx.db, { id: "b3", userId, keyId: "key_b", status: 429, createdAt: now });
    await insertLog(ctx.db, { id: "b4", userId, keyId: "key_b", status: 200, createdAt: now - 61_000 });

    const rate = await checkKeyRateLimits(ctx.db, { id: "key_b", user_id: userId, rate_limit_rpm: 2 });
    assert.equal(rate.remaining, 1);
  });

  it("enforces the rolling 24-hour account quota across keys, API and playground", async () => {
    const dailyUser = await seedUser(ctx.db, "usr_daily", "daily@example.com");
    await seedKey(ctx.db, "key_daily", dailyUser, 10_000);
    const now = Date.now();
    const statements = Array.from({ length: LIMITS.requestsPerDay }, (_, i) => ({
      sql: `INSERT INTO request_logs
              (id, user_id, key_id, source, client_hash, created_at, status, error_code, prompt_tokens, completion_tokens, latency_ms, prompt_preview)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        `daily_${i}`,
        dailyUser,
        i % 2 === 0 ? "key_daily" : null,
        i % 2 === 0 ? "api" : "playground",
        null,
        now - 60_000,
        200,
        null,
        1,
        1,
        10,
        null,
      ],
    }));
    for (let i = 0; i < statements.length; i += 500) {
      await ctx.db.batch(statements.slice(i, i + 500), "write");
    }

    await assert.rejects(
      () => checkKeyRateLimits(ctx.db, { id: "key_daily", user_id: dailyUser, rate_limit_rpm: 10_000 }),
      isApiError(429, "daily_quota_exceeded"),
    );
  });

  it("does not count demo rows toward the account daily quota", async () => {
    const demoUser = await seedUser(ctx.db, "usr_demo_quota", "demo-quota@example.com");
    await seedKey(ctx.db, "key_demo_quota", demoUser, 2);
    const now = Date.now();
    for (let i = 0; i < 5; i++) {
      await insertLog(ctx.db, { id: `dq_${i}`, userId: demoUser, source: "demo", createdAt: now });
    }
    await insertLog(ctx.db, { id: "dq_api", userId: demoUser, keyId: "key_demo_quota", createdAt: now });
    const rate = await checkKeyRateLimits(ctx.db, { id: "key_demo_quota", user_id: demoUser, rate_limit_rpm: 2 });
    assert.equal(rate.remaining, 1);
  });

  it("falls back to the default RPM for a zero/invalid key limit", async () => {
    const fallbackUser = await seedUser(ctx.db, "usr_fallback", "fallback@example.com");
    const rate = await checkKeyRateLimits(ctx.db, { id: "key_any", user_id: fallbackUser, rate_limit_rpm: 0 });
    assert.equal(rate.limit, LIMITS.requestsPerMinute);
  });
});

describe("checkAccountPlaygroundLimit and checkDemoRateLimit", () => {
  let ctx: TestDb;
  before(async () => {
    ctx = await createTestDb();
  });
  after(() => ctx.cleanup());

  it("limits keyless playground calls per account per minute", async () => {
    const userId = await seedUser(ctx.db, "usr_pg", "pg@example.com");
    const now = Date.now();
    // API rows for the same account must not consume the playground minute window.
    for (let i = 0; i < 25; i++) {
      await insertLog(ctx.db, { id: `pg_api_${i}`, userId, keyId: "some_key", source: "api", createdAt: now });
    }
    const ok = await checkAccountPlaygroundLimit(ctx.db, userId);
    assert.equal(ok.remaining, LIMITS.requestsPerMinute);

    for (let i = 0; i < LIMITS.requestsPerMinute; i++) {
      await insertLog(ctx.db, { id: `pg_${i}`, userId, source: "playground", createdAt: now });
    }
    await assert.rejects(() => checkAccountPlaygroundLimit(ctx.db, userId), isApiError(429, "rate_limit_exceeded"));
  });

  it("limits the public demo per client hash for five minutes", async () => {
    const now = Date.now();
    for (let i = 0; i < LIMITS.demo.requests; i++) {
      await insertLog(ctx.db, { id: `demo_${i}`, source: "demo", clientHash: "hash_a", createdAt: now });
    }
    await assert.rejects(() => checkDemoRateLimit(ctx.db, "hash_a"), isApiError(429, "demo_rate_limit_exceeded"));

    // 429 rows and rows older than the window do not count.
    const ok = await checkDemoRateLimit(ctx.db, "hash_b");
    assert.equal(ok.remaining, LIMITS.demo.requests);
    for (let i = 0; i < LIMITS.demo.requests; i++) {
      await insertLog(ctx.db, {
        id: `demo_old_${i}`,
        source: "demo",
        clientHash: "hash_c",
        createdAt: now - LIMITS.demo.windowMs - 1000,
      });
      await insertLog(ctx.db, { id: `demo_429_${i}`, source: "demo", clientHash: "hash_c", status: 429, createdAt: now });
    }
    const old = await checkDemoRateLimit(ctx.db, "hash_c");
    assert.equal(old.remaining, LIMITS.demo.requests);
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
