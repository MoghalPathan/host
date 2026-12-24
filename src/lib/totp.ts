// RFC 6238 TOTP (SHA-1, 6 digits, 30-second steps), one-time recovery codes and
// AES-256-GCM encryption for TOTP secrets at rest. No external service or dependency.

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";

export const TOTP_DIGITS = 6;
export const TOTP_PERIOD_SECONDS = 30;
export const TOTP_WINDOW_STEPS = 1;
export const TOTP_ISSUER = "QrioSera Platform";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
// Recovery-code alphabet: uppercase Crockford-style without I, L, O, 0 or 1 so codes are
// unambiguous when read aloud or copied by hand (30 symbols, ~4.9 bits each).
const RECOVERY_ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789";
export const RECOVERY_CODE_COUNT = 10;
export const RECOVERY_CODE_GROUPS = 3;
export const RECOVERY_CODE_GROUP_LEN = 4;
const RECOVERY_CODE_LENGTH = RECOVERY_CODE_GROUPS * RECOVERY_CODE_GROUP_LEN;
const SECRET_PREFIX = "v1";

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[=\s-]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index < 0) throw new Error("Invalid base32 character");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
    value &= (1 << bits) - 1;
  }
  return Buffer.from(bytes);
}

/** 160-bit random secret encoded as unpadded base32 (32 characters). */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

/** RFC 4226 HOTP on a base32 secret (or raw key bytes for tests). */
export function hotp(secret: string | Buffer, counter: number, digits = TOTP_DIGITS): string {
  const key = typeof secret === "string" ? base32Decode(secret) : secret;
  if (!Number.isSafeInteger(counter) || counter < 0) throw new Error("counter must be a non-negative integer");
  const message = Buffer.alloc(8);
  message.writeUInt32BE(Math.floor(counter / 0x1_0000_0000) >>> 0, 0);
  message.writeUInt32BE(counter >>> 0, 4);
  const digest = createHmac("sha1", key).update(message).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    (digest[offset + 1] << 16) |
    (digest[offset + 2] << 8) |
    digest[offset + 3];
  return String(binary % 10 ** digits).padStart(digits, "0");
}

export function totpStep(nowMs = Date.now()): number {
  return Math.floor(nowMs / 1000 / TOTP_PERIOD_SECONDS);
}

export function totpCodeAt(secret: string, step: number): string {
  return hotp(secret, step, TOTP_DIGITS);
}

/** Normalizes a pasted authenticator code (`123 456`, `123-456` → `123456`). */
export function normalizeTotpCode(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const clean = input.trim().replace(/[\s-]/g, "");
  return /^\d{6}$/.test(clean) ? clean : null;
}

function safeEqualText(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

export interface TotpVerification {
  valid: boolean;
  /** The time step that matched, used to reject replays. */
  step?: number;
}

/**
 * Checks a 6-digit code against the secret within ±`window` steps (default 1).
 * `minStepExclusive` rejects codes at or before the last accepted step.
 */
export function verifyTotpCode(
  secret: string,
  rawCode: unknown,
  opts: { now?: number; window?: number; minStepExclusive?: number | null } = {},
): TotpVerification {
  const code = normalizeTotpCode(rawCode);
  if (!code) return { valid: false };
  const now = opts.now ?? Date.now();
  const window = opts.window ?? TOTP_WINDOW_STEPS;
  const current = totpStep(now);
  const minStep = opts.minStepExclusive ?? null;
  let matched: number | null = null;
  for (let offset = -window; offset <= window; offset++) {
    const step = current + offset;
    if (step < 0) continue;
    if (minStep !== null && step <= minStep) continue;
    const expected = totpCodeAt(secret, step);
    if (safeEqualText(expected, code)) {
      matched = matched === null ? step : Math.max(matched, step);
    }
  }
  return matched === null ? { valid: false } : { valid: true, step: matched };
}

export function buildOtpAuthUri(params: { secret: string; account: string; issuer?: string }): string {
  const issuer = params.issuer ?? TOTP_ISSUER;
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(params.account)}`;
  const query = new URLSearchParams({
    secret: params.secret,
    issuer,
    algorithm: "SHA1",
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_SECONDS),
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}

/* ───────────────────────────── recovery codes ───────────────────────────── */

export function formatRecoveryCode(raw: string): string {
  const groups: string[] = [];
  for (let index = 0; index < RECOVERY_CODE_LENGTH; index += RECOVERY_CODE_GROUP_LEN) {
    groups.push(raw.slice(index, index + RECOVERY_CODE_GROUP_LEN));
  }
  return groups.join("-");
}

export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT): string[] {
  const codes = new Set<string>();
  while (codes.size < count) {
    let raw = "";
    for (let index = 0; index < RECOVERY_CODE_LENGTH; index++) {
      raw += RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)];
    }
    codes.add(formatRecoveryCode(raw));
  }
  return [...codes];
}

/** Accepts codes with any case and separators; returns the canonical 12-letter form or null. */
export function normalizeRecoveryCode(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const clean = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean.length !== RECOVERY_CODE_LENGTH) return null;
  for (const char of clean) {
    if (!RECOVERY_ALPHABET.includes(char)) return null;
  }
  return clean;
}

/** SHA-256 of the normalized code; recovery codes carry ~59 bits of entropy so no slow KDF is needed. */
export function hashRecoveryCode(input: unknown): string | null {
  const normalized = normalizeRecoveryCode(input);
  return normalized ? sha256Hex(normalized) : null;
}

/* ───────────────────────────── secret encryption at rest ───────────────────────────── */

// The key comes from TOTP_ENCRYPTION_KEY when set, falling back to the existing deployment
// salt so a single-host deployment works without extra configuration. Rotating the key makes
// stored TOTP secrets unreadable; enrolled users can still sign in with a recovery code and
// then disable or re-enroll from Settings.
function secretEncryptionKey(): Buffer {
  const material =
    process.env.TOTP_ENCRYPTION_KEY || process.env.DEMO_RATE_SALT || process.env.SESSION_SECRET || "qriosera-totp-development-key";
  return createHash("sha256").update(`qriosera-totp-secret-v1:${material}`).digest();
}

export function encryptTotpSecret(secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretEncryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${SECRET_PREFIX}:${iv.toString("base64url")}:${tag.toString("base64url")}:${ciphertext.toString("base64url")}`;
}

export function decryptTotpSecret(stored: string): string | null {
  try {
    const parts = stored.split(":");
    if (parts.length !== 4 || parts[0] !== SECRET_PREFIX) return null;
    const iv = Buffer.from(parts[1], "base64url");
    const tag = Buffer.from(parts[2], "base64url");
    const ciphertext = Buffer.from(parts[3], "base64url");
    if (iv.length !== 12 || tag.length !== 16) return null;
    const decipher = createDecipheriv("aes-256-gcm", secretEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    return plain.length > 0 ? plain : null;
  } catch {
    return null;
  }
}
