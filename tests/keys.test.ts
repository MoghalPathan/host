// API key lifecycle: generation, hashing, auth, limits, rotation, revocation and deletion.

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import {
  authenticateApiKey,
  createApiKey,
  deleteApiKey,
  extractBearerKey,
  generateKeySecret,
  hashApiKey,
  listApiKeys,
  looksLikeApiKey,
  revokeApiKey,
  rotateApiKey,
} from "../src/lib/keys";
import { dbGet } from "../src/lib/db";
import { ApiError } from "../src/lib/http";
import { LIMITS } from "../src/lib/model-info";
import { createTestDb, seedUser, type TestDb } from "./helpers";

let ctx: TestDb;

before(async () => {
  ctx = await createTestDb();
});

after(() => ctx.cleanup());

describe("key format and hashing", () => {
  it("generates qs_live_ secrets with 32 base64url characters", () => {
    const secret = generateKeySecret();
    assert.match(secret.raw, /^qs_live_[A-Za-z0-9_-]{32}$/);
    assert.equal(secret.prefix, `qs_live_${secret.raw.slice(8, 12)}`);
    assert.equal(secret.last4, secret.raw.slice(-4));
    assert.equal(secret.hash, hashApiKey(secret.raw));
    assert.equal(looksLikeApiKey(secret.raw), true);
    assert.equal(looksLikeApiKey("qs_live_short"), false);
    assert.equal(looksLikeApiKey("sk_live_" + "a".repeat(32)), false);
  });

  it("produces distinct secrets", () => {
    const seen = new Set(Array.from({ length: 50 }, () => generateKeySecret().raw));
    assert.equal(seen.size, 50);
  });
});

describe("extractBearerKey", () => {
  it("reads a Bearer token case-insensitively", () => {
    const req = new Request("http://localhost/v1/models", { headers: { Authorization: "bearer qs_live_abc" } });
    assert.equal(extractBearerKey(req), "qs_live_abc");
  });

  it("rejects missing and malformed headers with 401", () => {
    assert.throws(
      () => extractBearerKey(new Request("http://localhost/v1/models")),
      (err: unknown) => err instanceof ApiError && err.status === 401 && err.code === "missing_api_key",
    );
    assert.throws(
      () => extractBearerKey(new Request("http://localhost/v1/models", { headers: { Authorization: "Basic abc" } })),
      (err: unknown) => err instanceof ApiError && err.status === 401 && err.code === "invalid_api_key",
    );
    assert.throws(
      () => extractBearerKey(new Request("http://localhost/v1/models", { headers: { Authorization: "Bearer" } })),
      (err: unknown) => err instanceof ApiError && err.status === 401 && err.code === "invalid_api_key",
    );
  });
});

describe("createApiKey and authenticateApiKey", () => {
  it("stores only the hash and authenticates the plaintext", async () => {
    const userId = await seedUser(ctx.db, "usr_keys", "keys@example.com");
    const created = await createApiKey(ctx.db, userId, "  My   laptop  ");
    assert.match(created.secret, /^qs_live_/);
    assert.equal(created.key.name, "My laptop");
    assert.equal(created.key.prefix, created.secret.slice(0, 12));
    assert.equal(created.key.last4, created.secret.slice(-4));
    assert.equal(created.key.revoked_at, null);
    assert.equal(created.key.rate_limit_rpm, LIMITS.requestsPerMinute);

    const row = await dbGet<{ key_hash: string; prefix: string }>(ctx.db, "SELECT key_hash, prefix FROM api_keys WHERE id = ?", [
      created.key.id,
    ]);
    assert.equal(row?.key_hash, hashApiKey(created.secret));
    assert.ok(!row?.key_hash.includes(created.secret));
    assert.ok(!created.secret.includes("••••"));

    const authed = await authenticateApiKey(ctx.db, created.secret);
    assert.equal(authed?.id, created.key.id);
    assert.equal(authed?.user_id, userId);

    assert.equal(await authenticateApiKey(ctx.db, "qs_live_" + "x".repeat(32)), null);
    assert.equal(await authenticateApiKey(ctx.db, "not-a-key"), null);
  });

  it("defaults blank names and rejects invalid names", async () => {
    const userId = await seedUser(ctx.db, "usr_names", "names@example.com");
    assert.equal((await createApiKey(ctx.db, userId, undefined)).key.name, "Default key");
    assert.equal((await createApiKey(ctx.db, userId, "   ")).key.name, "Default key");
    await assert.rejects(
      () => createApiKey(ctx.db, userId, 42),
      (err: unknown) => err instanceof ApiError && err.code === "invalid_name" && err.status === 400,
    );
    await assert.rejects(
      () => createApiKey(ctx.db, userId, "x".repeat(49)),
      (err: unknown) => err instanceof ApiError && err.code === "invalid_name",
    );
  });

  it("caps active keys per account", async () => {
    const userId = await seedUser(ctx.db, "usr_cap", "cap@example.com");
    for (let i = 0; i < LIMITS.maxActiveKeys; i++) {
      await createApiKey(ctx.db, userId, `key ${i}`);
    }
    await assert.rejects(
      () => createApiKey(ctx.db, userId, "one too many"),
      (err: unknown) => err instanceof ApiError && err.status === 400 && err.code === "key_limit_reached",
    );
  });

  it("never exceeds the active-key cap under concurrent creation", async () => {
    const userId = await seedUser(ctx.db, "usr_cap_race", "cap-race@example.com");
    const results = await Promise.allSettled(
      Array.from({ length: LIMITS.maxActiveKeys + 5 }, (_, i) => createApiKey(ctx.db, userId, `race ${i}`)),
    );
    const ok = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    assert.equal(ok.length, LIMITS.maxActiveKeys);
    assert.equal(rejected.length, 5);
    for (const r of rejected) {
      assert.ok(r.reason instanceof ApiError);
      assert.equal(r.reason.code, "key_limit_reached");
    }
    const count = await dbGet<{ c: number }>(
      ctx.db,
      "SELECT COUNT(*) AS c FROM api_keys WHERE user_id = ? AND revoked_at IS NULL",
      [userId],
    );
    assert.equal(Number(count?.c), LIMITS.maxActiveKeys);
  });

  it("lists keys with usage stats and revoked keys last", async () => {
    const userId = await seedUser(ctx.db, "usr_list", "list@example.com");
    const first = await createApiKey(ctx.db, userId, "First");
    const second = await createApiKey(ctx.db, userId, "Second");
    await revokeApiKey(ctx.db, userId, first.key.id);

    const list = await listApiKeys(ctx.db, userId);
    assert.deepEqual(
      list.map((k) => k.name),
      ["Second", "First"],
    );
    assert.equal(list[0].revoked_at, null);
    assert.notEqual(list[1].revoked_at, null);
    assert.equal(list[0].total_requests, 0);
    assert.ok(second.key.id);
  });
});

describe("revokeApiKey", () => {
  it("stops authentication immediately and enforces ownership", async () => {
    const owner = await seedUser(ctx.db, "usr_revoke", "revoke@example.com");
    const other = await seedUser(ctx.db, "usr_other", "other@example.com");
    const created = await createApiKey(ctx.db, owner, "Revocable");

    assert.equal(await revokeApiKey(ctx.db, other, created.key.id), null);
    assert.ok(await authenticateApiKey(ctx.db, created.secret));

    const revoked = await revokeApiKey(ctx.db, owner, created.key.id);
    assert.ok(revoked && revoked.revoked_at !== null);
    assert.equal(await authenticateApiKey(ctx.db, created.secret), null);

    // Revoking twice is idempotent and keeps the original timestamp.
    const again = await revokeApiKey(ctx.db, owner, created.key.id);
    assert.equal(again?.revoked_at, revoked.revoked_at);
  });
});

describe("rotateApiKey", () => {
  it("replaces the secret for the same key id and invalidates the old one", async () => {
    const userId = await seedUser(ctx.db, "usr_rotate", "rotate@example.com");
    const other = await seedUser(ctx.db, "usr_rotate_other", "rotate-other@example.com");
    const created = await createApiKey(ctx.db, userId, "Rotating");
    const before = await authenticateApiKey(ctx.db, created.secret);
    assert.equal(before?.id, created.key.id);

    assert.equal(await rotateApiKey(ctx.db, other, created.key.id), null);

    const rotated = await rotateApiKey(ctx.db, userId, created.key.id);
    assert.ok(rotated);
    assert.equal(rotated.key.id, created.key.id);
    assert.equal(rotated.key.name, "Rotating");
    assert.equal(rotated.key.created_at, created.key.created_at);
    assert.equal(rotated.key.revoked_at, null);
    assert.notEqual(rotated.secret, created.secret);
    assert.match(rotated.secret, /^qs_live_[A-Za-z0-9_-]{32}$/);
    assert.equal(rotated.key.prefix, rotated.secret.slice(0, 12));
    assert.equal(rotated.key.last4, rotated.secret.slice(-4));

    assert.equal(await authenticateApiKey(ctx.db, created.secret), null);
    const after = await authenticateApiKey(ctx.db, rotated.secret);
    assert.equal(after?.id, created.key.id);

    // Only the new hash is stored; the key count does not change.
    const count = await dbGet<{ c: number }>(ctx.db, "SELECT COUNT(*) AS c FROM api_keys WHERE user_id = ?", [userId]);
    assert.equal(Number(count?.c), 1);
  });

  it("refuses to rotate revoked or unknown keys", async () => {
    const userId = await seedUser(ctx.db, "usr_rotate2", "rotate2@example.com");
    const created = await createApiKey(ctx.db, userId, "Soon revoked");
    await revokeApiKey(ctx.db, userId, created.key.id);

    await assert.rejects(
      () => rotateApiKey(ctx.db, userId, created.key.id),
      (err: unknown) => err instanceof ApiError && err.status === 400 && err.code === "key_revoked",
    );
    assert.equal(await rotateApiKey(ctx.db, userId, "key_missing"), null);
  });
});

describe("deleteApiKey", () => {
  it("requires revocation first and enforces ownership", async () => {
    const userId = await seedUser(ctx.db, "usr_delete", "delete@example.com");
    const other = await seedUser(ctx.db, "usr_delete_other", "delete-other@example.com");
    const created = await createApiKey(ctx.db, userId, "To delete");

    await assert.rejects(
      () => deleteApiKey(ctx.db, userId, created.key.id),
      (err: unknown) => err instanceof ApiError && err.status === 400 && err.code === "key_not_revoked",
    );

    await revokeApiKey(ctx.db, userId, created.key.id);
    await assert.rejects(
      () => deleteApiKey(ctx.db, other, created.key.id),
      (err: unknown) => err instanceof ApiError && err.status === 404 && err.code === "key_not_found",
    );

    await deleteApiKey(ctx.db, userId, created.key.id);
    const row = await dbGet<{ id: string }>(ctx.db, "SELECT id FROM api_keys WHERE id = ?", [created.key.id]);
    assert.equal(row, null);
    await assert.rejects(
      () => deleteApiKey(ctx.db, userId, created.key.id),
      (err: unknown) => err instanceof ApiError && err.status === 404,
    );
  });
});
