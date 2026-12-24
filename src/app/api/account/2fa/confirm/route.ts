import type { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ApiError, jsonError, jsonOk, readJsonBody, toApiError } from "@/lib/http";
import { confirmTotpSetup } from "@/lib/two-factor";

export const dynamic = "force-dynamic";

/**
 * POST /api/account/2fa/confirm — finishes enrollment with a live 6-digit code.
 * Body: { code }. Enables 2FA and returns ten one-time recovery codes (shown once).
 */
export async function POST(req: NextRequest) {
  try {
    const session = await requireSession(req);
    const body = await readJsonBody(req, 8_192);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new ApiError(400, "invalid_request_error", "invalid_body", "Send a JSON object with your verification code.");
    }
    const raw = body as Record<string, unknown>;
    const db = await getDb();
    const result = await confirmTotpSetup(db, session.user.id, raw.code);
    return jsonOk({ enabled: true, recovery_codes: result.recovery_codes });
  } catch (err) {
    return jsonError(toApiError(err));
  }
}
