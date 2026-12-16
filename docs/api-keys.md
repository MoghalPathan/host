# API keys

API keys are the only credential for the public `/v1` API.

## Format

`qs_live_` followed by 32 base64url characters (24 random bytes). The dashboard shows the full secret exactly once, immediately after creation or rotation.

Stored fields:

- `key_hash` — SHA-256 of the full secret; used for authentication.
- `prefix` — `qs_live_` plus four characters, for display.
- `last4` — the final four characters, for display.
- `name`, `created_at`, `last_used_at`, `revoked_at`.

## Create

`POST /api/keys` requires a session. It enforces the 10-active-key limit, inserts the row and returns the plaintext secret in the response body. The secret is never written to the database or logs.

A blank name becomes **Default key**; names are trimmed and capped by the API.

## Authenticate

`extractBearerKey` accepts `Authorization: Bearer <key>`. `authenticateApiKey` hashes the value, looks up an unrevoked row and updates `last_used_at`. Any malformed, unknown or revoked key is `401 invalid_api_key`.

## Rotate

`POST /api/keys/:id/rotate` issues a new 192-bit secret for the same key id. It replaces `prefix`, `last4` and `key_hash`, clears `last_used_at` and returns the new secret once in `{ key, secret }`. The previous secret stops authenticating immediately (`401 invalid_api_key`). The key's id, name, creation time and usage history are unchanged, and rotation does not count toward the 10-active-key limit. Revoked keys cannot be rotated (`400 key_revoked`); unknown or foreign keys return `404 key_not_found`; other methods return `405`.

## Revoke

`POST /api/keys/:id/revoke` sets `revoked_at`. The key fails immediately but its name and history remain visible under **Revoked keys**.

## Delete

`DELETE /api/keys/:id` only accepts a revoked key. It removes the row; `request_logs` rows keep the old `key_id`, so totals and recent requests still include them. The dashboard labels a missing key name as **Deleted key**.

## Limits

- Maximum 10 active keys per account; revoked keys do not count.
- 20 generation requests per minute per key.
- The account-wide 2,000 requests / 24 hours quota is shared by all keys and the playground.

Key management is implemented in `src/lib/keys.ts` (`rotateApiKey` handles rotation); the UI is `src/components/dashboard/KeysManager.tsx`, which shows a confirm dialog, then a one-time reveal modal for the new secret.
