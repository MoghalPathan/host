// Periodic database housekeeping: expired sessions, expired rate-limit events and old request logs.
// Runs lazily at most once per interval per process; safe to call from any request path.

import type { Client } from "@libsql/client";
import { dbRun } from "./db";

const DAY_MS = 86_400_000;
const MAINTENANCE_INTERVAL_MS = 5 * 60_000;
/** Request logs older than this are deleted. Usage views cover at most 90 days, so 180 keeps headroom. */
export const LOG_RETENTION_DAYS = 180;

export interface MaintenanceReport {
  rate_events: number;
  sessions: number;
  logs: number;
}

export async function runMaintenance(db: Client, now = Date.now()): Promise<MaintenanceReport> {
  const events = await dbRun(db, "DELETE FROM rate_limit_events WHERE expires_at <= ?", [now]);
  const sessions = await dbRun(db, "DELETE FROM sessions WHERE expires_at <= ?", [now]);
  const logs = await dbRun(db, "DELETE FROM request_logs WHERE created_at < ?", [now - LOG_RETENTION_DAYS * DAY_MS]);
  return {
    rate_events: Number(events.rowsAffected),
    sessions: Number(sessions.rowsAffected),
    logs: Number(logs.rowsAffected),
  };
}

type GlobalWithMaintenance = typeof globalThis & { __qrioseraLastMaintenance?: number };
const g = globalThis as GlobalWithMaintenance;

/** Fire-and-forget maintenance, throttled to once per interval per process. Never throws. */
export function maybeRunMaintenance(db: Client): void {
  const now = Date.now();
  const last = g.__qrioseraLastMaintenance ?? 0;
  if (now - last < MAINTENANCE_INTERVAL_MS) return;
  g.__qrioseraLastMaintenance = now;
  runMaintenance(db, now).catch((err) => {
    // A failed cleanup must never affect the request that triggered it; retry on the next interval.
    g.__qrioseraLastMaintenance = 0;
    console.error("[maintenance] cleanup failed:", err);
  });
}

export const MAINTENANCE_INTERVAL = MAINTENANCE_INTERVAL_MS;
