import type { NextRequest } from "next/server";
import { clearSessionCookie, isSecureRequest, requireSession, revokeUserSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ApiError, jsonError, jsonOk, toApiError } from "@/lib/http";

export const dynamic = "force-dynamic";

/**
 * DELETE /api/account/sessions/[id] — signs out one session owned by the account.
 * Revoking the current session also clears its cookie.
 */
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(req);
    const { id } = await ctx.params;
    const db = await getDb();
    const revoked = await revokeUserSession(db, session.user.id, id, session.tokenHash);
    if (!revoked.found) {
      throw new ApiError(404, "invalid_request_error", "session_not_found", "That session is no longer active.");
    }
    const res = jsonOk({ ok: true, current: revoked.current });
    if (revoked.current) clearSessionCookie(res, isSecureRequest(req));
    return res;
  } catch (err) {
    return jsonError(toApiError(err));
  }
}
