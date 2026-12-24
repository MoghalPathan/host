import type { NextRequest } from "next/server";
import { requireSession, verifyAccountPassword } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ApiError, jsonError, jsonOk, readJsonBody, toApiError } from "@/lib/http";
import { regenerateRecoveryCodes } from "@/lib/two-factor";

export const dynamic = "force-dynamic";

/**
 * POST /api/account/2fa/recovery-codes — replaces all recovery codes for an enabled account.
 * Body: { password }. Old codes stop working; the new codes are returned once.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await requireSession(req);
    const body = await readJsonBody(req, 8_192);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new ApiError(400, "invalid_request_error", "invalid_body", "Send a JSON object with your password.");
    }
    const raw = body as Record<string, unknown>;
    const db = await getDb();
    await verifyAccountPassword(db, session.user.id, raw.password);
    const result = await regenerateRecoveryCodes(db, session.user.id);
    return jsonOk({ recovery_codes: result.recovery_codes });
  } catch (err) {
    return jsonError(toApiError(err));
  }
}
