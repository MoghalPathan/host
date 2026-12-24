// Authentication: scrypt password hashes, opaque session tokens stored as SHA-256, and cookie helpers.
// See docs/auth.md for the full flow and the HTTPS-only Secure cookie rule.

// Accounts & sessions: scrypt password hashing, opaque session tokens stored as SHA-256
// hashes, and an httpOnly cookie. No third-party auth service required.

import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";
import type { Client } from "@libsql/client";
import { dbAll, dbBatch, dbGet, dbRun, getDb, OFFICIAL_USER_ID } from "./db";
import type { AuthUser, SessionView } from "./dto";
import { ApiError, newId } from "./http";
import { maybeRunMaintenance } from "./maintenance";
import { checkPasswordAttempts, clearPasswordFailures, recordPasswordFailure } from "./rate-limit";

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

/** Keeps the stored User-Agent display label to one bounded line; never trusted for auth. */
export function sanitizeUserAgent(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const clean = value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  if (!clean) return null;
  return Array.from(clean).slice(0, 200).join("");
}

export async function createSession(
  db: Client,
  userId: string,
  opts: { userAgent?: string | null } = {},
): Promise<{ token: string; expiresAt: number; sessionId: string }> {
  const token = randomBytes(32).toString("base64url");
  const sessionId = newId("ses");
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  // Opportunistically drop this user's expired sessions so the table stays small.
  await dbRun(db, "DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?", [userId, now]).catch(() => {});
  await dbRun(
    db,
    "INSERT INTO sessions (token_hash, user_id, created_at, expires_at, session_id, user_agent) VALUES (?, ?, ?, ?, ?, ?)",
    [sha256Hex(token), userId, now, expiresAt, sessionId, sanitizeUserAgent(opts.userAgent)],
  );
  return { token, expiresAt, sessionId };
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
  maybeRunMaintenance(db);
  const row = await dbGet<AuthUser & { expires_at: number }>(
    db,
    `SELECT u.id, u.email, u.name, u.created_at, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?`,
    [tokenHash],
  );
  if (!row) return null;
  if (Number(row.expires_at) <= Date.now()) {
    // Remove the expired row on sight; never fails a request if cleanup loses a race.
    dbRun(db, "DELETE FROM sessions WHERE token_hash = ? AND expires_at <= ?", [tokenHash, Date.now()]).catch(() => {});
    return null;
  }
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

/** Active (unexpired) sessions for the settings page, newest first, flagged against the caller's token. */
export async function listUserSessions(db: Client, userId: string, currentTokenHash: string): Promise<SessionView[]> {
  const rows = await dbAll<{
    session_id: string;
    created_at: number;
    expires_at: number;
    user_agent: string | null;
    token_hash: string;
  }>(
    db,
    `SELECT session_id, created_at, expires_at, user_agent, token_hash
       FROM sessions
      WHERE user_id = ? AND expires_at > ?
      ORDER BY created_at DESC, session_id DESC`,
    [userId, Date.now()],
  );
  return rows.map((row) => ({
    id: row.session_id,
    created_at: Number(row.created_at),
    expires_at: Number(row.expires_at),
    user_agent: row.user_agent ?? null,
    current: row.token_hash === currentTokenHash,
  }));
}

/**
 * Revokes one session owned by `userId` by its public id. Reports whether the revoked
 * session was the caller's own so the route can clear its cookie.
 */
export async function revokeUserSession(
  db: Client,
  userId: string,
  sessionId: string,
  currentTokenHash: string,
): Promise<{ found: boolean; current: boolean }> {
  const row = await dbGet<{ token_hash: string }>(
    db,
    "SELECT token_hash FROM sessions WHERE user_id = ? AND session_id = ? LIMIT 1",
    [userId, sessionId],
  );
  if (!row) return { found: false, current: false };
  await dbRun(db, "DELETE FROM sessions WHERE user_id = ? AND session_id = ?", [userId, sessionId]);
  return { found: true, current: row.token_hash === currentTokenHash };
}

/** Signs out every session except the caller's. Returns how many were removed. */
export async function revokeOtherSessions(db: Client, userId: string, currentTokenHash: string): Promise<number> {
  const res = await dbRun(db, "DELETE FROM sessions WHERE user_id = ? AND token_hash != ?", [userId, currentTokenHash]);
  return Number(res.rowsAffected);
}

export async function requireSession(req: NextRequest): Promise<ActiveSession> {
  const session = await getSession(req);
  if (!session) {
    throw new ApiError(401, "authentication_error", "not_authenticated", "Sign in to continue.");
  }
  return session;
}

/* ───────────────────────────── account management ───────────────────────────── */

function cleanName(value: unknown): string {
  const name = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (name.length < 1) {
    throw new ApiError(400, "invalid_request_error", "invalid_name", "Enter your name.", { param: "name" });
  }
  if ([...name].length > 60) {
    throw new ApiError(400, "invalid_request_error", "invalid_name", "Name must be 60 characters or fewer.", { param: "name" });
  }
  return name;
}

function checkNewPassword(value: unknown): string {
  const password = typeof value === "string" ? value : "";
  if (password.length < 8) {
    throw new ApiError(400, "invalid_request_error", "weak_password", "New password must be at least 8 characters.", {
      param: "new_password",
    });
  }
  if (password.length > 200) {
    throw new ApiError(400, "invalid_request_error", "weak_password", "New password must be 200 characters or fewer.", {
      param: "new_password",
    });
  }
  return password;
}

/** Updates the display name of the signed-in user. */
export async function updateAccountName(db: Client, userId: string, rawName: unknown): Promise<AuthUser> {
  const name = cleanName(rawName);
  await dbRun(db, "UPDATE users SET name = ? WHERE id = ?", [name, userId]);
  const row = await dbGet<AuthUser>(db, "SELECT id, email, name, created_at FROM users WHERE id = ? LIMIT 1", [userId]);
  if (!row) throw new ApiError(404, "invalid_request_error", "account_not_found", "Account not found.");
  return { ...row, created_at: Number(row.created_at) };
}

/**
 * Changes the password after verifying the current one. Every other session for the
 * account is signed out; the session that made the change stays valid.
 */
export async function changeAccountPassword(
  db: Client,
  session: ActiveSession,
  rawCurrent: unknown,
  rawNext: unknown,
): Promise<void> {
  const current = typeof rawCurrent === "string" ? rawCurrent : "";
  const next = checkNewPassword(rawNext);
  const row = await dbGet<{ password_hash: string }>(db, "SELECT password_hash FROM users WHERE id = ? LIMIT 1", [
    session.user.id,
  ]);
  if (!row || !(await verifyPassword(current, row.password_hash))) {
    throw new ApiError(401, "authentication_error", "invalid_current_password", "Current password is incorrect.", {
      param: "current_password",
    });
  }
  if (current === next) {
    throw new ApiError(400, "invalid_request_error", "password_unchanged", "Choose a password that differs from the current one.", {
      param: "new_password",
    });
  }
  const hash = await hashPassword(next);
  // Both statements commit together: a password change can never leave other sessions alive.
  await dbBatch(db, [
    { sql: "UPDATE users SET password_hash = ? WHERE id = ?", args: [hash, session.user.id] },
    {
      sql: "DELETE FROM sessions WHERE user_id = ? AND token_hash != ?",
      args: [session.user.id, session.tokenHash],
    },
  ]);
}

/**
 * Re-verifies the signed-in account's password for sensitive settings changes (2FA setup,
 * disable, recovery-code rotation), sharing the password-attempt failure budget.
 */
export async function verifyAccountPassword(
  db: Client,
  userId: string,
  rawPassword: unknown,
  opts: { param?: string; message?: string } = {},
): Promise<void> {
  await checkPasswordAttempts(db, userId);
  const password = typeof rawPassword === "string" ? rawPassword : "";
  const row = await dbGet<{ password_hash: string }>(db, "SELECT password_hash FROM users WHERE id = ? LIMIT 1", [userId]);
  if (!row || !(await verifyPassword(password, row.password_hash))) {
    await recordPasswordFailure(db, userId);
    throw new ApiError(401, "authentication_error", "invalid_current_password", opts.message ?? "Password is incorrect.", {
      param: opts.param ?? "password",
    });
  }
  await clearPasswordFailures(db, userId);
}

/**
 * Permanently deletes the account after verifying the password. Removes the user's
 * keys, sessions, request logs and published showcase stories with it.
 */
export async function deleteAccount(db: Client, session: ActiveSession, rawPassword: unknown): Promise<void> {
  if (session.user.id === OFFICIAL_USER_ID) {
    throw new ApiError(400, "invalid_request_error", "protected_account", "The system account cannot be deleted.");
  }
  const password = typeof rawPassword === "string" ? rawPassword : "";
  const row = await dbGet<{ password_hash: string }>(db, "SELECT password_hash FROM users WHERE id = ? LIMIT 1", [
    session.user.id,
  ]);
  if (!row || !(await verifyPassword(password, row.password_hash))) {
    throw new ApiError(401, "authentication_error", "invalid_current_password", "Password is incorrect.", {
      param: "password",
    });
  }
  // One atomic batch: removing the user cascades to sessions, API keys, request logs and
  // showcase stories through the foreign keys, and clears this account's rate-limit buckets.
  const userId = session.user.id;
  await dbBatch(db, [
    {
      sql: "DELETE FROM rate_limit_events WHERE bucket IN (?, ?, ?, ?)",
      args: [`user_day:${userId}`, `pg_user_rpm:${userId}`, `pw_fail:${userId}`, `totp_fail:${userId}`],
    },
    { sql: "DELETE FROM users WHERE id = ? AND id != ?", args: [userId, OFFICIAL_USER_ID] },
  ]);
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
