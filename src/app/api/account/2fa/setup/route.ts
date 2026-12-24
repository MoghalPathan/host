import type { NextRequest } from "next/server";
import { requireSession, verifyAccountPassword } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ApiError, jsonError, jsonOk, readJsonBody, toApiError } from "@/lib/http";
import { beginTotpSetup } from "@/lib/two-factor";

export const dynamic = "force-dynamic";

/**
 * POST /api/account/2fa/setup — starts authenticator enrollment.
 * Body: { password }. Returns the secret, otpauth URI and QR code; 2FA stays off until confirmed.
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
    const setup = await beginTotpSetup(db, session.user);
    return jsonOk(setup);
  } catch (err) {
    return jsonError(toApiError(err));
  }
}
