// Sliding-window rate limiting: atomic reservations, multi-bucket rollback, concurrency,
// credential abuse budgets, cleanup and response headers.

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { Client } from "@libsql/client";
import { dbAll, dbBatch, dbGet, dbRun } from "../src/lib/db";
import { ApiError } from "../src/lib/http";
import { runMaintenance } from "../src/lib/maintenance";
import { LIMITS } from "../src/lib/model-info";
import {
  AUTH_LIMITS,
  acquireRateLimit,
  checkAccountPlaygroundLimit,
  checkDemoRateLimit,
  checkKeyRateLimits,
  checkLoginAllowed,
  checkPasswordAttempts,
  checkTokenizeLimit,
  clearLoginFailures,
  clearPasswordFailures,
  clientIpHash,
  consumeSignupQuota,
  recordLoginFailure,
  recordPasswordFailure,
} from "../src/lib/rate-limit";
import { createTestDb, seedUser, type TestDb } from "./helpers";

function isApiError(status: number, code: string) {
  return (err: unknown) => {
    assert.ok(err instanceof ApiError, `expected ApiError, got ${String(err)}`);
    assert.equal(err.status, status);
    assert.equal(err.code, code);
    assert.ok(Number(err.headers["retry-after"]) >= 1);
    assert.ok(err.headers["x-ratelimit-limit-requests"]);
    assert.equal(err.headers["x-ratelimit-remaining-requests"], "0");
    return true;
  };
}

async function seedEvents(
  db: Client,
  bucket: string,
  count: number,
  createdAt = Date.now(),
  windowMs = 86_400_000,
): Promise<void> {
  const statements = Array.from({ length: count }, (_, i) => ({
    sql: "INSERT INTO rate_limit_events (bucket, event_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
    args: [bucket, `seed_${i}`, createdAt, createdAt + windowMs],
  }));
  for (let i = 0; i < statements.length; i += 500) {
    await dbBatch(db, statements.slice(i, i + 500));
  }
}

async function countEvents(db: Client, bucket: string): Promise<number> {
  const row = await dbGet<{ c: number }>(db, "SELECT COUNT(*) AS c FROM rate_limit_events WHERE bucket = ?", [bucket]);
  return Number(row?.c ?? 0);
}

describe("sliding-window reservations", () => {
  let ctx: TestDb;
  before(async () => {
    ctx = await createTestDb();
  });
  after(() => ctx.cleanup());

  it("reports remaining without counting the current request and slides with time", async () => {
    const spec = { bucket: "unit:slide", limit: 2, windowMs: 1_000, code: "rate_limit_exceeded", message: "slow down" };
    const first = await acquireRateLimit(ctx.db, spec, { now: 10_000 });
    assert.equal(first.result.limit, 2);
    assert.equal(first.result.remaining, 1);
    const second = await acquireRateLimit(ctx.db, spec, { now: 10_100 });
    assert.equal(second.result.remaining, 0);
    await assert.rejects(() => acquireRateLimit(ctx.db, spec, { now: 10_500 }), isApiError(429, "rate_limit_exceeded"));

    // Rejections never insert events, so the window still ends relative to the oldest success.
    assert.equal(await countEvents(ctx.db, "unit:slide"), 2);
    const afterWindow = await acquireRateLimit(ctx.db, spec, { now: 11_101 });
    assert.equal(afterWindow.result.remaining, 1);
  });

  it("releases a single event id across buckets", async () => {
    const first = await acquireRateLimit(
      ctx.db,
      { bucket: "unit:release_a", limit: 1, windowMs: 60_000, code: "x", message: "x" },
      { eventId: "rl_release" },
    );
    await acquireRateLimit(
      ctx.db,
      { bucket: "unit:release_b", limit: 1, windowMs: 60_000, code: "x", message: "x" },
      { eventId: "rl_release" },
    );
    const rows = await dbAll<{ bucket: string }>(ctx.db, "SELECT bucket FROM rate_limit_events WHERE event_id = ?", [
      "rl_release",
    ]);
    assert.equal(rows.length, 2);
    assert.ok(first.eventId);
  });
});

describe("generation and demo limiters", () => {
  let ctx: TestDb;
  before(async () => {
    ctx = await createTestDb();
  });
  after(() => ctx.cleanup());

  it("enforces the per-key minute limit with 429 headers, Retry-After and no window extension", async () => {
    const userId = await seedUser(ctx.db, "usr_rl_key", "rl-key@example.com");
    const key = { id: "key_a", user_id: userId, rate_limit_rpm: 3 };
    const first = await checkKeyRateLimits(ctx.db, key);
    assert.equal(first.limit, 3);
    assert.equal(first.remaining, 2);
    assert.ok(first.resetSeconds > 0 && first.resetSeconds <= 60);
    assert.equal((await checkKeyRateLimits(ctx.db, key)).remaining, 1);
    assert.equal((await checkKeyRateLimits(ctx.db, key)).remaining, 0);

    await assert.rejects(() => checkKeyRateLimits(ctx.db, key), isApiError(429, "rate_limit_exceeded"));
    await assert.rejects(() => checkKeyRateLimits(ctx.db, key), isApiError(429, "rate_limit_exceeded"));
    assert.equal(await countEvents(ctx.db, "key_rpm:key_a"), 3);
    assert.equal(await countEvents(ctx.db, `user_day:${userId}`), 3);
  });

  it("falls back to the default RPM for a zero/invalid key limit", async () => {
    const userId = await seedUser(ctx.db, "usr_rl_fallback", "rl-fallback@example.com");
    const rate = await checkKeyRateLimits(ctx.db, { id: "key_any", user_id: userId, rate_limit_rpm: 0 });
    assert.equal(rate.limit, LIMITS.requestsPerMinute);
  });

  it("never overshoots under concurrent requests", async () => {
    const userId = await seedUser(ctx.db, "usr_rl_race", "rl-race@example.com");
    const key = { id: "key_race", user_id: userId, rate_limit_rpm: 5 };
    const results = await Promise.allSettled(
      Array.from({ length: 25 }, () => checkKeyRateLimits(ctx.db, key)),
    );
    const ok = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    assert.equal(ok.length, 5);
    assert.equal(rejected.length, 20);
    for (const r of rejected) {
      assert.ok(r.reason instanceof ApiError);
      assert.equal(r.reason.status, 429);
      assert.equal(r.reason.code, "rate_limit_exceeded");
    }
    assert.equal(await countEvents(ctx.db, "key_rpm:key_race"), 5);
    assert.equal(await countEvents(ctx.db, `user_day:${userId}`), 5);
  });

  it("rolls back the per-key slot when the 24-hour account quota is full", async () => {
    const userId = await seedUser(ctx.db, "usr_rl_daily", "rl-daily@example.com");
    await seedEvents(ctx.db, `user_day:${userId}`, LIMITS.requestsPerDay);
    const key = { id: "key_rollback", user_id: userId, rate_limit_rpm: 10 };
    await assert.rejects(() => checkKeyRateLimits(ctx.db, key), isApiError(429, "daily_quota_exceeded"));
    assert.equal(await countEvents(ctx.db, "key_rpm:key_rollback"), 0, "no orphaned key event remains");

    // Playground calls share the account quota and roll back their minute slot too.
    await assert.rejects(() => checkAccountPlaygroundLimit(ctx.db, userId), isApiError(429, "daily_quota_exceeded"));
    assert.equal(await countEvents(ctx.db, `pg_user_rpm:${userId}`), 0);
  });

  it("keeps keyless playground minutes separate from API key minutes", async () => {
    const userId = await seedUser(ctx.db, "usr_rl_pg", "rl-pg@example.com");
    await checkKeyRateLimits(ctx.db, { id: "key_pg", user_id: userId, rate_limit_rpm: 2 });
    const playground = await checkAccountPlaygroundLimit(ctx.db, userId);
    assert.equal(playground.limit, LIMITS.requestsPerMinute);
    assert.equal(playground.remaining, LIMITS.requestsPerMinute - 1);
  });

  it("limits the public demo per client hash for five minutes", async () => {
    const { requests } = LIMITS.demo;
    for (let i = 0; i < requests; i++) {
      const r = await checkDemoRateLimit(ctx.db, "hash_a");
      assert.equal(r.remaining, requests - i - 1);
    }
    await assert.rejects(() => checkDemoRateLimit(ctx.db, "hash_a"), isApiError(429, "demo_rate_limit_exceeded"));
    assert.equal(await countEvents(ctx.db, "demo:hash_a"), requests);

    // A fresh hash gets a full window.
    const other = await checkDemoRateLimit(ctx.db, "hash_b");
    assert.equal(other.remaining, requests - 1);

    // Events outside the window do not count.
    const now = Date.now();
    await seedEvents(
      ctx.db,
      "demo:hash_old",
      requests,
      now - LIMITS.demo.windowMs - 10_000,
      LIMITS.demo.windowMs,
    );
    const old = await checkDemoRateLimit(ctx.db, "hash_old");
    assert.equal(old.remaining, requests - 1);
  });

  it("gives tokenization its own per-key budget without consuming generation quota", async () => {
    const userId = await seedUser(ctx.db, "usr_rl_tok", "rl-tok@example.com");
    await seedEvents(ctx.db, "key_tokenize_rpm:key_tok", LIMITS.tokenizePerMinute);
    await assert.rejects(() => checkTokenizeLimit(ctx.db, "key_tok"), isApiError(429, "rate_limit_exceeded"));
    assert.equal(await countEvents(ctx.db, "user_day:" + userId), 0);

    const fresh = await checkTokenizeLimit(ctx.db, "key_tok_fresh");
    assert.equal(fresh.limit, LIMITS.tokenizePerMinute);
    assert.equal(fresh.remaining, LIMITS.tokenizePerMinute - 1);
  });
});

describe("credential abuse limits", () => {
  let ctx: TestDb;
  before(async () => {
    ctx = await createTestDb();
  });
  after(() => ctx.cleanup());

  const reqFrom = (ip: string) =>
    new Request("https://qriosera.test/api/auth/login", { method: "POST", headers: { "x-forwarded-for": ip } });

  it("hashes client IPs with a scope so raw addresses never reach the database", () => {
    const req = reqFrom("203.0.113.9");
    const login = clientIpHash(req, "login");
    assert.match(login, /^[0-9a-f]{64}$/);
    assert.ok(!login.includes("203.0.113.9"));
    assert.notEqual(login, clientIpHash(req, "signup"));
    assert.notEqual(login, clientIpHash(reqFrom("203.0.113.10"), "login"));
  });

  it("locks an email after repeated failed sign-ins and clears it after success", async () => {
    const limit = AUTH_LIMITS.loginFailuresPerEmail.limit;
    const req = reqFrom("198.51.100.1");
    await checkLoginAllowed(ctx.db, req, "target@example.com");
    for (let i = 0; i < limit; i++) await recordLoginFailure(ctx.db, req, "target@example.com");
    await assert.rejects(() => checkLoginAllowed(ctx.db, req, "target@example.com"), isApiError(429, "too_many_attempts"));
    await clearLoginFailures(ctx.db, "target@example.com");
    await checkLoginAllowed(ctx.db, req, "target@example.com");
  });

  it("locks an IP after too many failures across different emails", async () => {
    const limit = AUTH_LIMITS.loginFailuresPerIp.limit;
    const req = reqFrom("198.51.100.2");
    for (let i = 0; i < limit; i++) await recordLoginFailure(ctx.db, req, `user${i}@example.com`);
    await assert.rejects(() => checkLoginAllowed(ctx.db, req, "another@example.com"), isApiError(429, "too_many_attempts"));
    await checkLoginAllowed(ctx.db, reqFrom("198.51.100.3"), "another@example.com");
  });

  it("caps signups per IP per hour and rolls back nothing important", async () => {
    const limit = AUTH_LIMITS.signupsPerIp.limit;
    const req = reqFrom("198.51.100.4");
    for (let i = 0; i < limit; i++) {
      const r = await consumeSignupQuota(ctx.db, req);
      assert.equal(r.remaining, limit - i - 1);
    }
    await assert.rejects(() => consumeSignupQuota(ctx.db, req), isApiError(429, "signup_rate_limited"));
    await consumeSignupQuota(ctx.db, reqFrom("198.51.100.5"));
  });

  it("throttles repeated wrong-password checks per account", async () => {
    const userId = await seedUser(ctx.db, "usr_rl_pw", "rl-pw@example.com");
    const limit = AUTH_LIMITS.passwordFailuresPerUser.limit;
    await checkPasswordAttempts(ctx.db, userId);
    for (let i = 0; i < limit; i++) await recordPasswordFailure(ctx.db, userId);
    await assert.rejects(() => checkPasswordAttempts(ctx.db, userId), isApiError(429, "too_many_attempts"));
    await clearPasswordFailures(ctx.db, userId);
    await checkPasswordAttempts(ctx.db, userId);
  });
});

describe("maintenance cleanup", () => {
  it("removes expired rate events, expired sessions and logs older than the retention window", async () => {
    const ctx = await createTestDb();
    try {
      const now = 1_800_000_000_000;
      const userId = await seedUser(ctx.db, "usr_maint", "maint@example.com");
      await dbRun(
        ctx.db,
        "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
        ["a".repeat(64), userId, now - 1000, now - 1],
      );
      await dbRun(
        ctx.db,
        "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
        ["b".repeat(64), userId, now - 1000, now + 60_000],
      );
      await dbRun(
        ctx.db,
        "INSERT INTO rate_limit_events (bucket, event_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
        ["old:bucket", "e1", now - 10_000, now - 1],
      );
      await dbRun(
        ctx.db,
        "INSERT INTO rate_limit_events (bucket, event_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
        ["new:bucket", "e2", now, now + 60_000],
      );
      const insertLog = (id: string, createdAt: number) =>
        dbRun(
          ctx.db,
          `INSERT INTO request_logs (id, user_id, key_id, source, client_hash, created_at, status, error_code,
                                     prompt_tokens, completion_tokens, latency_ms, prompt_preview)
           VALUES (?, ?, NULL, 'demo', NULL, ?, 200, NULL, 0, 0, 0, NULL)`,
          [id, userId, createdAt],
        );
      await insertLog("log_old", now - 181 * 86_400_000);
      await insertLog("log_keep", now - 10 * 86_400_000);

      const report = await runMaintenance(ctx.db, now);
      assert.equal(report.rate_events, 1);
      assert.equal(report.sessions, 1);
      assert.equal(report.logs, 1);
      assert.equal(await countEvents(ctx.db, "new:bucket"), 1);
      const logs = await dbAll<{ id: string }>(ctx.db, "SELECT id FROM request_logs ORDER BY id");
      assert.deepEqual(logs.map((l) => l.id), ["log_keep"]);
      const sessions = await dbAll<{ token_hash: string }>(ctx.db, "SELECT token_hash FROM sessions");
      assert.deepEqual(sessions.map((s) => s.token_hash), ["b".repeat(64)]);
    } finally {
      ctx.cleanup();
    }
  });
});
