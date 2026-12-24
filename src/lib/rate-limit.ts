// Sliding-window rate limiting backed by the `rate_limit_events` table.
//
// Admission is a single conditional INSERT ... SELECT ... WHERE count < limit. SQLite executes
// each statement atomically under its write lock, so concurrent requests cannot overshoot a
// limit the way a separate "count, then log later" check could. A rejected request never
// inserts an event, so retrying after a 429 never extends the window. Multi-bucket admission
// shares one event id and rolls back the earlier buckets if a later bucket is full.

import { createHash } from "node:crypto";
import type { Client } from "@libsql/client";
import { dbGet, dbRun } from "./db";
import { ApiError, clientIp, newId, rateLimitHeaders } from "./http";
import { maybeRunMaintenance } from "./maintenance";
import { LIMITS } from "./model-info";

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

export interface RateResult {
  limit: number;
  remaining: number;
  resetSeconds: number;
}

export interface RateBucketSpec {
  /** Stable bucket key stored in rate_limit_events.bucket. */
  bucket: string;
  limit: number;
  windowMs: number;
  /** Error code when the bucket is full. */
  code: string;
  /** Error message, optionally built from the seconds until a slot frees up. */
  message: string | ((resetSeconds: number) => string);
}

export interface RateReservation {
  eventId: string;
  result: RateResult;
}

export interface KeyLike {
  id: string;
  user_id: string;
  rate_limit_rpm: number;
}

/** Failure budgets for credential endpoints. Exported so tests and docs use the same numbers. */
export const AUTH_LIMITS = {
  loginFailuresPerIp: { limit: 30, windowMs: 15 * MINUTE_MS },
  loginFailuresPerEmail: { limit: 10, windowMs: 15 * MINUTE_MS },
  signupsPerIp: { limit: 5, windowMs: HOUR_MS },
  passwordFailuresPerUser: { limit: 5, windowMs: 15 * MINUTE_MS },
  totpFailuresPerUser: { limit: 5, windowMs: 15 * MINUTE_MS },
} as const;

/** Abuse budgets for public showcase moderation hooks. */
export const MODERATION_LIMITS = {
  showcaseReportsPerIp: { limit: 10, windowMs: HOUR_MS },
} as const;

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function rateSalt(): string {
  return process.env.DEMO_RATE_SALT || process.env.SESSION_SECRET || "qriosera-demo-salt";
}

/**
 * Salted, scoped SHA-256 of the caller's IP. Raw IPs never reach the database.
 * `scope` separates demo, signup and login budgets so they cannot drain each other.
 */
export function clientIpHash(req: Request, scope: string): string {
  return sha256Hex(`${rateSalt()}:${scope}:${clientIp(req)}`);
}

function emailHash(email: string): string {
  return sha256Hex(`${rateSalt()}:email:${email}`);
}

function rateLimitError(code: string, message: string, limit: number, resetSeconds: number): ApiError {
  return new ApiError(429, "rate_limit_error", code, message, {
    headers: {
      ...rateLimitHeaders(limit, 0, resetSeconds),
      "retry-after": String(Math.max(1, Math.ceil(resetSeconds))),
    },
  });
}

function resetFromOldest(oldest: number | null, windowMs: number, now: number): number {
  if (oldest === null) return windowMs / 1000;
  return Math.max(1, (oldest + windowMs - now) / 1000);
}

function minutes(seconds: number): number {
  return Math.max(1, Math.ceil(seconds / 60));
}

/**
 * Atomically reserves one slot in `spec.bucket`. Throws a 429 ApiError with Retry-After and
 * X-RateLimit-* headers when the window is full. On success `remaining` already excludes
 * this request.
 */
export async function acquireRateLimit(
  db: Client,
  spec: RateBucketSpec,
  opts: { eventId?: string; now?: number } = {},
): Promise<RateReservation> {
  maybeRunMaintenance(db);
  const now = opts.now ?? Date.now();
  const eventId = opts.eventId ?? newId("rl");
  const limit = Math.max(1, Math.floor(spec.limit));
  const cutoff = now - spec.windowMs;

  const inserted = await dbRun(
    db,
    `INSERT INTO rate_limit_events (bucket, event_id, created_at, expires_at)
     SELECT ?, ?, ?, ?
      WHERE (SELECT COUNT(*) FROM rate_limit_events WHERE bucket = ? AND created_at > ?) < ?`,
    [spec.bucket, eventId, now, now + spec.windowMs, spec.bucket, cutoff, limit],
  );

  if (inserted.rowsAffected === 0) {
    const row = await dbGet<{ oldest: number | null }>(
      db,
      "SELECT MIN(created_at) AS oldest FROM rate_limit_events WHERE bucket = ? AND created_at > ?",
      [spec.bucket, cutoff],
    );
    const oldest = row?.oldest === null || row?.oldest === undefined ? null : Number(row.oldest);
    const resetSeconds = resetFromOldest(oldest, spec.windowMs, now);
    const message = typeof spec.message === "function" ? spec.message(resetSeconds) : spec.message;
    throw rateLimitError(spec.code, message, limit, resetSeconds);
  }

  const state = await dbGet<{ c: number; oldest: number | null }>(
    db,
    "SELECT COUNT(*) AS c, MIN(created_at) AS oldest FROM rate_limit_events WHERE bucket = ? AND created_at > ?",
    [spec.bucket, cutoff],
  );
  const used = Number(state?.c ?? 0);
  const oldest = state?.oldest === null || state?.oldest === undefined ? null : Number(state.oldest);
  return {
    eventId,
    result: {
      limit,
      remaining: Math.max(0, limit - used),
      resetSeconds: resetFromOldest(oldest, spec.windowMs, now),
    },
  };
}

/** Releases reserved slots (by event id) after a later bucket in the same request was rejected. */
export async function releaseRateLimits(db: Client, eventIds: string | string[]): Promise<void> {
  const ids = Array.isArray(eventIds) ? eventIds.filter(Boolean) : [eventIds];
  if (ids.length === 0) return;
  try {
    await dbRun(
      db,
      `DELETE FROM rate_limit_events WHERE event_id IN (${ids.map(() => "?").join(", ")})`,
      ids,
    );
  } catch (err) {
    console.error("[rate-limit] failed to release reservation:", err);
  }
}

/**
 * Reserves slots in several buckets as one unit. If any bucket is full, every slot reserved
 * by this call is released before the 429 is thrown.
 */
export async function acquireRateLimits(
  db: Client,
  specs: RateBucketSpec[],
  now = Date.now(),
): Promise<RateResult[]> {
  const eventId = newId("rl");
  const results: RateResult[] = [];
  for (const spec of specs) {
    try {
      const reservation = await acquireRateLimit(db, spec, { eventId, now });
      results.push(reservation.result);
    } catch (err) {
      await releaseRateLimits(db, eventId);
      throw err;
    }
  }
  return results;
}

/** Collapses bucket results into the response headers shape: tightest remaining, first bucket's window. */
export function combineRateResults(results: RateResult[]): RateResult {
  if (results.length === 0) {
    return { limit: LIMITS.requestsPerMinute, remaining: 0, resetSeconds: 60 };
  }
  const first = results[0];
  let remaining = first.remaining;
  for (const r of results) remaining = Math.min(remaining, r.remaining);
  return { limit: first.limit, remaining, resetSeconds: first.resetSeconds };
}

/* ───────────────────────────── generation limiters ───────────────────────────── */

/**
 * Per-key requests-per-minute and per-account rolling 24-hour quota. Both slots are reserved
 * atomically; if either is full the other is rolled back.
 */
export async function checkKeyRateLimits(db: Client, key: KeyLike): Promise<RateResult> {
  const configured = Number(key.rate_limit_rpm);
  const rpm = Number.isFinite(configured) && configured > 0 ? Math.floor(configured) : LIMITS.requestsPerMinute;
  const results = await acquireRateLimits(db, [
    {
      bucket: `key_rpm:${key.id}`,
      limit: rpm,
      windowMs: MINUTE_MS,
      code: "rate_limit_exceeded",
      message: (s) => `Rate limit reached: ${rpm} requests per minute for this API key. Retry in ${Math.ceil(s)}s.`,
    },
    {
      bucket: `user_day:${key.user_id}`,
      limit: LIMITS.requestsPerDay,
      windowMs: DAY_MS,
      code: "daily_quota_exceeded",
      message: (s) =>
        `Daily quota reached: ${LIMITS.requestsPerDay} requests per 24 hours on the free tier. Retry in ${minutes(s)} minutes.`,
    },
  ]);
  return combineRateResults(results);
}

/** Limit for playground calls that are not attributed to a specific key. */
export async function checkAccountPlaygroundLimit(db: Client, userId: string): Promise<RateResult> {
  const results = await acquireRateLimits(db, [
    {
      bucket: `pg_user_rpm:${userId}`,
      limit: LIMITS.requestsPerMinute,
      windowMs: MINUTE_MS,
      code: "rate_limit_exceeded",
      message: (s) =>
        `Rate limit reached: ${LIMITS.requestsPerMinute} playground requests per minute. Retry in ${Math.ceil(s)}s.`,
    },
    {
      bucket: `user_day:${userId}`,
      limit: LIMITS.requestsPerDay,
      windowMs: DAY_MS,
      code: "daily_quota_exceeded",
      message: (s) =>
        `Daily quota reached: ${LIMITS.requestsPerDay} requests per 24 hours on the free tier. Retry in ${minutes(s)} minutes.`,
    },
  ]);
  return combineRateResults(results);
}

/** Public landing-page demo: per-IP hash, `LIMITS.demo.requests` per `LIMITS.demo.windowMs`. */
export async function checkDemoRateLimit(db: Client, clientHash: string): Promise<RateResult> {
  const { windowMs, requests } = LIMITS.demo;
  const reservation = await acquireRateLimit(db, {
    bucket: `demo:${clientHash}`,
    limit: requests,
    windowMs,
    code: "demo_rate_limit_exceeded",
    message: (s) => {
      const mins = minutes(s);
      return `You've used all ${requests} free demo generations for now. Try again in about ${mins} minute${mins === 1 ? "" : "s"}, or create a free account to keep going.`;
    },
  });
  return reservation.result;
}

/** Local tokenizer calls: separate per-key bucket, does not consume generation quota. */
export async function checkTokenizeLimit(db: Client, keyId: string): Promise<RateResult> {
  const reservation = await acquireRateLimit(db, {
    bucket: `key_tokenize_rpm:${keyId}`,
    limit: LIMITS.tokenizePerMinute,
    windowMs: MINUTE_MS,
    code: "rate_limit_exceeded",
    message: (s) =>
      `Rate limit reached: ${LIMITS.tokenizePerMinute} tokenize requests per minute for this API key. Retry in ${Math.ceil(s)}s.`,
  });
  return reservation.result;
}

/* ───────────────────────────── credential abuse limits ───────────────────────────── */

async function failureBudget(
  db: Client,
  bucket: string,
  limit: number,
  windowMs: number,
  message: (resetSeconds: number) => string,
): Promise<void> {
  const now = Date.now();
  const row = await dbGet<{ c: number; oldest: number | null }>(
    db,
    "SELECT COUNT(*) AS c, MIN(created_at) AS oldest FROM rate_limit_events WHERE bucket = ? AND created_at > ?",
    [bucket, now - windowMs],
  );
  const used = Number(row?.c ?? 0);
  if (used < limit) return;
  const oldest = row?.oldest === null || row?.oldest === undefined ? null : Number(row.oldest);
  const resetSeconds = resetFromOldest(oldest, windowMs, now);
  throw rateLimitError("too_many_attempts", message(resetSeconds), limit, resetSeconds);
}

async function recordFailure(db: Client, bucket: string, windowMs: number): Promise<void> {
  const now = Date.now();
  await dbRun(
    db,
    "INSERT INTO rate_limit_events (bucket, event_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
    [bucket, newId("rl"), now, now + windowMs],
  );
}

async function clearBucket(db: Client, bucket: string): Promise<void> {
  await dbRun(db, "DELETE FROM rate_limit_events WHERE bucket = ?", [bucket]);
}

function loginBuckets(req: Request, email: string): { ip: string; email: string } {
  return {
    ip: `login_fail_ip:${clientIpHash(req, "login")}`,
    email: `login_fail_email:${emailHash(email)}`,
  };
}

/** Call before verifying credentials. Throws 429 when this IP or email has too many recent failures. */
export async function checkLoginAllowed(db: Client, req: Request, email: string): Promise<void> {
  maybeRunMaintenance(db);
  const buckets = loginBuckets(req, email);
  const { loginFailuresPerIp: ipRule, loginFailuresPerEmail: emailRule } = AUTH_LIMITS;
  await failureBudget(
    db,
    buckets.ip,
    ipRule.limit,
    ipRule.windowMs,
    (s) => `Too many failed sign-in attempts from this address. Try again in about ${minutes(s)} minutes.`,
  );
  await failureBudget(
    db,
    buckets.email,
    emailRule.limit,
    emailRule.windowMs,
    (s) => `Too many failed sign-in attempts for this account. Try again in about ${minutes(s)} minutes.`,
  );
}

/** Records a failed sign-in against both the IP and the account email hash. */
export async function recordLoginFailure(db: Client, req: Request, email: string): Promise<void> {
  const buckets = loginBuckets(req, email);
  await recordFailure(db, buckets.ip, AUTH_LIMITS.loginFailuresPerIp.windowMs);
  await recordFailure(db, buckets.email, AUTH_LIMITS.loginFailuresPerEmail.windowMs);
}

/** Clears the account's failure count after a successful sign-in. The IP count is kept. */
export async function clearLoginFailures(db: Client, email: string): Promise<void> {
  await clearBucket(db, `login_fail_email:${emailHash(email)}`);
}

/** Reserves one account-creation slot for this IP. Throws 429 when the hourly budget is spent. */
export async function consumeSignupQuota(db: Client, req: Request): Promise<RateResult> {
  const { limit, windowMs } = AUTH_LIMITS.signupsPerIp;
  const reservation = await acquireRateLimit(db, {
    bucket: `signup_ip:${clientIpHash(req, "signup")}`,
    limit,
    windowMs,
    code: "signup_rate_limited",
    message: (s) => `Too many accounts created from this address. Try again in about ${minutes(s)} minutes.`,
  });
  return reservation.result;
}

/** Call before verifying the current password on password change or account deletion. */
export async function checkPasswordAttempts(db: Client, userId: string): Promise<void> {
  maybeRunMaintenance(db);
  const { limit, windowMs } = AUTH_LIMITS.passwordFailuresPerUser;
  await failureBudget(
    db,
    `pw_fail:${userId}`,
    limit,
    windowMs,
    (s) => `Too many incorrect password attempts. Try again in about ${minutes(s)} minutes.`,
  );
}

export async function recordPasswordFailure(db: Client, userId: string): Promise<void> {
  await recordFailure(db, `pw_fail:${userId}`, AUTH_LIMITS.passwordFailuresPerUser.windowMs);
}

export async function clearPasswordFailures(db: Client, userId: string): Promise<void> {
  await clearBucket(db, `pw_fail:${userId}`);
}

/** Call before verifying a second-factor code. Throws 429 when the account's TOTP budget is spent. */
export async function checkTotpAttempts(db: Client, userId: string): Promise<void> {
  maybeRunMaintenance(db);
  const { limit, windowMs } = AUTH_LIMITS.totpFailuresPerUser;
  await failureBudget(db, `totp_fail:${userId}`, limit, windowMs, (s) =>
    `Too many incorrect verification codes. Try again in about ${minutes(s)} minutes.`,
  );
}

export async function recordTotpFailure(db: Client, userId: string): Promise<void> {
  await recordFailure(db, `totp_fail:${userId}`, AUTH_LIMITS.totpFailuresPerUser.windowMs);
}

export async function clearTotpFailures(db: Client, userId: string): Promise<void> {
  await clearBucket(db, `totp_fail:${userId}`);
}

/** Reserves one showcase-report slot for this IP. Throws 429 when the hourly report budget is spent. */
export async function consumeShowcaseReportQuota(db: Client, req: Request): Promise<RateResult> {
  const { limit, windowMs } = MODERATION_LIMITS.showcaseReportsPerIp;
  const reservation = await acquireRateLimit(db, {
    bucket: `showcase_report:${clientIpHash(req, "showcase-report")}`,
    limit,
    windowMs,
    code: "report_rate_limited",
    message: (s) => `Too many reports from this address. Try again in about ${minutes(s)} minutes.`,
  });
  return reservation.result;
}
