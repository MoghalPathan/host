import type { NextRequest } from "next/server";
import {
  changeAccountPassword,
  clearSessionCookie,
  deleteAccount,
  isSecureRequest,
  requireSession,
  updateAccountName,
} from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ApiError, jsonError, jsonOk, readJsonBody, toApiError } from "@/lib/http";
import {
  checkPasswordAttempts,
  clearPasswordFailures,
  recordPasswordFailure,
} from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * PATCH /api/account — signed-in account changes.
 *   { action: "profile", name }                          → updates the display name
 *   { action: "password", current_password, new_password } → changes the password, signs out other sessions
 */
export async function PATCH(req: NextRequest) {
  try {
    const session = await requireSession(req);
    const body = await readJsonBody(req, 8_192);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new ApiError(400, "invalid_request_error", "invalid_body", "Send a JSON object with an action.");
    }
    const raw = body as Record<string, unknown>;
    const action = raw.action;
    const db = await getDb();

    if (action === "profile") {
      const user = await updateAccountName(db, session.user.id, raw.name);
      return jsonOk({ user });
    }
    if (action === "password") {
      await checkPasswordAttempts(db, session.user.id);
      try {
        await changeAccountPassword(db, session, raw.current_password, raw.new_password);
      } catch (err) {
        if (err instanceof ApiError && err.code === "invalid_current_password") {
          await recordPasswordFailure(db, session.user.id);
        }
        throw err;
      }
      await clearPasswordFailures(db, session.user.id);
      return jsonOk({ ok: true });
    }
    throw new ApiError(400, "invalid_request_error", "invalid_action", "Action must be “profile” or “password”.");
  } catch (err) {
    return jsonError(toApiError(err));
  }
}

/**
 * DELETE /api/account — permanently deletes the signed-in account and all of its data.
 * Requires the current password in the JSON body: { password }.
 */
export async function DELETE(req: NextRequest) {
  try {
    const session = await requireSession(req);
    const body = await readJsonBody(req, 8_192);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new ApiError(400, "invalid_request_error", "invalid_body", "Send a JSON object with your password.");
    }
    const raw = body as Record<string, unknown>;
    const db = await getDb();
    await checkPasswordAttempts(db, session.user.id);
    try {
      await deleteAccount(db, session, raw.password);
    } catch (err) {
      if (err instanceof ApiError && err.code === "invalid_current_password") {
        await recordPasswordFailure(db, session.user.id);
      }
      throw err;
    }
    const res = jsonOk({ ok: true });
    clearSessionCookie(res, isSecureRequest(req));
    return res;
  } catch (err) {
    return jsonError(toApiError(err));
  }
}
