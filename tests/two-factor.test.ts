// Two-factor authentication, active sessions and showcase moderation: RFC 6238 vectors,
// secret encryption, enrollment/login/recovery flows and the moderation hook contract.

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import type { Client } from "@libsql/client";
import { NextRequest } from "next/server";

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "qriosera-2fa-"));
process.env.QRIOSERA_DATA_DIR = dataDir;

import { DELETE as sessionDelete } from "../src/app/api/account/sessions/[id]/route";
import { GET as sessionsGet } from "../src/app/api/account/sessions/route";
import { POST as revokeOthersPost } from "../src/app/api/account/sessions/revoke-others/route";
import { POST as confirm2faPost } from "../src/app/api/account/2fa/confirm/route";
import { POST as disable2faPost } from "../src/app/api/account/2fa/disable/route";
import { POST as recoveryCodesPost } from "../src/app/api/account/2fa/recovery-codes/route";
import { POST as setup2faPost } from "../src/app/api/account/2fa/setup/route";
import { POST as loginPost } from "../src/app/api/auth/login/route";
import { POST as signupPost } from "../src/app/api/auth/signup/route";
import { POST as moderatePost } from "../src/app/api/showcase/[id]/moderate/route";
import { POST as reportPost } from "../src/app/api/showcase/[id]/report/route";
import { sanitizeUserAgent, sha256Hex, SESSION_COOKIE } from "../src/lib/auth";
import { dbAll, dbGet, dbRun, getDb, OFFICIAL_USER_ID } from "../src/lib/db";
import type { AuthUser, SessionView, ShowcaseItem, TwoFactorStatus } from "../src/lib/dto";
import { clearPasswordFailures, clearTotpFailures } from "../src/lib/rate-limit";
import { createShowcaseItem, listShowcase, SHOWCASE_OFFICIAL_AUTHOR } from "../src/lib/showcase";
import { getTwoFactorStatus } from "../src/lib/two-factor";
import {
  base32Decode,
  base32Encode,
  buildOtpAuthUri,
  decryptTotpSecret,
  encryptTotpSecret,
  formatRecoveryCode,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  hotp,
  normalizeRecoveryCode,
  normalizeTotpCode,
  totpCodeAt,
  totpStep,
  verifyTotpCode,
} from "../src/lib/totp";

const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // base32("12345678901234567890")

let db: Client;

function req(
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

function auth(token: string, extra: Record<string, string> = {}): Record<string, string> {
  return { cookie: `${SESSION_COOKIE}=${token}`, ...extra };
}

function routeCtx<T extends Record<string, string>>(params: T): { params: Promise<T> } {
  return { params: Promise.resolve(params) };
}

async function errorCode(res: Response): Promise<string> {
  return ((await res.json()) as { error: { code: string } }).error.code;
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

describe("TOTP primitives (RFC 6238 / RFC 4226)", () => {
  it("matches the RFC 6238 SHA-1 test vectors at 6 digits", () => {
    const vectors: Array<[number, string]> = [
      [59, "287082"],
      [1_111_111_109, "081804"],
      [1_111_111_111, "050471"],
      [1_234_567_890, "005924"],
      [2_000_000_000, "279037"],
      [20_000_000_000, "353130"],
    ];
    for (const [seconds, expected] of vectors) {
      const step = Math.floor(seconds / 30);
      assert.equal(totpCodeAt(RFC_SECRET, step), expected, `TOTP at ${seconds}s`);
      assert.equal(hotp(RFC_SECRET, step), expected, `HOTP at step ${step}`);
    }
    assert.equal(base32Encode(Buffer.from("12345678901234567890", "ascii")), RFC_SECRET);
    assert.equal(base32Decode(RFC_SECRET).toString("ascii"), "12345678901234567890");
  });

  it("accepts a ±1 step window, normalizes formatting and rejects replays", () => {
    const now = 1_111_111_109_000;
    const current = totpStep(now);
    const code = totpCodeAt(RFC_SECRET, current);
    assert.equal(verifyTotpCode(RFC_SECRET, code, { now }).valid, true);
    assert.equal(verifyTotpCode(RFC_SECRET, `${code.slice(0, 3)} ${code.slice(3)}`, { now }).valid, true);
    assert.equal(verifyTotpCode(RFC_SECRET, `${code.slice(0, 3)}-${code.slice(3)}`, { now }).valid, true);
    assert.equal(verifyTotpCode(RFC_SECRET, totpCodeAt(RFC_SECRET, current - 1), { now }).valid, true);
    assert.equal(verifyTotpCode(RFC_SECRET, totpCodeAt(RFC_SECRET, current + 1), { now }).valid, true);
    assert.equal(verifyTotpCode(RFC_SECRET, totpCodeAt(RFC_SECRET, current + 2), { now }).valid, false);
    assert.equal(verifyTotpCode(RFC_SECRET, totpCodeAt(RFC_SECRET, current - 2), { now }).valid, false);
    assert.equal(verifyTotpCode(RFC_SECRET, "abcdef", { now }).valid, false);
    assert.equal(verifyTotpCode(RFC_SECRET, "", { now }).valid, false);

    const matched = verifyTotpCode(RFC_SECRET, code, { now });
    assert.equal(matched.step, current);
    // Once a step is consumed, the same code (and older steps) cannot be replayed.
    assert.equal(verifyTotpCode(RFC_SECRET, code, { now, minStepExclusive: matched.step }).valid, false);
    assert.equal(
      verifyTotpCode(RFC_SECRET, totpCodeAt(RFC_SECRET, current - 1), { now, minStepExclusive: matched.step }).valid,
      false,
    );
    assert.equal(
      verifyTotpCode(RFC_SECRET, totpCodeAt(RFC_SECRET, current + 1), { now, minStepExclusive: matched.step }).valid,
      true,
    );
  });

  it("generates base32 secrets and authenticator URIs", () => {
    const secret = generateTotpSecret();
    assert.match(secret, /^[A-Z2-7]{32}$/);
    assert.equal(base32Decode(secret).length, 20);
    assert.notEqual(generateTotpSecret(), secret);

    const uri = buildOtpAuthUri({ secret, account: "ada@example.com" });
    assert.ok(uri.startsWith("otpauth://totp/QrioSera%20Platform:ada%40example.com?"));
    const parsed = new URL(uri);
    assert.equal(parsed.searchParams.get("secret"), secret);
    assert.equal(parsed.searchParams.get("issuer"), "QrioSera Platform");
    assert.equal(parsed.searchParams.get("algorithm"), "SHA1");
    assert.equal(parsed.searchParams.get("digits"), "6");
    assert.equal(parsed.searchParams.get("period"), "30");
    assert.equal(normalizeTotpCode(" 123 456 "), "123456");
    assert.equal(normalizeTotpCode("12345"), null);
  });

  it("encrypts secrets at rest with AES-256-GCM and fails closed on tampering or key rotation", () => {
    const secret = generateTotpSecret();
    const stored = encryptTotpSecret(secret);
    assert.ok(stored.startsWith("v1:"));
    assert.equal(stored.includes(secret), false);
    assert.equal(stored.split(":").length, 4);
    assert.equal(decryptTotpSecret(stored), secret);
    assert.notEqual(encryptTotpSecret(secret), stored);

    const parts = stored.split(":");
    const tamperedTag = Buffer.from(parts[2], "base64url");
    tamperedTag[0] ^= 0xff;
    const tampered = [parts[0], parts[1], tamperedTag.toString("base64url"), parts[3]].join(":");
    assert.equal(decryptTotpSecret(tampered), null);
    assert.equal(decryptTotpSecret("v1:not:valid:format"), null);
    assert.equal(decryptTotpSecret("garbage"), null);

    const previous = process.env.TOTP_ENCRYPTION_KEY;
    try {
      process.env.TOTP_ENCRYPTION_KEY = "rotation-key-one";
      const keyed = encryptTotpSecret(secret);
      assert.equal(decryptTotpSecret(keyed), secret);
      process.env.TOTP_ENCRYPTION_KEY = "rotation-key-two";
      assert.equal(decryptTotpSecret(keyed), null);
    } finally {
      if (previous === undefined) delete process.env.TOTP_ENCRYPTION_KEY;
      else process.env.TOTP_ENCRYPTION_KEY = previous;
    }
  });

  it("formats and hashes one-time recovery codes unambiguously", () => {
    const codes = generateRecoveryCodes();
    assert.equal(codes.length, 10);
    assert.equal(new Set(codes).size, 10);
    for (const code of codes) {
      assert.match(code, /^[ABCDEFGHJKMNPQRSTVWXYZ23456789]{4}-[ABCDEFGHJKMNPQRSTVWXYZ23456789]{4}-[ABCDEFGHJKMNPQRSTVWXYZ23456789]{4}$/);
      assert.equal(/[ILO01]/.test(code), false);
      assert.equal(normalizeRecoveryCode(code.toLowerCase()), code.replace(/-/g, ""));
      assert.equal(hashRecoveryCode(code), sha256Hex(code.replace(/-/g, "")));
      assert.equal(formatRecoveryCode(code.replace(/-/g, "")), code);
    }
    assert.equal(normalizeRecoveryCode("ABCD-EFGH-JKMN"), "ABCDEFGHJKMN");
    assert.equal(normalizeRecoveryCode("  abcd/efgh.jkmn "), "ABCDEFGHJKMN");
    assert.equal(normalizeRecoveryCode("ABCD-EFGH-JKM"), null);
    assert.equal(normalizeRecoveryCode("IIII-LLLL-OOOO"), null);
    assert.equal(hashRecoveryCode("not a code"), null);
  });
});

describe("two-factor, sessions and moderation routes", () => {
  const email = "twofactor@example.com";
  const password = "correct horse battery";
  let userId = "";
  let token = "";
  let secret = "";
  let firstCodes: string[] = [];

  it("signs up and records the sanitized user agent on the session", async () => {
    const res = await signupPost(
      req(
        "/api/auth/signup",
        "POST",
        { name: "Two Factor", email, password },
        {
          "x-forwarded-for": "198.51.100.10",
          "user-agent": "  QrioSeraTest/1.0   (Windows)   Extra  ",
        },
      ),
    );
    assert.equal(res.status, 201);
    token = res.cookies.get(SESSION_COOKIE)?.value ?? "";
    assert.ok(token.length > 20);
    const me = await dbGet<{ id: string }>(db, "SELECT id FROM users WHERE email = ?", [email]);
    assert.ok(me);
    userId = me.id;

    const sessions = await sessionsGet(req("/api/account/sessions", "GET", undefined, auth(token)));
    assert.equal(sessions.status, 200);
    const body = (await sessions.json()) as { sessions: SessionView[] };
    assert.equal(body.sessions.length, 1);
    assert.match(body.sessions[0].id, /^ses_[0-9a-f]{24}$/);
    assert.equal(body.sessions[0].current, true);
    assert.equal(body.sessions[0].user_agent, "QrioSeraTest/1.0 (Windows) Extra");
    assert.equal("token_hash" in body.sessions[0], false);

    // Control characters are collapsed and the label is capped at 200 characters.
    assert.equal(sanitizeUserAgent("Agent\r\nInjected\tHeader\u0000"), "Agent Injected Header");
    assert.equal(sanitizeUserAgent("   "), null);
    assert.equal(sanitizeUserAgent(undefined), null);
    assert.equal(Array.from(sanitizeUserAgent("x".repeat(500)) ?? "").length, 200);
  });

  it("requires a session and the current password to start setup", async () => {
    const anonymous = await setup2faPost(req("/api/account/2fa/setup", "POST", { password }));
    assert.equal(anonymous.status, 401);
    assert.equal(await errorCode(anonymous), "not_authenticated");

    const wrong = await setup2faPost(req("/api/account/2fa/setup", "POST", { password: "wrong password" }, auth(token)));
    assert.equal(wrong.status, 401);
    assert.equal(await errorCode(wrong), "invalid_current_password");
    await clearPasswordFailures(db, userId);

    const res = await setup2faPost(req("/api/account/2fa/setup", "POST", { password }, auth(token)));
    assert.equal(res.status, 200);
    const body = (await res.json()) as { secret: string; otpauth_uri: string; qr_data_url: string };
    assert.match(body.secret, /^[A-Z2-7]{32}$/);
    assert.ok(body.otpauth_uri.startsWith("otpauth://totp/"));
    assert.ok(body.otpauth_uri.includes(encodeURIComponent(email)));
    assert.ok(body.qr_data_url.startsWith("data:image/png;base64,"));
    assert.ok(body.qr_data_url.length > 200);
    secret = body.secret;

    // Pending enrollment: secret is stored encrypted and 2FA is not active yet.
    const row = await dbGet<{ totp_secret: string; totp_enabled_at: number | null }>(
      db,
      "SELECT totp_secret, totp_enabled_at FROM users WHERE id = ?",
      [userId],
    );
    assert.ok(row);
    assert.ok(row.totp_secret.startsWith("v1:"));
    assert.equal(row.totp_secret.includes(secret), false);
    assert.equal(row.totp_enabled_at, null);

    // Login still only needs the password while setup is pending.
    const login = await loginPost(
      req("/api/auth/login", "POST", { email, password }, { "x-forwarded-for": "198.51.100.11" }),
    );
    assert.equal(login.status, 200);
    assert.ok(login.cookies.get(SESSION_COOKIE)?.value);
  });

  it("confirms enrollment with a live code and returns ten hashed, single-use recovery codes", async () => {
    const currentStep = totpStep();
    const validCodes = new Set([-1, 0, 1].map((offset) => totpCodeAt(secret, currentStep + offset)));
    let wrongCode = "000000";
    while (validCodes.has(wrongCode)) wrongCode = String(Number(wrongCode) + 1).padStart(6, "0");
    const wrong = await confirm2faPost(req("/api/account/2fa/confirm", "POST", { code: wrongCode }, auth(token)));
    assert.equal(wrong.status, 400);
    assert.equal(await errorCode(wrong), "invalid_verification_code");

    const res = await confirm2faPost(
      req("/api/account/2fa/confirm", "POST", { code: totpCodeAt(secret, totpStep()) }, auth(token)),
    );
    assert.equal(res.status, 200);
    const body = (await res.json()) as { enabled: boolean; recovery_codes: string[] };
    assert.equal(body.enabled, true);
    firstCodes = body.recovery_codes;
    assert.equal(firstCodes.length, 10);

    const status: TwoFactorStatus = await getTwoFactorStatus(db, userId);
    assert.deepEqual(status, { enabled: true, recovery_codes_remaining: 10 });

    const stored = await dbAll<{ code_hash: string; used_at: number | null }>(
      db,
      "SELECT code_hash, used_at FROM user_recovery_codes WHERE user_id = ?",
      [userId],
    );
    assert.equal(stored.length, 10);
    for (const code of firstCodes) {
      const hash = hashRecoveryCode(code);
      assert.ok(hash);
      assert.ok(stored.some((s) => s.code_hash === hash));
      // Raw codes and unsalted SHA-256 of the formatted text are never stored.
      assert.equal(stored.some((s) => s.code_hash === sha256Hex(code)), false);
    }

    const again = await setup2faPost(req("/api/account/2fa/setup", "POST", { password }, auth(token)));
    assert.equal(again.status, 409);
    assert.equal(await errorCode(again), "totp_already_enabled");
  });

  /**
   * A code inside the ±1 window whose time step has not been consumed by an earlier login.
   * Prefers the oldest available step so consecutive tests can sign in without waiting for a
   * 30-second boundary; waits only when both the current and previous steps are already used.
   */
  async function unconsumedLiveCode(): Promise<string> {
    for (let attempt = 0; attempt < 70; attempt++) {
      const row = await dbGet<{ totp_last_step: number | null }>(
        db,
        "SELECT totp_last_step FROM users WHERE id = ?",
        [userId],
      );
      const last = row?.totp_last_step === null || row?.totp_last_step === undefined ? -1 : Number(row.totp_last_step);
      const current = totpStep();
      const step = Math.max(current - 1, last + 1);
      if (step <= current) return totpCodeAt(secret, step);
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error("Timed out waiting for an unused TOTP step");
  }

  it("challenges password logins with 2FA and sets no cookie until a valid code arrives", async () => {
    const challenge = await loginPost(
      req("/api/auth/login", "POST", { email, password }, { "x-forwarded-for": "198.51.100.12" }),
    );
    assert.equal(challenge.status, 200);
    assert.deepEqual(await challenge.json(), { two_factor_required: true });
    assert.equal(challenge.cookies.get(SESSION_COOKIE), undefined);

    // A valid window code signs in even though a code was used to confirm enrollment.
    const okCode = await unconsumedLiveCode();
    const ok = await loginPost(
      req(
        "/api/auth/login",
        "POST",
        { email, password, code: okCode },
        { "x-forwarded-for": "198.51.100.12", "user-agent": "SecondDevice/2.0" },
      ),
    );
    assert.equal(ok.status, 200);
    const okBody = (await ok.json()) as { user?: AuthUser; two_factor_required?: boolean };
    assert.equal(okBody.user?.id, userId);
    assert.equal(okBody.two_factor_required, undefined);
    const newToken = ok.cookies.get(SESSION_COOKIE)?.value ?? "";
    assert.ok(newToken.length > 20);
    assert.notEqual(newToken, token);

    // Replaying the same code is rejected (replay guard) and logged against the TOTP budget.
    const replay = await loginPost(
      req("/api/auth/login", "POST", { email, password, code: okCode }, { "x-forwarded-for": "198.51.100.12" }),
    );
    assert.equal(replay.status, 401);
    assert.equal(await errorCode(replay), "invalid_verification_code");
    assert.equal(replay.cookies.get(SESSION_COOKIE), undefined);
    await clearTotpFailures(db, userId);
  });

  it("locks the second factor after five wrong codes and clears the budget after success", async () => {
    const valid = await unconsumedLiveCode();
    const step = totpStep();
    const validCodes = new Set([-1, 0, 1].map((offset) => totpCodeAt(secret, step + offset)));
    validCodes.add(valid);
    let wrong = "000000";
    while (validCodes.has(wrong)) wrong = String(Number(wrong) + 1).padStart(6, "0");
    for (let attempt = 1; attempt <= 5; attempt++) {
      const res = await loginPost(
        req("/api/auth/login", "POST", { email, password, code: wrong }, { "x-forwarded-for": "198.51.100.13" }),
      );
      assert.equal(res.status, 401, `attempt ${attempt}`);
      assert.equal(await errorCode(res), "invalid_verification_code");
      assert.equal(res.cookies.get(SESSION_COOKIE), undefined);
    }
    const blocked = await loginPost(
      req("/api/auth/login", "POST", { email, password, code: valid }, { "x-forwarded-for": "198.51.100.13" }),
    );
    assert.equal(blocked.status, 429);
    assert.equal(await errorCode(blocked), "too_many_attempts");
    assert.equal(blocked.cookies.get(SESSION_COOKIE), undefined);

    await clearTotpFailures(db, userId);
    const ok = await loginPost(
      req("/api/auth/login", "POST", { email, password, code: valid }, { "x-forwarded-for": "198.51.100.13" }),
    );
    assert.equal(ok.status, 200);
    assert.ok(ok.cookies.get(SESSION_COOKIE)?.value);
  });

  it("accepts each recovery code once, case-insensitively, and reports remaining codes", async () => {
    const first = firstCodes[0];
    const messy = ` ${first.toLowerCase().replace(/-/g, " ")} `;
    const used = await loginPost(
      req("/api/auth/login", "POST", { email, password, code: messy }, { "x-forwarded-for": "198.51.100.14" }),
    );
    assert.equal(used.status, 200);
    assert.ok(used.cookies.get(SESSION_COOKIE)?.value);
    assert.deepEqual(await getTwoFactorStatus(db, userId), { enabled: true, recovery_codes_remaining: 9 });

    const reused = await loginPost(
      req("/api/auth/login", "POST", { email, password, code: first }, { "x-forwarded-for": "198.51.100.14" }),
    );
    assert.equal(reused.status, 401);
    assert.equal(await errorCode(reused), "invalid_verification_code");
    await clearTotpFailures(db, userId);

    // A second fresh recovery code still works (with dashes stripped).
    const second = await loginPost(
      req(
        "/api/auth/login",
        "POST",
        { email, password, code: firstCodes[1].replace(/-/g, "") },
        { "x-forwarded-for": "198.51.100.14" },
      ),
    );
    assert.equal(second.status, 200);
    assert.deepEqual(await getTwoFactorStatus(db, userId), { enabled: true, recovery_codes_remaining: 8 });
  });

  it("regenerates recovery codes only with the password and invalidates old ones", async () => {
    const wrong = await recoveryCodesPost(
      req("/api/account/2fa/recovery-codes", "POST", { password: "nope" }, auth(token)),
    );
    assert.equal(wrong.status, 401);
    assert.equal(await errorCode(wrong), "invalid_current_password");
    await clearPasswordFailures(db, userId);

    const res = await recoveryCodesPost(
      req("/api/account/2fa/recovery-codes", "POST", { password }, auth(token)),
    );
    assert.equal(res.status, 200);
    const body = (await res.json()) as { recovery_codes: string[] };
    assert.equal(body.recovery_codes.length, 10);
    assert.equal(body.recovery_codes.some((code) => firstCodes.includes(code)), false);
    assert.deepEqual(await getTwoFactorStatus(db, userId), { enabled: true, recovery_codes_remaining: 10 });

    const old = await loginPost(
      req("/api/auth/login", "POST", { email, password, code: firstCodes[2] }, { "x-forwarded-for": "198.51.100.15" }),
    );
    assert.equal(old.status, 401);
    await clearTotpFailures(db, userId);

    const fresh = await loginPost(
      req("/api/auth/login", "POST", { email, password, code: body.recovery_codes[0] }, { "x-forwarded-for": "198.51.100.15" }),
    );
    assert.equal(fresh.status, 200);
    assert.deepEqual(await getTwoFactorStatus(db, userId), { enabled: true, recovery_codes_remaining: 9 });
    firstCodes = body.recovery_codes;
  });

  it("lists active sessions, revokes one, revokes others and clears the cookie when revoking itself", async () => {
    // Several sessions exist by now: the signup session, the 2FA login session and recovery-code logins.
    let res = await sessionsGet(req("/api/account/sessions", "GET", undefined, auth(token)));
    assert.equal(res.status, 200);
    let list = ((await res.json()) as { sessions: SessionView[] }).sessions;
    assert.ok(list.length >= 3);
    assert.equal(list.filter((s) => s.current).length, 1);
    const currentSession = list.find((s) => s.current)!;
    const otherSession = list.find((s) => !s.current);
    assert.ok(otherSession);
    assert.equal(otherSession.current, false);
    assert.match(otherSession.id, /^ses_[0-9a-f]{24}$/);

    // Revoking another session removes it without affecting the caller.
    const delOther = await sessionDelete(
      req(`/api/account/sessions/${otherSession.id}`, "DELETE", undefined, auth(token)),
      routeCtx({ id: otherSession.id }),
    );
    assert.equal(delOther.status, 200);
    assert.deepEqual(await delOther.json(), { ok: true, current: false });
    assert.equal(delOther.cookies.get(SESSION_COOKIE), undefined);

    const remaining = await sessionsGet(req("/api/account/sessions", "GET", undefined, auth(token)));
    const remainingList = ((await remaining.json()) as { sessions: SessionView[] }).sessions;
    assert.equal(remainingList.some((s) => s.id === otherSession.id), false);
    assert.equal(remainingList.length, list.length - 1);

    // Unknown ids and other users' ids are 404s.
    const missing = await sessionDelete(
      req("/api/account/sessions/ses_missing", "DELETE", undefined, auth(token)),
      routeCtx({ id: "ses_missing" }),
    );
    assert.equal(missing.status, 404);
    assert.equal(await errorCode(missing), "session_not_found");

    // Revoke others keeps only the caller's session.
    const revokeOthers = await revokeOthersPost(req("/api/account/sessions/revoke-others", "POST", undefined, auth(token)));
    assert.equal(revokeOthers.status, 200);
    const revokeBody = (await revokeOthers.json()) as { ok: boolean; revoked: number };
    assert.equal(revokeBody.ok, true);
    assert.ok(revokeBody.revoked >= 1);

    res = await sessionsGet(req("/api/account/sessions", "GET", undefined, auth(token)));
    list = ((await res.json()) as { sessions: SessionView[] }).sessions;
    assert.equal(list.length, 1);
    assert.equal(list[0].id, currentSession.id);
    assert.equal(list[0].current, true);

    // Revoking the current session signs the caller out and clears the cookie.
    const delSelf = await sessionDelete(
      req(`/api/account/sessions/${currentSession.id}`, "DELETE", undefined, auth(token)),
      routeCtx({ id: currentSession.id }),
    );
    assert.equal(delSelf.status, 200);
    assert.deepEqual(await delSelf.json(), { ok: true, current: true });
    const cleared = delSelf.cookies.get(SESSION_COOKIE);
    assert.equal(cleared?.value, "");
    assert.equal(cleared?.maxAge, 0);

    const afterSelf = await sessionsGet(req("/api/account/sessions", "GET", undefined, auth(token)));
    assert.equal(afterSelf.status, 401);

    // Restore a session for the remaining tests via a recovery code.
    const restore = await loginPost(
      req("/api/auth/login", "POST", { email, password, code: firstCodes[1] }, { "x-forwarded-for": "198.51.100.17" }),
    );
    assert.equal(restore.status, 200);
    token = restore.cookies.get(SESSION_COOKIE)?.value ?? "";
    assert.ok(token.length > 20);
  });

  it("turns 2FA off only with the password and then allows password-only logins", async () => {
    const wrong = await disable2faPost(req("/api/account/2fa/disable", "POST", { password: "nope" }, auth(token)));
    assert.equal(wrong.status, 401);
    assert.equal(await errorCode(wrong), "invalid_current_password");
    await clearPasswordFailures(db, userId);

    const res = await disable2faPost(req("/api/account/2fa/disable", "POST", { password }, auth(token)));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true, enabled: false });

    const row = await dbGet<{ totp_secret: string | null; totp_enabled_at: number | null; totp_last_step: number | null }>(
      db,
      "SELECT totp_secret, totp_enabled_at, totp_last_step FROM users WHERE id = ?",
      [userId],
    );
    assert.deepEqual({ ...row }, { totp_secret: null, totp_enabled_at: null, totp_last_step: null });
    assert.equal(
      Number((await dbGet<{ c: number }>(db, "SELECT COUNT(*) AS c FROM user_recovery_codes WHERE user_id = ?", [userId]))?.c),
      0,
    );
    assert.deepEqual(await getTwoFactorStatus(db, userId), { enabled: false, recovery_codes_remaining: 0 });

    const regen = await recoveryCodesPost(req("/api/account/2fa/recovery-codes", "POST", { password }, auth(token)));
    assert.equal(regen.status, 400);
    assert.equal(await errorCode(regen), "totp_not_enabled");

    const login = await loginPost(
      req("/api/auth/login", "POST", { email, password }, { "x-forwarded-for": "198.51.100.18" }),
    );
    assert.equal(login.status, 200);
    assert.ok(login.cookies.get(SESSION_COOKIE)?.value);
  });
});

describe("showcase moderation hooks", () => {
  const ownerId = "usr_mod_owner";
  const ownerEmail = "mod-owner@example.com";
  const owner: AuthUser = { id: ownerId, email: ownerEmail, name: "Mod Owner", created_at: 1 };
  let storyId = "";
  let officialId = "";
  const token = "test-moderation-token-0123456789";

  before(async () => {
    await dbRun(db, "INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)", [
      ownerId,
      ownerEmail,
      "Mod Owner",
      "hash",
      1,
    ]);
    const story = await createShowcaseItem(db, owner, {
      title: "Community story to moderate",
      prompt: "Once upon a time,",
      continuation: " a story needed a moderator.",
    });
    storyId = story.id;

    officialId = "pub_official_moderation_test";
    await dbRun(
      db,
      `INSERT INTO showcase (id, user_id, author_name, title, prompt, continuation,
                             max_new_tokens, temperature, top_k, prompt_tokens, completion_tokens, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [officialId, OFFICIAL_USER_ID, SHOWCASE_OFFICIAL_AUTHOR, "Official story", "Once upon a time,", " an official tale.", 100, 0.8, 40, 4, 6, 5_000],
    );
  });

  it("reports community stories idempotently and rejects official or unknown targets", async () => {
    const first = await reportPost(
      req(`/api/showcase/${storyId}/report`, "POST", { reason: "  Spam   or abuse  " }, { "x-forwarded-for": "198.51.100.30" }),
      routeCtx({ id: storyId }),
    );
    assert.equal(first.status, 201);
    assert.deepEqual(await first.json(), { reported: true, already_reported: false, open_reports: 1 });

    // Same reporter (same IP when anonymous) again: de-duplicated, no second row.
    const again = await reportPost(
      req(`/api/showcase/${storyId}/report`, "POST", { reason: "Still spam" }, { "x-forwarded-for": "198.51.100.30" }),
      routeCtx({ id: storyId }),
    );
    assert.equal(again.status, 201);
    assert.deepEqual(await again.json(), { reported: true, already_reported: true, open_reports: 1 });

    const rows = await dbAll<{ reporter_hash: string; reason: string; resolved_at: number | null }>(
      db,
      "SELECT reporter_hash, reason, resolved_at FROM showcase_reports WHERE showcase_id = ?",
      [storyId],
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].reason, "Spam or abuse");
    assert.equal(rows[0].reporter_hash.startsWith("user:"), false);
    assert.equal(rows[0].reporter_hash.length, 64);
    assert.equal(rows[0].resolved_at, null);

    const official = await reportPost(
      req(`/api/showcase/${officialId}/report`, "POST", { reason: "Nope" }, { "x-forwarded-for": "198.51.100.31" }),
      routeCtx({ id: officialId }),
    );
    assert.equal(official.status, 400);
    assert.equal(await errorCode(official), "cannot_report_official");

    const missing = await reportPost(
      req("/api/showcase/pub_missing/report", "POST", { reason: "Nope" }, { "x-forwarded-for": "198.51.100.32" }),
      routeCtx({ id: "pub_missing" }),
    );
    assert.equal(missing.status, 404);
    assert.equal(await errorCode(missing), "showcase_not_found");

    const blank = await reportPost(
      req(`/api/showcase/${storyId}/report`, "POST", { reason: "   " }, { "x-forwarded-for": "198.51.100.33" }),
      routeCtx({ id: storyId }),
    );
    assert.equal(blank.status, 400);
    assert.equal(await errorCode(blank), "invalid_report_reason");

    const longReason = await reportPost(
      req(`/api/showcase/${storyId}/report`, "POST", { reason: "x".repeat(301) }, { "x-forwarded-for": "198.51.100.34" }),
      routeCtx({ id: storyId }),
    );
    assert.equal(longReason.status, 400);
    assert.equal(await errorCode(longReason), "invalid_report_reason");
  });

  it("hides and unhides stories only with the moderation token, keeping official stories public", async () => {
    const previous = process.env.MODERATION_TOKEN;
    try {
      delete process.env.MODERATION_TOKEN;
      const unconfigured = await moderatePost(
        req(`/api/showcase/${storyId}/moderate`, "POST", { action: "hide" }, { "x-moderation-token": token }),
        routeCtx({ id: storyId }),
      );
      assert.equal(unconfigured.status, 503);
      assert.equal(await errorCode(unconfigured), "moderation_unconfigured");

      process.env.MODERATION_TOKEN = token;
      const noHeader = await moderatePost(
        req(`/api/showcase/${storyId}/moderate`, "POST", { action: "hide" }),
        routeCtx({ id: storyId }),
      );
      assert.equal(noHeader.status, 401);
      assert.equal(await errorCode(noHeader), "invalid_moderation_token");

      const wrong = await moderatePost(
        req(`/api/showcase/${storyId}/moderate`, "POST", { action: "hide" }, { "x-moderation-token": "wrong-token" }),
        routeCtx({ id: storyId }),
      );
      assert.equal(wrong.status, 401);
      assert.equal(await errorCode(wrong), "invalid_moderation_token");

      const badAction = await moderatePost(
        req(`/api/showcase/${storyId}/moderate`, "POST", { action: "delete" }, { "x-moderation-token": token }),
        routeCtx({ id: storyId }),
      );
      assert.equal(badAction.status, 400);
      assert.equal(await errorCode(badAction), "invalid_action");

      const hideOfficial = await moderatePost(
        req(`/api/showcase/${officialId}/moderate`, "POST", { action: "hide" }, { "x-moderation-token": token }),
        routeCtx({ id: officialId }),
      );
      assert.equal(hideOfficial.status, 400);
      assert.equal(await errorCode(hideOfficial), "protected_account");

      // Hide resolves the open report and removes the story from public listings.
      const hide = await moderatePost(
        req(
          `/api/showcase/${storyId}/moderate`,
          "POST",
          { action: "hide", reason: "  Spam wave  " },
          { "x-moderation-token": token },
        ),
        routeCtx({ id: storyId }),
      );
      assert.equal(hide.status, 200);
      const hiddenBody = (await hide.json()) as {
        id: string;
        hidden: boolean;
        hidden_reason: string;
        open_reports: number;
        resolved_reports: number;
      };
      assert.equal(hiddenBody.id, storyId);
      assert.equal(hiddenBody.hidden, true);
      assert.equal(hiddenBody.hidden_reason, "Spam wave");
      assert.equal(hiddenBody.open_reports, 0);
      assert.equal(hiddenBody.resolved_reports, 1);

      const publicList = await listShowcase(db, null, 100);
      assert.equal(publicList.some((item: ShowcaseItem) => item.id === storyId), false);
      assert.equal(publicList.some((item: ShowcaseItem) => item.id === officialId), true);

      // The owner still sees their hidden story, flagged.
      const ownerList = await listShowcase(db, ownerId, 100);
      const ownHidden = ownerList.find((item) => item.id === storyId);
      assert.ok(ownHidden);
      assert.equal(ownHidden.hidden, true);
      assert.equal(ownHidden.mine, true);
      assert.equal(ownHidden.official, false);
      // Public listing marks visible items as not hidden.
      assert.equal(publicList.find((item) => item.id === officialId)?.hidden, false);

      // Reporting a hidden story is rejected.
      const reportHidden = await reportPost(
        req(`/api/showcase/${storyId}/report`, "POST", { reason: "Already hidden" }, { "x-forwarded-for": "198.51.100.35" }),
        routeCtx({ id: storyId }),
      );
      assert.equal(reportHidden.status, 400);
      assert.equal(await errorCode(reportHidden), "showcase_hidden");

      // Unhide brings it back to the public gallery.
      const unhide = await moderatePost(
        req(`/api/showcase/${storyId}/moderate`, "POST", { action: "unhide" }, { "x-moderation-token": token }),
        routeCtx({ id: storyId }),
      );
      assert.equal(unhide.status, 200);
      const unhiddenBody = (await unhide.json()) as { hidden: boolean; hidden_reason: string | null };
      assert.equal(unhiddenBody.hidden, false);
      assert.equal(unhiddenBody.hidden_reason, null);
      assert.equal((await listShowcase(db, null, 100)).some((item) => item.id === storyId), true);

      // A new report after hiding was resolved opens a fresh report; dismiss resolves it and
      // leaves the story public; the same reporter can report again after a dismissal.
      const secondReport = await reportPost(
        req(`/api/showcase/${storyId}/report`, "POST", { reason: "Still spam" }, { "x-forwarded-for": "198.51.100.30" }),
        routeCtx({ id: storyId }),
      );
      assert.equal(secondReport.status, 201);
      assert.deepEqual(await secondReport.json(), { reported: true, already_reported: false, open_reports: 1 });

      const dismiss = await moderatePost(
        req(`/api/showcase/${storyId}/moderate`, "POST", { action: "dismiss_reports" }, { "x-moderation-token": token }),
        routeCtx({ id: storyId }),
      );
      assert.equal(dismiss.status, 200);
      const dismissedBody = (await dismiss.json()) as {
        hidden: boolean;
        open_reports: number;
        resolved_reports: number;
      };
      assert.equal(dismissedBody.hidden, false);
      assert.equal(dismissedBody.open_reports, 0);
      assert.equal(dismissedBody.resolved_reports, 1);
      assert.equal((await listShowcase(db, null, 100)).some((item) => item.id === storyId), true);

      const thirdReport = await reportPost(
        req(`/api/showcase/${storyId}/report`, "POST", { reason: "Third time" }, { "x-forwarded-for": "198.51.100.30" }),
        routeCtx({ id: storyId }),
      );
      assert.equal(thirdReport.status, 201);
      assert.deepEqual(await thirdReport.json(), { reported: true, already_reported: false, open_reports: 1 });
    } finally {
      if (previous === undefined) delete process.env.MODERATION_TOKEN;
      else process.env.MODERATION_TOKEN = previous;
    }
  });
});
