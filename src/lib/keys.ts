// API keys: generate qs_live_ secrets, store only SHA-256 hashes, and enforce ownership/limits.
// The plaintext secret is returned once by createApiKey and never persisted.

// API keys: generated with 192 bits of entropy, shown once, stored only as SHA-256 hashes.

import { createHash, randomBytes } from "node:crypto";
import type { Client } from "@libsql/client";
import { KEY_PREFIX, KEY_PREFIX_LEN, LIMITS } from "./model-info";
import { dbAll, dbGet, dbRun } from "./db";
import type { ApiKeyView, CreateKeyResponse } from "./dto";
import { ApiError, newId } from "./http";

export interface ApiKeyRow {
  id: string;
  user_id: string;
  name: string;
  prefix: string;
  last4: string;
  key_hash: string;
  created_at: number;
  last_used_at: number | null;
  revoked_at: number | null;
  rate_limit_rpm: number;
}

const SECRET_BYTES = 24; // 32 base64url characters
const SECRET_LEN = Math.ceil((SECRET_BYTES * 4) / 3); // 32

export function hashApiKey(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export function generateKeySecret(): { raw: string; prefix: string; last4: string; hash: string } {
  const raw = KEY_PREFIX + randomBytes(SECRET_BYTES).toString("base64url");
  return {
    raw,
    prefix: raw.slice(0, KEY_PREFIX_LEN),
    last4: raw.slice(-4),
    hash: hashApiKey(raw),
  };
}

export function looksLikeApiKey(raw: string): boolean {
  return raw.startsWith(KEY_PREFIX) && raw.length === KEY_PREFIX.length + SECRET_LEN;
}

function toView(row: ApiKeyRow, stats: { total_requests?: number; total_tokens?: number; last_request_at?: number | null } = {}): ApiKeyView {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    last4: row.last4,
    created_at: Number(row.created_at),
    last_used_at: row.last_used_at === null || row.last_used_at === undefined ? null : Number(row.last_used_at),
    revoked_at: row.revoked_at === null || row.revoked_at === undefined ? null : Number(row.revoked_at),
    rate_limit_rpm: Number(row.rate_limit_rpm),
    total_requests: Number(stats.total_requests ?? 0),
    total_tokens: Number(stats.total_tokens ?? 0),
    last_request_at:
      stats.last_request_at === null || stats.last_request_at === undefined ? null : Number(stats.last_request_at),
  };
}

/** Reads `Authorization: Bearer <key>` from an API request. Throws a 401 ApiError. */
export function extractBearerKey(req: Request): string {
  const header = req.headers.get("authorization");
  if (!header) {
    throw new ApiError(
      401,
      "authentication_error",
      "missing_api_key",
      "Missing API key. Send the header: Authorization: Bearer qs_live_...",
      { headers: { "WWW-Authenticate": 'Bearer realm="qriosera"' } },
    );
  }
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  if (!match) {
    throw new ApiError(
      401,
      "authentication_error",
      "invalid_api_key",
      "Authorization header must use the Bearer scheme: Authorization: Bearer qs_live_...",
      { headers: { "WWW-Authenticate": 'Bearer realm="qriosera", error="invalid_token"' } },
    );
  }
  return match[1];
}

/** Resolves a raw Bearer key to an active key row, or null when invalid/revoked. */
export async function authenticateApiKey(db: Client, raw: string): Promise<ApiKeyRow | null> {
  if (!looksLikeApiKey(raw)) return null;
  const row = await dbGet<ApiKeyRow>(db, "SELECT * FROM api_keys WHERE key_hash = ? LIMIT 1", [hashApiKey(raw)]);
  if (!row || row.revoked_at !== null) return null;
  // Best-effort "last used" timestamp; never fail a request because of it.
  dbRun(db, "UPDATE api_keys SET last_used_at = ? WHERE id = ?", [Date.now(), row.id]).catch(() => {});
  return { ...row, created_at: Number(row.created_at), rate_limit_rpm: Number(row.rate_limit_rpm) };
}

export async function listApiKeys(db: Client, userId: string): Promise<ApiKeyView[]> {
  const rows = await dbAll<ApiKeyRow & { total_requests: number; total_tokens: number; last_request_at: number | null }>(
    db,
    `SELECT k.*,
            (SELECT COUNT(*) FROM request_logs r WHERE r.key_id = k.id AND r.status != 429) AS total_requests,
            (SELECT COALESCE(SUM(r.completion_tokens), 0) FROM request_logs r WHERE r.key_id = k.id AND r.status = 200) AS total_tokens,
            (SELECT MAX(r.created_at) FROM request_logs r WHERE r.key_id = k.id AND r.status != 429) AS last_request_at
       FROM api_keys k
      WHERE k.user_id = ?
      ORDER BY (k.revoked_at IS NOT NULL) ASC, k.created_at DESC`,
    [userId],
  );
  return rows.map((row) => toView(row, row));
}

export async function createApiKey(db: Client, userId: string, rawName: unknown): Promise<CreateKeyResponse> {
  let name = "";
  if (rawName !== undefined && rawName !== null) {
    if (typeof rawName !== "string") {
      throw new ApiError(400, "invalid_request_error", "invalid_name", "Key name must be a string.", { param: "name" });
    }
    name = rawName.trim().replace(/\s+/g, " ");
  }
  if (name.length === 0) name = "Default key";
  if ([...name].length > 48) {
    throw new ApiError(400, "invalid_request_error", "invalid_name", "Key name must be 48 characters or fewer.", {
      param: "name",
    });
  }

  const secret = generateKeySecret();
  const now = Date.now();
  const id = newId("key");
  // The active-key cap is enforced inside the INSERT so concurrent creations cannot exceed it.
  const res = await dbRun(
    db,
    `INSERT INTO api_keys (id, user_id, name, prefix, last4, key_hash, created_at, rate_limit_rpm)
     SELECT ?, ?, ?, ?, ?, ?, ?, ?
      WHERE (SELECT COUNT(*) FROM api_keys WHERE user_id = ? AND revoked_at IS NULL) < ?`,
    [id, userId, name, secret.prefix, secret.last4, secret.hash, now, LIMITS.requestsPerMinute, userId, LIMITS.maxActiveKeys],
  );
  if (res.rowsAffected === 0) {
    throw new ApiError(
      400,
      "invalid_request_error",
      "key_limit_reached",
      `You can have at most ${LIMITS.maxActiveKeys} active API keys. Revoke one before creating another.`,
    );
  }
  const row = await dbGet<ApiKeyRow>(db, "SELECT * FROM api_keys WHERE id = ?", [id]);
  if (!row) throw new ApiError(500, "api_error", "internal_error", "Could not create the API key. Try again.");
  return { key: toView(row), secret: secret.raw };
}

async function findOwnedKey(db: Client, userId: string, keyId: string): Promise<ApiKeyRow | null> {
  const row = await dbGet<ApiKeyRow>(db, "SELECT * FROM api_keys WHERE id = ? AND user_id = ? LIMIT 1", [keyId, userId]);
  if (!row) return null;
  return {
    ...row,
    created_at: Number(row.created_at),
    rate_limit_rpm: Number(row.rate_limit_rpm),
    last_used_at: row.last_used_at === null ? null : Number(row.last_used_at),
    revoked_at: row.revoked_at === null ? null : Number(row.revoked_at),
  };
}

export async function revokeApiKey(db: Client, userId: string, keyId: string): Promise<ApiKeyView | null> {
  const row = await findOwnedKey(db, userId, keyId);
  if (!row) return null;
  if (row.revoked_at === null) {
    const now = Date.now();
    await dbRun(db, "UPDATE api_keys SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL", [
      now,
      keyId,
      userId,
    ]);
    // Re-read so a concurrent revoke keeps the first timestamp.
    const current = await findOwnedKey(db, userId, keyId);
    return toView(current ?? { ...row, revoked_at: now });
  }
  return toView(row);
}

/**
 * Replaces the secret of an active key in place. The key id, name, creation date and
 * rate-limit windows stay the same; the old secret stops working immediately and the
 * new secret is returned exactly once.
 */
export async function rotateApiKey(db: Client, userId: string, keyId: string): Promise<CreateKeyResponse | null> {
  const row = await findOwnedKey(db, userId, keyId);
  if (!row) return null;
  if (row.revoked_at !== null) {
    throw new ApiError(
      400,
      "invalid_request_error",
      "key_revoked",
      "Revoked keys can’t be rotated. Create a new key instead.",
    );
  }
  const secret = generateKeySecret();
  // Compare-and-swap on the previous hash: if another request rotated or revoked the key
  // between our read and write, nothing is overwritten and the caller gets a clear conflict.
  const res = await dbRun(
    db,
    `UPDATE api_keys
        SET prefix = ?, last4 = ?, key_hash = ?, last_used_at = NULL
      WHERE id = ? AND user_id = ? AND revoked_at IS NULL AND key_hash = ?`,
    [secret.prefix, secret.last4, secret.hash, keyId, userId, row.key_hash],
  );
  if (res.rowsAffected === 0) {
    const current = await findOwnedKey(db, userId, keyId);
    if (!current) return null;
    if (current.revoked_at !== null) {
      throw new ApiError(
        400,
        "invalid_request_error",
        "key_revoked",
        "Revoked keys can’t be rotated. Create a new key instead.",
      );
    }
    throw new ApiError(
      409,
      "invalid_request_error",
      "key_conflict",
      "This key was changed by another request. Reload the page and try again.",
    );
  }
  return {
    key: toView({ ...row, prefix: secret.prefix, last4: secret.last4, key_hash: secret.hash, last_used_at: null }),
    secret: secret.raw,
  };
}

export async function deleteApiKey(db: Client, userId: string, keyId: string): Promise<void> {
  const row = await findOwnedKey(db, userId, keyId);
  if (!row) {
    throw new ApiError(404, "invalid_request_error", "key_not_found", "API key not found.");
  }
  if (row.revoked_at === null) {
    throw new ApiError(400, "invalid_request_error", "key_not_revoked", "Revoke the key before removing it.");
  }
  await dbRun(db, "DELETE FROM api_keys WHERE id = ? AND user_id = ?", [keyId, userId]);
}
