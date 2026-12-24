import type { NextRequest } from "next/server";
import { listUserSessions, requireSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonError, jsonOk, toApiError } from "@/lib/http";

export const dynamic = "force-dynamic";

/** GET /api/account/sessions — active sessions for the signed-in account, current one flagged. */
export async function GET(req: NextRequest) {
  try {
    const session = await requireSession(req);
    const db = await getDb();
    const sessions = await listUserSessions(db, session.user.id, session.tokenHash);
    return jsonOk({ sessions });
  } catch (err) {
    return jsonError(toApiError(err));
  }
}
