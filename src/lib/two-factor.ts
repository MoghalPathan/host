// Account two-factor authentication: TOTP enrollment (QR + manual secret), one-time recovery
// codes and login verification. Secrets are stored AES-256-GCM encrypted (see totp.ts).

import type { Client } from "@libsql/client";
import QRCode from "qrcode";
import { dbBatch, dbGet, dbRun } from "./db";
import type { AuthUser, TwoFactorStatus } from "./dto";
import { ApiError } from "./http";
import {
  RECOVERY_CODE_COUNT,
  buildOtpAuthUri,
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  normalizeTotpCode,
  verifyTotpCode,
} from "./totp";

interface TotpRow {
  totp_secret: string | null;
  totp_enabled_at: number | null;
  totp_last_step: number | null;
}

async function totpRow(db: Client, userId: string): Promise<TotpRow | null> {
  return dbGet<TotpRow>(
    db,
    "SELECT totp_secret, totp_enabled_at, totp_last_step FROM users WHERE id = ? LIMIT 1",
    [userId],
  );
}

export async function getTwoFactorStatus(db: Client, userId: string): Promise<TwoFactorStatus> {
  const row = await dbGet<{ totp_enabled_at: number | null; remaining: number }>(
    db,
    `SELECT u.totp_enabled_at AS totp_enabled_at,
            (SELECT COUNT(*) FROM user_recovery_codes c WHERE c.user_id = u.id AND c.used_at IS NULL) AS remaining
       FROM users u WHERE u.id = ? LIMIT 1`,
    [userId],
  );
  return {
    enabled: Boolean(row?.totp_enabled_at),
    recovery_codes_remaining: Number(row?.remaining ?? 0),
  };
}

export async function isTwoFactorEnabled(db: Client, userId: string): Promise<boolean> {
  const row = await totpRow(db, userId);
  return Boolean(row?.totp_enabled_at);
}

export interface TotpSetup {
  secret: string;
  otpauth_uri: string;
  qr_data_url: string;
}

/**
 * Starts (or restarts) TOTP enrollment for an account without 2FA yet. Stores the pending
 * secret encrypted; nothing changes for login until confirmTotpSetup succeeds.
 */
export async function beginTotpSetup(db: Client, user: AuthUser): Promise<TotpSetup> {
  const row = await totpRow(db, user.id);
  if (!row) throw new ApiError(404, "invalid_request_error", "account_not_found", "Account not found.");
  if (row.totp_enabled_at) {
    throw new ApiError(
      409,
      "invalid_request_error",
      "totp_already_enabled",
      "Two-factor authentication is already on. Turn it off before setting up a new authenticator.",
    );
  }
  const secret = generateTotpSecret();
  const uri = buildOtpAuthUri({ secret, account: user.email });
  const qrDataUrl = await QRCode.toDataURL(uri, { errorCorrectionLevel: "M", margin: 2, width: 256 });
  await dbRun(db, "UPDATE users SET totp_secret = ?, totp_enabled_at = NULL, totp_last_step = NULL WHERE id = ?", [
    encryptTotpSecret(secret),
    user.id,
  ]);
  return { secret, otpauth_uri: uri, qr_data_url: qrDataUrl };
}

/** Confirms pending enrollment with a live code, enables 2FA and returns fresh recovery codes once. */
export async function confirmTotpSetup(
  db: Client,
  userId: string,
  rawCode: unknown,
  now = Date.now(),
): Promise<{ recovery_codes: string[] }> {
  const row = await totpRow(db, userId);
  if (!row) throw new ApiError(404, "invalid_request_error", "account_not_found", "Account not found.");
  if (row.totp_enabled_at) {
    throw new ApiError(409, "invalid_request_error", "totp_already_enabled", "Two-factor authentication is already on.");
  }
  if (!row.totp_secret) {
    throw new ApiError(
      400,
      "invalid_request_error",
      "totp_not_started",
      "Start two-factor setup before confirming a code.",
      { param: "code" },
    );
  }
  const secret = decryptTotpSecret(row.totp_secret);
  if (!secret) {
    await dbRun(db, "UPDATE users SET totp_secret = NULL WHERE id = ?", [userId]);
    throw new ApiError(
      400,
      "invalid_request_error",
      "totp_setup_expired",
      "That setup expired. Start two-factor setup again.",
      { param: "code" },
    );
  }
  const verification = verifyTotpCode(secret, rawCode, { now });
  if (!verification.valid || verification.step === undefined) {
    throw new ApiError(
      400,
      "invalid_request_error",
      "invalid_verification_code",
      "That code didn’t match. Check your authenticator app and try the current code.",
      { param: "code" },
    );
  }
  // Replay protection starts at the first login: the confirmation code itself is not marked
  // consumed, so a user who enables 2FA and immediately signs in on another device can use
  // the code currently displayed by their authenticator app.
  const enabled = await dbRun(
    db,
    "UPDATE users SET totp_enabled_at = ?, totp_last_step = NULL WHERE id = ? AND totp_enabled_at IS NULL",
    [now, userId],
  );
  if (enabled.rowsAffected === 0) {
    throw new ApiError(409, "invalid_request_error", "totp_already_enabled", "Two-factor authentication is already on.");
  }
  return issueRecoveryCodes(db, userId, now);
}

async function issueRecoveryCodes(db: Client, userId: string, now: number): Promise<{ recovery_codes: string[] }> {
  const codes = generateRecoveryCodes(RECOVERY_CODE_COUNT);
  const statements = [
    { sql: "DELETE FROM user_recovery_codes WHERE user_id = ?", args: [userId] },
    ...codes.map((code) => ({
      sql: "INSERT INTO user_recovery_codes (user_id, code_hash, created_at) VALUES (?, ?, ?)",
      args: [userId, hashRecoveryCode(code) ?? "", now],
    })),
  ];
  await dbBatch(db, statements);
  return { recovery_codes: codes };
}

/** Turns 2FA off and discards the secret and every recovery code. Caller must re-verify the password. */
export async function disableTotp(db: Client, userId: string): Promise<void> {
  await dbBatch(db, [
    {
      sql: "UPDATE users SET totp_secret = NULL, totp_enabled_at = NULL, totp_last_step = NULL WHERE id = ?",
      args: [userId],
    },
    { sql: "DELETE FROM user_recovery_codes WHERE user_id = ?", args: [userId] },
  ]);
}

/** Replaces all recovery codes for an enabled account; existing codes stop working immediately. */
export async function regenerateRecoveryCodes(
  db: Client,
  userId: string,
  now = Date.now(),
): Promise<{ recovery_codes: string[] }> {
  const row = await totpRow(db, userId);
  if (!row?.totp_enabled_at) {
    throw new ApiError(
      400,
      "invalid_request_error",
      "totp_not_enabled",
      "Turn on two-factor authentication before generating recovery codes.",
    );
  }
  return issueRecoveryCodes(db, userId, now);
}

export interface SecondFactorResult {
  ok: boolean;
  method?: "totp" | "recovery";
  recovery_codes_remaining?: number;
}

/**
 * Verifies a login code: a 6-digit TOTP (outside the replay window, claimed atomically) or a
 * one-time recovery code (marked used atomically). Failure budgets live in rate-limit.ts.
 */
export async function verifySecondFactor(
  db: Client,
  userId: string,
  rawCode: unknown,
  now = Date.now(),
): Promise<SecondFactorResult> {
  const row = await totpRow(db, userId);
  if (!row?.totp_enabled_at || !row.totp_secret) return { ok: false };
  const code = typeof rawCode === "string" ? rawCode.trim() : "";
  if (!code) return { ok: false };

  if (normalizeTotpCode(code)) {
    const secret = decryptTotpSecret(row.totp_secret);
    if (!secret) return { ok: false };
    const lastStep = row.totp_last_step === null ? null : Number(row.totp_last_step);
    const verification = verifyTotpCode(secret, code, { now, minStepExclusive: lastStep });
    if (!verification.valid || verification.step === undefined) return { ok: false };
    // Claim the step atomically so the same code cannot be replayed by a concurrent request.
    const claimed = await dbRun(
      db,
      "UPDATE users SET totp_last_step = ? WHERE id = ? AND (totp_last_step IS NULL OR totp_last_step < ?)",
      [verification.step, userId, verification.step],
    );
    if (claimed.rowsAffected === 0) return { ok: false };
    return { ok: true, method: "totp" };
  }

  const hash = hashRecoveryCode(code);
  if (!hash) return { ok: false };
  const used = await dbRun(
    db,
    "UPDATE user_recovery_codes SET used_at = ? WHERE user_id = ? AND code_hash = ? AND used_at IS NULL",
    [now, userId, hash],
  );
  if (used.rowsAffected === 0) return { ok: false };
  const remaining = await dbGet<{ c: number }>(
    db,
    "SELECT COUNT(*) AS c FROM user_recovery_codes WHERE user_id = ? AND used_at IS NULL",
    [userId],
  );
  return { ok: true, method: "recovery", recovery_codes_remaining: Number(remaining?.c ?? 0) };
}
