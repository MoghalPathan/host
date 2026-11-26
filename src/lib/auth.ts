// Authentication: scrypt password hashes, opaque session tokens stored as SHA-256, and cookie helpers.
// See docs/auth.md for the full flow and the HTTPS-only Secure cookie rule.

// Accounts & sessions: scrypt password hashing, opaque session tokens stored as SHA-256
// hashes, and an httpOnly cookie. No third-party auth service required.

import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";
import type { Client } from "@libsql/client";
import { dbGet, dbRun, getDb } from "./db";
import type { AuthUser } from "./dto";
import { ApiError } from "./http";

export const SESSION_COOKIE = "qs_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function scryptAsync(password: string, salt: Buffer, keylen: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCb(
      password.normalize("NFKC"),
      salt,
      keylen,
      { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: 128 * 1024 * 1024 },
      (err, derivedKey) => (err ? reject(err) : resolve(derivedKey)),
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await scryptAsync(password, salt, SCRYPT_KEYLEN);
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString("base64url")}$${derived.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  try {
    const parts = stored.split("$");
    if (parts.length !== 6 || parts[0] !== "scrypt") return false;
    const salt = Buffer.from(parts[4], "base64url");
    const expected = Buffer.from(parts[5], "base64url");
    const derived = await scryptAsync(password, salt, expected.length);
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export async function createSession(db: Client, userId: string): Promise<{ token: string; expiresAt: number }> {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  await dbRun(db, "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)", [
    sha256Hex(token),
    userId,
    now,
    expiresAt,
  ]);
  return { token, expiresAt };
}

/** Cookies are marked Secure only when the request itself arrived over HTTPS. */
export function isSecureRequest(req: Request): boolean {
  const proto = req.headers.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0].trim() === "https";
  try {
    return new URL(req.url).protocol === "https:";
  } catch {
    return false;
  }
}

export function applySessionCookie(res: NextResponse, token: string, secure: boolean): void {
  res.cookies.set({
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export function clearSessionCookie(res: NextResponse, secure: boolean): void {
  res.cookies.set({
    name: SESSION_COOKIE,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 0,
  });
}

export interface ActiveSession {
  user: AuthUser;
  tokenHash: string;
}

async function sessionFromToken(token: string | undefined | null): Promise<ActiveSession | null> {
  if (!token) return null;
  const tokenHash = sha256Hex(token);
  const db = await getDb();
  const row = await dbGet<AuthUser & { expires_at: number }>(
    db,
    `SELECT u.id, u.email, u.name, u.created_at, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?`,
    [tokenHash],
  );
  if (!row || Number(row.expires_at) <= Date.now()) return null;
  return {
    tokenHash,
    user: { id: row.id, email: row.email, name: row.name, created_at: Number(row.created_at) },
  };
}

/** Session from the request cookie (route handlers and middleware-style callers). */
export async function getSession(req: NextRequest): Promise<ActiveSession | null> {
  return sessionFromToken(req.cookies.get(SESSION_COOKIE)?.value);
}

/** Session from Next's cookie store (server components and layouts). */
export async function getCurrentSession(): Promise<ActiveSession | null> {
  const store = await cookies();
  return sessionFromToken(store.get(SESSION_COOKIE)?.value);
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const session = await getCurrentSession();
  return session?.user ?? null;
}

export async function destroySession(db: Client, tokenHash: string): Promise<void> {
  await dbRun(db, "DELETE FROM sessions WHERE token_hash = ?", [tokenHash]);
}

export async function requireSession(req: NextRequest): Promise<ActiveSession> {
  const session = await getSession(req);
  if (!session) {
    throw new ApiError(401, "authentication_error", "not_authenticated", "Sign in to continue.");
  }
  return session;
}

/* ───────────────────────────── input validation ───────────────────────────── */

export function normalizeEmail(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export interface SignupInput {
  name: string;
  email: string;
  password: string;
}

export function parseSignup(body: unknown): SignupInput {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ApiError(400, "invalid_request_error", "invalid_body", "Send a JSON object with name, email and password.");
  }
  const raw = body as Record<string, unknown>;
  const name = typeof raw.name === "string" ? raw.name.trim().replace(/\s+/g, " ") : "";
  const email = normalizeEmail(raw.email);
  const password = typeof raw.password === "string" ? raw.password : "";

  if (name.length < 1) {
    throw new ApiError(400, "invalid_request_error", "invalid_name", "Enter your name.", { param: "name" });
  }
  if ([...name].length > 60) {
    throw new ApiError(400, "invalid_request_error", "invalid_name", "Name must be 60 characters or fewer.", { param: "name" });
  }
  if (!EMAIL_RE.test(email) || email.length > 254) {
    throw new ApiError(400, "invalid_request_error", "invalid_email", "Enter a valid email address.", { param: "email" });
  }
  if (password.length < 8) {
    throw new ApiError(400, "invalid_request_error", "weak_password", "Password must be at least 8 characters.", { param: "password" });
  }
  if (password.length > 200) {
    throw new ApiError(400, "invalid_request_error", "weak_password", "Password must be 200 characters or fewer.", { param: "password" });
  }
  return { name, email, password };
}
