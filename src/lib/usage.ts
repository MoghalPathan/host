// Usage analytics and request logging, persisted in libSQL.
//
// Every request that reaches the gateway (success or failure) becomes a `request_logs` row,
// which powers the dashboard, per-key stats and aggregate telemetry. Rate limiting is
// separate: it reserves slots atomically in `rate_limit_events` (see src/lib/rate-limit.ts),
// so a burst of concurrent requests cannot overshoot a limit. 429 rows are logged for
// diagnostics but excluded from every usage view. See docs/rate-limits.md.

import type { Client } from "@libsql/client";
import { dbAll, dbGet, dbRun } from "./db";
import type { PlatformStats, UsageDay, UsageKeyStat, UsageLogRow, UsageSummary, UsageTotals } from "./dto";

const DAY_MS = 86_400_000;

/* ───────────────────────────── request logging ───────────────────────────── */

export type LogSource = "api" | "playground" | "demo";

export interface LogEntry {
  id: string;
  userId: string | null;
  keyId: string | null;
  /** Snapshot of the key label at request time; survives key deletion (key_id becomes NULL). */
  keyName?: string | null;
  keyPrefix?: string | null;
  source: LogSource;
  clientHash?: string | null;
  status: number;
  errorCode?: string | null;
  promptTokens?: number;
  completionTokens?: number;
  latencyMs?: number;
  promptPreview?: string | null;
}

const INSERT_LOG_SQL = `INSERT INTO request_logs
  (id, user_id, key_id, key_name, key_prefix, source, client_hash, created_at, status, error_code,
   prompt_tokens, completion_tokens, latency_ms, prompt_preview)
 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

function logArgs(e: LogEntry, keyId: string | null): Array<string | number | null> {
  return [
    e.id,
    e.userId,
    keyId,
    e.keyName ?? null,
    e.keyPrefix ?? null,
    e.source,
    e.clientHash ?? null,
    Date.now(),
    e.status,
    e.errorCode ?? null,
    e.promptTokens ?? 0,
    e.completionTokens ?? 0,
    e.latencyMs ?? 0,
    e.promptPreview ?? null,
  ];
}

/**
 * Writes a log row. Never throws: observability must not break an API response.
 * If the API key was deleted while the request was in flight, the foreign key rejects the
 * insert; retry once with key_id NULL so the account still gets its usage row.
 */
export async function logRequest(db: Client, e: LogEntry): Promise<void> {
  try {
    await dbRun(db, INSERT_LOG_SQL, logArgs(e, e.keyId));
  } catch (err) {
    const message = String((err as Error)?.message ?? "");
    if (e.keyId !== null && /FOREIGN KEY/i.test(message)) {
      try {
        await dbRun(db, INSERT_LOG_SQL, logArgs(e, null));
        return;
      } catch (retryErr) {
        console.error("[usage] failed to write request log after key fallback:", retryErr);
        return;
      }
    }
    console.error("[usage] failed to write request log:", err);
  }
}

export function promptPreview(prompt: string): string {
  return prompt.replace(/\s+/g, " ").trim().slice(0, 140);
}

/* ───────────────────────────── dashboard queries ───────────────────────────── */

function utcDayKey(ts: number): string {
  return new Date(ts).toISOString().slice(0, 10);
}

function dayLabel(ts: number): string {
  return new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

export async function getUsageSummary(db: Client, userId: string, daysInput = 14): Promise<UsageSummary> {
  const days = Math.min(Math.max(Math.floor(daysInput) || 14, 1), 90);
  const now = Date.now();
  const today = new Date(now);
  const todayStart = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const since = todayStart - (days - 1) * DAY_MS;

  // 429 rows are kept for diagnostics only; they never appear in usage views.
  const userFilter = "user_id = ? AND source IN ('api', 'playground') AND status != 429";

  const totalsRow = await dbGet<{
    requests: number;
    prompt_tokens: number;
    completion_tokens: number;
    errors: number;
    avg_latency_ms: number | null;
  }>(
    db,
    `SELECT COUNT(*) AS requests,
            COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
            COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
            COALESCE(SUM(CASE WHEN status >= 400 THEN 1 ELSE 0 END), 0) AS errors,
            AVG(CASE WHEN status = 200 THEN latency_ms END) AS avg_latency_ms
       FROM request_logs
      WHERE ${userFilter} AND created_at >= ?`,
    [userId, since],
  );

  const totals: UsageTotals = {
    requests: Number(totalsRow?.requests ?? 0),
    prompt_tokens: Number(totalsRow?.prompt_tokens ?? 0),
    completion_tokens: Number(totalsRow?.completion_tokens ?? 0),
    total_tokens:
      Number(totalsRow?.prompt_tokens ?? 0) + Number(totalsRow?.completion_tokens ?? 0),
    errors: Number(totalsRow?.errors ?? 0),
    avg_latency_ms:
      totalsRow?.avg_latency_ms === null || totalsRow?.avg_latency_ms === undefined
        ? null
        : Math.round(Number(totalsRow.avg_latency_ms)),
  };

  const seriesRows = await dbAll<{ d: string; requests: number; tokens: number; errors: number }>(
    db,
    `SELECT date(created_at / 1000, 'unixepoch') AS d,
            COUNT(*) AS requests,
            COALESCE(SUM(completion_tokens), 0) AS tokens,
            COALESCE(SUM(CASE WHEN status >= 400 THEN 1 ELSE 0 END), 0) AS errors
       FROM request_logs
      WHERE ${userFilter} AND created_at >= ?
      GROUP BY d`,
    [userId, since],
  );
  const byDay = new Map(seriesRows.map((r) => [r.d, r]));
  const series: UsageDay[] = [];
  for (let i = 0; i < days; i++) {
    const ts = since + i * DAY_MS;
    const key = utcDayKey(ts);
    const row = byDay.get(key);
    series.push({
      date: key,
      label: dayLabel(ts),
      requests: Number(row?.requests ?? 0),
      tokens: Number(row?.tokens ?? 0),
      errors: Number(row?.errors ?? 0),
    });
  }

  const keyRows = await dbAll<{
    key_id: string;
    name: string;
    prefix: string;
    last4: string;
    revoked_at: number | null;
    requests: number;
    tokens: number;
    errors: number;
  }>(
    db,
    `SELECT k.id AS key_id, k.name, k.prefix, k.last4, k.revoked_at,
            COUNT(r.id) AS requests,
            COALESCE(SUM(CASE WHEN r.status = 200 THEN r.completion_tokens ELSE 0 END), 0) AS tokens,
            COALESCE(SUM(CASE WHEN r.status >= 400 THEN 1 ELSE 0 END), 0) AS errors
       FROM api_keys k
       LEFT JOIN request_logs r ON r.key_id = k.id AND r.created_at >= ? AND r.status != 429
      WHERE k.user_id = ?
      GROUP BY k.id
      ORDER BY (k.revoked_at IS NOT NULL) ASC, requests DESC, k.created_at DESC`,
    [since, userId],
  );
  const keys: UsageKeyStat[] = keyRows.map((r) => ({
    key_id: r.key_id,
    name: r.name,
    prefix: r.prefix,
    last4: r.last4,
    revoked: r.revoked_at !== null,
    requests: Number(r.requests ?? 0),
    tokens: Number(r.tokens ?? 0),
    errors: Number(r.errors ?? 0),
  }));

  const recentRows = await dbAll<UsageLogRow>(
    db,
    `SELECT r.id, r.created_at, r.source, r.status, r.error_code, r.prompt_tokens, r.completion_tokens,
            r.latency_ms, r.prompt_preview, r.key_id,
            COALESCE(k.name, r.key_name) AS key_name, COALESCE(k.prefix, r.key_prefix) AS key_prefix
       FROM request_logs r
       LEFT JOIN api_keys k ON k.id = r.key_id
      WHERE r.user_id = ? AND r.source IN ('api', 'playground') AND r.status != 429
      ORDER BY r.created_at DESC
      LIMIT 50`,
    [userId],
  );
  const recent: UsageLogRow[] = recentRows.map((r) => ({
    ...r,
    created_at: Number(r.created_at),
    status: Number(r.status),
    prompt_tokens: Number(r.prompt_tokens ?? 0),
    completion_tokens: Number(r.completion_tokens ?? 0),
    latency_ms: Number(r.latency_ms ?? 0),
  }));

  const active = await dbGet<{ c: number }>(
    db,
    "SELECT COUNT(*) AS c FROM api_keys WHERE user_id = ? AND revoked_at IS NULL",
    [userId],
  );

  return {
    days,
    generated_at: now,
    totals,
    series,
    keys,
    recent,
    active_keys: Number(active?.c ?? 0),
  };
}

/** Request-log rows for CSV export: same visibility rules as the usage page (own logs, 429s excluded). */
export async function getUsageLogsForExport(db: Client, userId: string, daysInput = 14): Promise<UsageLogRow[]> {
  const days = Math.min(Math.max(Math.floor(daysInput) || 14, 1), 90);
  const since = Date.now() - days * DAY_MS;
  const rows = await dbAll<UsageLogRow>(
    db,
    `SELECT r.id, r.created_at, r.source, r.status, r.error_code, r.prompt_tokens, r.completion_tokens,
            r.latency_ms, r.prompt_preview, r.key_id,
            COALESCE(k.name, r.key_name) AS key_name, COALESCE(k.prefix, r.key_prefix) AS key_prefix
       FROM request_logs r
       LEFT JOIN api_keys k ON k.id = r.key_id
      WHERE r.user_id = ? AND r.source IN ('api', 'playground') AND r.status != 429 AND r.created_at >= ?
      ORDER BY r.created_at DESC
      LIMIT 5000`,
    [userId, since],
  );
  return rows.map((r) => ({
    ...r,
    created_at: Number(r.created_at),
    status: Number(r.status),
    prompt_tokens: Number(r.prompt_tokens ?? 0),
    completion_tokens: Number(r.completion_tokens ?? 0),
    latency_ms: Number(r.latency_ms ?? 0),
  }));
}

/**
 * Public, aggregate platform telemetry for the Mission Control status page.
 * Counts only; no prompts, keys or account identifying data. 429 responses are excluded.
 */
export async function getPublicPlatformStats(db: Client): Promise<PlatformStats> {
  const row = await dbGet<{
    total_requests: number;
    successful_generations: number;
    completion_tokens: number;
    avg_latency_ms: number | null;
    requests_24h: number;
    first_request_at: number | null;
  }>(
    db,
    `SELECT COUNT(*) AS total_requests,
            COALESCE(SUM(CASE WHEN status = 200 THEN 1 ELSE 0 END), 0) AS successful_generations,
            COALESCE(SUM(CASE WHEN status = 200 THEN completion_tokens ELSE 0 END), 0) AS completion_tokens,
            AVG(CASE WHEN status = 200 THEN latency_ms END) AS avg_latency_ms,
            COALESCE(SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END), 0) AS requests_24h,
            MIN(created_at) AS first_request_at
       FROM request_logs
      WHERE status != 429`,
    [Date.now() - DAY_MS],
  );
  return {
    total_requests: Number(row?.total_requests ?? 0),
    successful_generations: Number(row?.successful_generations ?? 0),
    completion_tokens: Number(row?.completion_tokens ?? 0),
    avg_latency_ms:
      row?.avg_latency_ms === null || row?.avg_latency_ms === undefined ? null : Math.round(Number(row.avg_latency_ms)),
    requests_24h: Number(row?.requests_24h ?? 0),
    first_request_at:
      row?.first_request_at === null || row?.first_request_at === undefined ? null : Number(row.first_request_at),
  };
}
