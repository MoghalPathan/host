import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { applySessionCookie, createSession, hashPassword, isSecureRequest, parseSignup } from "@/lib/auth";
import { dbGet, dbRun, getDb } from "@/lib/db";
import type { AuthUser } from "@/lib/dto";
import { ApiError, jsonError, jsonOk, readJsonBody, toApiError } from "@/lib/http";
import { consumeSignupQuota } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  try {
    const body = await readJsonBody(req);
    const input = parseSignup(body);
    const db = await getDb();
    // Per-IP account creation budget: blocks scripted signups before any password hashing.
    await consumeSignupQuota(db, req);

    const existing = await dbGet<{ id: string }>(db, "SELECT id FROM users WHERE email = ? LIMIT 1", [input.email]);
    if (existing) {
      throw new ApiError(409, "invalid_request_error", "email_taken", "An account with this email already exists. Sign in instead.", {
        param: "email",
      });
    }

    const id = `usr_${randomUUID().replace(/-/g, "")}`;
    const now = Date.now();
    const passwordHash = await hashPassword(input.password);

    try {
      await dbRun(
        db,
        "INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
        [id, input.email, input.name, passwordHash, now],
      );
    } catch (err) {
      if (/UNIQUE/i.test(String((err as Error)?.message ?? ""))) {
        throw new ApiError(409, "invalid_request_error", "email_taken", "An account with this email already exists. Sign in instead.", {
          param: "email",
        });
      }
      throw err;
    }

    const { token } = await createSession(db, id, { userAgent: req.headers.get("user-agent") });
    const user: AuthUser = { id, email: input.email, name: input.name, created_at: now };
    const res = jsonOk({ user }, { status: 201 });
    applySessionCookie(res, token, isSecureRequest(req));
    return res;
  } catch (err) {
    return jsonError(toApiError(err));
  }
}
