import type { NextRequest } from "next/server";
import { clearSessionCookie, destroySession, getSession, isSecureRequest } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonError, jsonOk, toApiError } from "@/lib/http";

export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (session) {
      const db = await getDb();
      await destroySession(db, session.tokenHash);
    }
    const res = jsonOk({ ok: true });
    clearSessionCookie(res, isSecureRequest(req));
    return res;
  } catch (err) {
    return jsonError(toApiError(err));
  }
}
