import type { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ApiError, jsonError, jsonOk, readJsonBody, toApiError } from "@/lib/http";
import { clientIpHash, consumeShowcaseReportQuota } from "@/lib/rate-limit";
import { reportShowcaseItem } from "@/lib/showcase";

export const dynamic = "force-dynamic";

/**
 * POST /api/showcase/[id]/report — flags a community story for moderator review.
 * Body: { reason }. Works signed in or anonymously; reports are rate-limited per IP and
 * de-duplicated per reporter. Official starter stories cannot be reported.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const body = await readJsonBody(req, 8_192);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new ApiError(400, "invalid_request_error", "invalid_body", "Send a JSON object with a reason.");
    }
    const raw = body as Record<string, unknown>;
    const db = await getDb();
    const session = await getSession(req);
    await consumeShowcaseReportQuota(db, req);
    const reporterHash = session ? `user:${session.user.id}` : clientIpHash(req, "showcase-report");
    const result = await reportShowcaseItem(db, reporterHash, id, raw.reason);
    return jsonOk(result, { status: 201 });
  } catch (err) {
    return jsonError(toApiError(err));
  }
}
