import type { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonError, jsonOk, toApiError } from "@/lib/http";
import { getUsageSummary } from "@/lib/usage";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = await requireSession(req);
    const daysParam = Number(req.nextUrl.searchParams.get("days") ?? "14");
    const days = [7, 14, 30].includes(daysParam) ? daysParam : 14;
    const db = await getDb();
    const summary = await getUsageSummary(db, session.user.id, days);
    return jsonOk(summary);
  } catch (err) {
    return jsonError(toApiError(err));
  }
}
