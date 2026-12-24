import type { NextRequest } from "next/server";
import {
  applySessionCookie,
  createSession,
  hashPassword,
  isSecureRequest,
  normalizeEmail,
  verifyPassword,
} from "@/lib/auth";
import { dbGet, getDb } from "@/lib/db";
import type { AuthUser } from "@/lib/dto";
import { ApiError, jsonError, jsonOk, readJsonBody, toApiError } from "@/lib/http";
import {
  checkLoginAllowed,
  checkTotpAttempts,
  clearLoginFailures,
  clearTotpFailures,
  recordLoginFailure,
  recordTotpFailure,
} from "@/lib/rate-limit";
import { isTwoFactorEnabled, verifySecondFactor } from "@/lib/two-factor";

// A dummy hash so unknown emails take the same scrypt time as known ones.
let dummyHash: Promise<string> | null = null;
function getDummyHash(): Promise<string> {
  if (!dummyHash) dummyHash = hashPassword("qriosera-timing-equalizer");
  return dummyHash;
}

export async function POST(req: NextRequest) {
  try {
    const body = await readJsonBody(req);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new ApiError(400, "invalid_request_error", "invalid_request", "Send a JSON object with email and password.");
    }
    const raw = body as Record<string, unknown>;
    const email = normalizeEmail(raw.email);
    const password = typeof raw.password === "string" ? raw.password : "";
    if (!email || !password) {
      throw new ApiError(400, "invalid_request_error", "missing_credentials", "Enter your email and password.");
    }

    const db = await getDb();
    // Brute-force protection is checked before the expensive scrypt verification.
    await checkLoginAllowed(db, req, email);
    if (password.length > 200) {
      await recordLoginFailure(db, req, email);
      throw new ApiError(401, "authentication_error", "invalid_credentials", "Incorrect email or password.");
    }
    const row = await dbGet<AuthUser & { password_hash: string }>(
      db,
      "SELECT id, email, name, created_at, password_hash FROM users WHERE email = ? LIMIT 1",
      [email],
    );
    const stored = row?.password_hash ?? (await getDummyHash());
    const ok = await verifyPassword(password, stored);
    if (!row || !ok) {
      await recordLoginFailure(db, req, email);
      throw new ApiError(401, "authentication_error", "invalid_credentials", "Incorrect email or password.");
    }
    await clearLoginFailures(db, email);

    // Password is proven. Accounts with 2FA enabled need a TOTP or recovery code before a
    // session is created; the first round-trip asks for one without minting a cookie.
    if (await isTwoFactorEnabled(db, row.id)) {
      const rawCode = typeof raw.code === "string" ? raw.code.trim() : "";
      if (!rawCode) {
        return jsonOk({ two_factor_required: true });
      }
      await checkTotpAttempts(db, row.id);
      const second = await verifySecondFactor(db, row.id, rawCode);
      if (!second.ok) {
        await recordTotpFailure(db, row.id);
        throw new ApiError(
          401,
          "authentication_error",
          "invalid_verification_code",
          "That verification code or recovery code isn’t valid.",
          { param: "code" },
        );
      }
      await clearTotpFailures(db, row.id);
    }

    const { token } = await createSession(db, row.id, { userAgent: req.headers.get("user-agent") });
    const user: AuthUser = {
      id: row.id,
      email: row.email,
      name: row.name,
      created_at: Number(row.created_at),
    };
    const res = jsonOk({ user });
    applySessionCookie(res, token, isSecureRequest(req));
    return res;
  } catch (err) {
    return jsonError(toApiError(err));
  }
}
