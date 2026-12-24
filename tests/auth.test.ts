// Auth and account route integration: brute-force throttling, signup quotas, password changes,
// session expiry cleanup and transactional account deletion.

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import type { Client } from "@libsql/client";
import { NextRequest } from "next/server";

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "qriosera-auth-"));
process.env.QRIOSERA_DATA_DIR = dataDir;

import { PATCH as accountPatch, DELETE as accountDelete } from "../src/app/api/account/route";
import { POST as loginPost } from "../src/app/api/auth/login/route";
import { POST as logoutPost } from "../src/app/api/auth/logout/route";
import { GET as meGet } from "../src/app/api/auth/me/route";
import { POST as signupPost } from "../src/app/api/auth/signup/route";
import { deleteAccount, sha256Hex } from "../src/lib/auth";
import { dbGet, dbRun, getDb, OFFICIAL_USER_ID } from "../src/lib/db";
import { createApiKey } from "../src/lib/keys";
import { clearLoginFailures, clearPasswordFailures } from "../src/lib/rate-limit";
import { createShowcaseItem } from "../src/lib/showcase";
import { logRequest } from "../src/lib/usage";

let db: Client;

function nextReq(
  pathname: string,
  method: string,
  body?: unknown,
  headers: Record<string, string> = {},
): NextRequest {
  const h = new Headers(headers);
  let payload: string | undefined;
  if (body !== undefined) {
    if (!h.has("content-type")) h.set("content-type", "application/json");
    payload = typeof body === "string" ? body : JSON.stringify(body);
  }
  return new NextRequest(`https://qriosera.test${pathname}`, { method, headers: h, body: payload });
}

function cookieFor(token: string): Record<string, string> {
  return { cookie: `qs_session=${token}` };
}

async function signup(name: string, email: string, ip: string, extra: Record<string, string> = {}) {
  const res = await signupPost(
    nextReq("/api/auth/signup", "POST", { name, email, password: "correct horse battery" }, { "x-forwarded-for": ip, ...extra }),
  );
  const body = (await res.clone().json()) as { user?: { id: string; email: string; name: string } };
  const token = res.cookies.get("qs_session")?.value ?? "";
  return { res, body, token };
}

async function login(email: string, password: string, ip: string, extra: Record<string, string> = {}) {
  const res = await loginPost(
    nextReq("/api/auth/login", "POST", { email, password }, { "x-forwarded-for": ip, ...extra }),
  );
  const body = (await res.clone().json()) as { user?: { id: string } };
  const token = res.cookies.get("qs_session")?.value ?? "";
  return { res, body, token };
}

before(async () => {
  db = await getDb();
});

after(async () => {
  try {
    db.close();
  } catch {
    // ignore
  }
  try {
    fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  } catch {
    // best-effort temp cleanup
  }
});

describe("signup and session cookies", () => {
  it("creates an account, sets an httpOnly SameSite=Lax cookie and marks it Secure only for HTTPS", async () => {
    const secure = await signup("Ada Lovelace", "ada-secure@example.com", "203.0.113.1");
    assert.equal(secure.res.status, 201);
    assert.equal(secure.body.user?.email, "ada-secure@example.com");
    assert.ok(secure.token.length > 20);
    const secureCookie = secure.res.cookies.get("qs_session");
    assert.equal(secureCookie?.httpOnly, true);
    assert.equal(secureCookie?.sameSite, "lax");
    assert.equal(secureCookie?.secure, true);

    const plain = await signup("Grace Hopper", "grace-plain@example.com", "203.0.113.2", {
      "x-forwarded-proto": "http",
    });
    assert.equal(plain.res.status, 201);
    assert.equal(plain.res.cookies.get("qs_session")?.secure, false);

    // Session hash is stored, never the raw token.
    const stored = await dbGet<{ token_hash: string }>(
      db,
      "SELECT token_hash FROM sessions WHERE token_hash = ?",
      [sha256Hex(secure.token)],
    );
    assert.ok(stored);
  });

  it("rejects duplicate emails, invalid bodies and non-JSON content types", async () => {
    const duplicate = await signup("Ada Again", "ADA-SECURE@example.com", "203.0.113.3");
    assert.equal(duplicate.res.status, 409);
    assert.equal(((await duplicate.res.json()) as { error: { code: string } }).error.code, "email_taken");

    const wrongType = await loginPost(
      new NextRequest("https://qriosera.test/api/auth/login", {
        method: "POST",
        headers: { "content-type": "text/plain" },
        body: JSON.stringify({ email: "ada-secure@example.com", password: "x" }),
      }),
    );
    assert.equal(wrongType.status, 415);
    assert.equal(((await wrongType.json()) as { error: { code: string } }).error.code, "unsupported_media_type");

    const empty = await loginPost(
      new NextRequest("https://qriosera.test/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "",
      }),
    );
    assert.equal(empty.status, 400);
    assert.equal(((await empty.json()) as { error: { code: string } }).error.code, "invalid_json");
  });

  it("caps signups per IP per hour", async () => {
    const ip = "203.0.113.60";
    for (let i = 0; i < 5; i++) {
      const { res } = await signup(`Quota ${i}`, `quota-${i}@example.com`, ip);
      assert.equal(res.status, 201, `signup ${i}`);
    }
    const blocked = await signup("Quota 5", "quota-5@example.com", ip);
    assert.equal(blocked.res.status, 429);
    const body = (await blocked.res.json()) as { error: { code: string } };
    assert.equal(body.error.code, "signup_rate_limited");
    assert.ok(Number(blocked.res.headers.get("retry-after")) >= 1);
    assert.equal(blocked.res.headers.get("x-ratelimit-limit-requests"), "5");
  });
});

describe("login throttling", () => {
  it("locks an email after ten failures, then succeeds again once the failure budget is cleared", async () => {
    const email = "lockout@example.com";
    const ip = "198.51.100.10";
    const created = await signup("Lockout", email, "198.51.100.9");
    assert.equal(created.res.status, 201);

    for (let i = 0; i < 10; i++) {
      const bad = await login(email, "wrong password", ip);
      assert.equal(bad.res.status, 401, `failure ${i}`);
      assert.equal(bad.res.headers.get("www-authenticate"), null);
    }
    const locked = await login(email, "correct horse battery", ip);
    assert.equal(locked.res.status, 429);
    const body = (await locked.res.json()) as { error: { code: string; type: string; message: string } };
    assert.equal(body.error.code, "too_many_attempts");
    assert.equal(body.error.type, "rate_limit_error");
    assert.match(body.error.message, /sign-in attempts/);
    assert.ok(Number(locked.res.headers.get("retry-after")) >= 1);
    assert.equal(locked.res.headers.get("x-ratelimit-remaining-requests"), "0");
    assert.equal(locked.res.headers.get("x-ratelimit-limit-requests"), "10");

    await clearLoginFailures(db, email);
    const ok = await login(email, "correct horse battery", ip);
    assert.equal(ok.res.status, 200);
    assert.ok(ok.token);
  });

  it("resets the account failure count after a successful sign-in", async () => {
    const email = "reset@example.com";
    const ip = "198.51.100.11";
    await signup("Reset", email, "198.51.100.12");
    for (let i = 0; i < 9; i++) {
      assert.equal((await login(email, "nope nope", ip)).res.status, 401);
    }
    assert.equal((await login(email, "correct horse battery", ip)).res.status, 200);
    // Without the reset the second wrong attempt below would already be blocked.
    assert.equal((await login(email, "nope nope", ip)).res.status, 401);
    assert.equal((await login(email, "nope nope", ip)).res.status, 401);
  });

  it("answers unknown emails like wrong passwords without leaking account existence", async () => {
    const res = await login("nobody-here@example.com", "some password", "198.51.100.13");
    assert.equal(res.res.status, 401);
    const body = (await res.res.json()) as { error: { code: string; message: string } };
    assert.equal(body.error.code, "invalid_credentials");
    assert.equal(body.error.message, "Incorrect email or password.");
  });
});

describe("session lifecycle", () => {
  it("reports the signed-in user, logs out cleanly and drops expired sessions on sight", async () => {
    const created = await signup("Sessions", "sessions@example.com", "198.51.100.20");
    const userId = created.body.user!.id;

    const me = await meGet(nextReq("/api/auth/me", "GET", undefined, cookieFor(created.token)));
    assert.equal(me.status, 200);
    const meBody = (await me.json()) as { authenticated: boolean; user: { id: string } };
    assert.equal(meBody.authenticated, true);
    assert.equal(meBody.user.id, userId);

    const logout = await logoutPost(nextReq("/api/auth/logout", "POST", undefined, cookieFor(created.token)));
    assert.equal(logout.status, 200);
    assert.equal(logout.cookies.get("qs_session")?.value, "");
    assert.equal(logout.cookies.get("qs_session")?.maxAge, 0);

    const afterLogout = await meGet(nextReq("/api/auth/me", "GET", undefined, cookieFor(created.token)));
    assert.equal(((await afterLogout.json()) as { authenticated: boolean }).authenticated, false);

    // Plant an expired session for the same user; it must be rejected and removed.
    const { createSession } = await import("../src/lib/auth");
    const minted = await createSession(db, userId);
    const now = Date.now();
    await dbRun(db, "UPDATE sessions SET created_at = ?, expires_at = ? WHERE token_hash = ?", [
      now - 2000,
      now - 1000,
      sha256Hex(minted.token),
    ]);
    const expired = await meGet(nextReq("/api/auth/me", "GET", undefined, cookieFor(minted.token)));
    assert.equal(((await expired.json()) as { authenticated: boolean }).authenticated, false);
    await new Promise((resolve) => setTimeout(resolve, 75));
    const row = await dbGet<{ token_hash: string }>(db, "SELECT token_hash FROM sessions WHERE token_hash = ?", [
      sha256Hex(minted.token),
    ]);
    assert.equal(row, null);
  });
});

describe("password change and brute-force budget", () => {
  it("throttles wrong current passwords, then rotates the password and signs out other sessions", async () => {
    const email = "password@example.com";
    const created = await signup("Passwords", email, "198.51.100.30");
    const userId = created.body.user!.id;
    const token1 = created.token;

    for (let i = 0; i < 5; i++) {
      const res = await accountPatch(
        nextReq(
          "/api/account",
          "PATCH",
          { action: "password", current_password: "wrong current", new_password: "new password 123" },
          cookieFor(token1),
        ),
      );
      assert.equal(res.status, 401, `attempt ${i}`);
      assert.equal(((await res.json()) as { error: { code: string } }).error.code, "invalid_current_password");
    }
    const blocked = await accountPatch(
      nextReq(
        "/api/account",
        "PATCH",
        { action: "password", current_password: "correct horse battery", new_password: "new password 123" },
        cookieFor(token1),
      ),
    );
    assert.equal(blocked.status, 429);
    assert.equal(((await blocked.json()) as { error: { code: string } }).error.code, "too_many_attempts");

    await clearPasswordFailures(db, userId);
    const second = await login(email, "correct horse battery", "198.51.100.31");
    assert.equal(second.res.status, 200);
    const token2 = second.token;
    assert.notEqual(token2, token1);

    const changed = await accountPatch(
      nextReq(
        "/api/account",
        "PATCH",
        { action: "password", current_password: "correct horse battery", new_password: "new password 123" },
        cookieFor(token1),
      ),
    );
    assert.equal(changed.status, 200);
    assert.equal(((await changed.json()) as { ok: boolean }).ok, true);

    const other = await meGet(nextReq("/api/auth/me", "GET", undefined, cookieFor(token2)));
    assert.equal(((await other.json()) as { authenticated: boolean }).authenticated, false);
    const current = await meGet(nextReq("/api/auth/me", "GET", undefined, cookieFor(token1)));
    assert.equal(((await current.json()) as { authenticated: boolean }).authenticated, true);

    assert.equal((await login(email, "correct horse battery", "198.51.100.32")).res.status, 401);
    assert.equal((await login(email, "new password 123", "198.51.100.32")).res.status, 200);
  });

  it("validates profile updates and rejects unknown actions", async () => {
    const created = await signup("Profile", "profile@example.com", "198.51.100.40");
    const token = created.token;
    const updated = await accountPatch(
      nextReq("/api/account", "PATCH", { action: "profile", name: "  New   Name  " }, cookieFor(token)),
    );
    assert.equal(updated.status, 200);
    const body = (await updated.json()) as { user: { name: string } };
    assert.equal(body.user.name, "New Name");

    const unknown = await accountPatch(nextReq("/api/account", "PATCH", { action: "nope" }, cookieFor(token)));
    assert.equal(unknown.status, 400);
    assert.equal(((await unknown.json()) as { error: { code: string } }).error.code, "invalid_action");
  });
});

describe("account deletion", () => {
  it("cascades keys, logs, sessions and showcase rows atomically after verifying the password", async () => {
    const email = "delete-me@example.com";
    const created = await signup("Delete Me", email, "198.51.100.50");
    const user = created.body.user!;
    const token = created.token;

    const key = await createApiKey(db, user.id, "Delete key");
    await logRequest(db, {
      id: "log_delete_me",
      userId: user.id,
      keyId: key.key.id,
      keyName: key.key.name,
      keyPrefix: key.key.prefix,
      source: "api",
      status: 200,
    });
    await createShowcaseItem(
      db,
      { id: user.id, email: user.email, name: user.name, created_at: Date.now() },
      { prompt: "Delete me,", continuation: " said the story." },
    );

    const wrong = await accountDelete(nextReq("/api/account", "DELETE", { password: "not my password" }, cookieFor(token)));
    assert.equal(wrong.status, 401);
    assert.equal(((await wrong.json()) as { error: { code: string } }).error.code, "invalid_current_password");

    const removed = await accountDelete(
      nextReq("/api/account", "DELETE", { password: "correct horse battery" }, cookieFor(token)),
    );
    assert.equal(removed.status, 200);
    assert.equal(removed.cookies.get("qs_session")?.value, "");

    const counts = await dbGet<{ users: number; sessions: number; keys: number; logs: number; showcase: number }>(
      db,
      `SELECT (SELECT COUNT(*) FROM users WHERE id = ?) AS users,
              (SELECT COUNT(*) FROM sessions WHERE user_id = ?) AS sessions,
              (SELECT COUNT(*) FROM api_keys WHERE user_id = ?) AS keys,
              (SELECT COUNT(*) FROM request_logs WHERE user_id = ?) AS logs,
              (SELECT COUNT(*) FROM showcase WHERE user_id = ?) AS showcase`,
      [user.id, user.id, user.id, user.id, user.id],
    );
    assert.deepEqual(
      { ...counts },
      { users: 0, sessions: 0, keys: 0, logs: 0, showcase: 0 },
    );
    // The reserved system account survives other users' deletions.
    const official = await dbGet<{ id: string }>(db, "SELECT id FROM users WHERE id = ?", [OFFICIAL_USER_ID]);
    assert.equal(official?.id, OFFICIAL_USER_ID);

    const oldSession = await meGet(nextReq("/api/auth/me", "GET", undefined, cookieFor(token)));
    assert.equal(((await oldSession.json()) as { authenticated: boolean }).authenticated, false);
  });

  it("refuses to delete the reserved official account", async () => {
    await assert.rejects(
      () =>
        deleteAccount(
          db,
          {
            tokenHash: "0".repeat(64),
            user: { id: OFFICIAL_USER_ID, email: "official@qriosera.invalid", name: "QrioSera", created_at: 1 },
          },
          "anything",
        ),
      (err: unknown) =>
        typeof err === "object" && err !== null && "code" in err && (err as { code?: string }).code === "protected_account",
    );
  });
});
