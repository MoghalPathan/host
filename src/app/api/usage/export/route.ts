import type { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonError, toApiError } from "@/lib/http";
import { getUsageLogsForExport } from "@/lib/usage";

export const dynamic = "force-dynamic";

const COLUMNS = [
  "id",
  "created_at_utc",
  "source",
  "status",
  "error_code",
  "key_name",
  "key_prefix",
  "prompt_tokens",
  "completion_tokens",
  "latency_ms",
  "prompt_preview",
] as const;

/** Quotes a CSV field and neutralises spreadsheet formula prefixes in free-text cells. */
function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

/**
 * GET /api/usage/export?days=14 — request-log CSV for the signed-in account.
 * Mirrors the usage page: API + Playground rows only, 429 responses excluded, newest first (max 5,000 rows).
 */
export async function GET(req: NextRequest) {
  try {
    const session = await requireSession(req);
    const rawDays = Number(req.nextUrl.searchParams.get("days") ?? "14");
    const days = [7, 14, 30, 90].includes(rawDays) ? rawDays : 14;
    const db = await getDb();
    const rows = await getUsageLogsForExport(db, session.user.id, days);

    const lines: string[] = [COLUMNS.join(",")];
    for (const row of rows) {
      lines.push(
        [
          row.id,
          new Date(row.created_at).toISOString(),
          row.source,
          row.status,
          row.error_code,
          row.key_name,
          row.key_prefix,
          row.prompt_tokens,
          row.completion_tokens,
          row.latency_ms,
          row.prompt_preview,
        ]
          .map(csvCell)
          .join(","),
      );
    }
    const csv = `${lines.join("\n")}\n`;
    const day = new Date().toISOString().slice(0, 10);
    return new Response(csv, {
      status: 200,
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="qriosera-usage-${days}d-${day}.csv"`,
        "cache-control": "no-store",
      },
    });
  } catch (err) {
    return jsonError(toApiError(err));
  }
}
