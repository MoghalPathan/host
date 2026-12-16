# Database

Persistence is libSQL through `@libsql/client`. Locally it is a SQLite file at `.data/qriosera.db`; in production it is a Turso database configured by `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.

`getDb()` opens one shared client per process and runs the idempotent schema statements on first use. There is no separate migration command.

## Tables

### `users`

`id`, `email` (unique), `name`, `password_hash`, `created_at`.

### `sessions`

`token_hash` (primary key), `user_id`, `created_at`, `expires_at`. The raw cookie token is never stored.

### `api_keys`

`id`, `user_id`, `name`, `prefix`, `last4`, `key_hash` (unique), `created_at`, `last_used_at`, `revoked_at`.

Only `key_hash` (SHA-256 of the full secret) can authenticate a request. `prefix` and `last4` exist so the dashboard can show `qs_live_Ab3d••••WXYZ`.

### `request_logs`

`id`, `user_id`, `key_id`, `source` (`api`, `playground`, `demo`), `client_hash`, `created_at`, `status`, `error_code`, `prompt_tokens`, `completion_tokens`, `latency_ms`, `prompt_preview`.

Rows are the source of truth for rate-limit windows and usage charts. `user_id` and `key_id` are nullable so demo rows and deleted-key history remain valid.

### `showcase`

`id`, `user_id`, `author_name`, `title`, `prompt`, `continuation`, `params_json`, `prompt_tokens`, `completion_tokens`, `created_at`.

Opt-in stories published from the playground. `author_name` is a snapshot taken at publish time. Token counts are recomputed on the server; `params_json` stores the clamped `max_new_tokens`, `temperature` and `top_k`. Rows are removed when the author deletes a story or their account.

## Indexes

- `idx_sessions_user` — list/delete sessions by account.
- `idx_keys_user` — dashboard key listing.
- `idx_logs_user (user_id, created_at)` — usage windows and recent requests.
- `idx_logs_key (key_id, created_at)` — per-key limits and stats.
- `idx_logs_client (client_hash, created_at)` — the public demo limiter.
- `idx_showcase_created (created_at)` — public gallery, newest first.
- `idx_showcase_user (user_id)` — per-account publish cap and owner checks.

## Lifecycle notes

- Deleting a key removes the `api_keys` row but leaves `request_logs.key_id` pointing at the old id; the UI renders that as **Deleted key**.
- Revoking is a soft update (`revoked_at`), so the key immediately fails authentication but still appears under revoked keys.
- 429 rows are written for window accounting but every usage query filters `status != 429`.
- Deleting an account (`deleteAccount`) removes the user's `showcase`, `request_logs`, `api_keys`, `sessions` and `users` rows in that order.
- Rotating a key updates `prefix`, `last4`, `key_hash` and clears `last_used_at` on the existing `api_keys` row.

## Production

Without a hosted database URL, Vercel falls back to `/tmp/qriosera.db`. That is useful for a smoke test but ephemeral: configure Turso for durable accounts and logs.
