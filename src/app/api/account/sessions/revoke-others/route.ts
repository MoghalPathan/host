import type { NextRequest } from "next/server";
import { requireSession, revokeOtherSessions } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonError, jsonOk, toApiError } from "@/lib/http";

export const dynamic = "force-dynamic";

/** POST /api/account/sessions/revoke-others — signs out every other session, keeping this one. */
export async function POST(req: NextRequest) {
  try {
    const session = await requireSession(req);
    const db = await getDb();
    const revoked = await revokeOtherSessions(db, session.user.id, session.tokenHash);
    return jsonOk({ ok: true, revoked });
  } catch (err) {
    return jsonError(toApiError(err));
  }
}
