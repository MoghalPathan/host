# Database

Persistence is libSQL through `@libsql/client`. Locally it is a SQLite file at `.data/qriosera.db`; in production it is the SQLite file on the host's `/data` volume (or a Turso database when `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` are set).

`getDb()` opens one shared client per process and runs `applySchema()` on first use. The schema is versioned in `schema_migrations`; there is no separate migration command. The connection sets `PRAGMA foreign_keys = ON` and `busy_timeout = 5000`, and file-backed databases switch to `journal_mode = WAL` so reads do not block the writer.

## Schema v2

The v2 schema normalises the beta tables, adds real foreign keys with referential actions, and splits rate-limit accounting out of `request_logs` into its own table. Reference rows (`log_sources` and the reserved `official` user) are seeded idempotently.

### `schema_migrations`

`version` (primary key), `name`, `applied_at`. A fresh database records version `2` (`normalized_schema`). The first use of an existing database creates the table if needed.

### `log_sources`

`id` (`api`, `playground`, `demo`), `label`. Lookup table for `request_logs.source` and `showcase`-independent reference data.

### `users`

`id`, `email` (unique, stored lower-case), `name`, `password_hash`, `created_at`.

The reserved system account `id = 'official'`, `email = 'official@qriosera.invalid'`, `name = 'QrioSera'` owns the seeded official Showcase stories. Its `password_hash` is a random scrypt hash generated at build time and discarded, so nobody can sign in as it; it cannot be deleted (`protected_account`).

### `sessions`

`token_hash` (primary key), `user_id` → `users(id)` `ON DELETE CASCADE`, `created_at`, `expires_at`. The raw cookie token is never stored. Expired sessions are deleted on sight and swept by maintenance.

### `api_keys`

`id`, `user_id` → `users(id)` `ON DELETE CASCADE`, `name`, `prefix`, `last4`, `key_hash` (unique), `created_at`, `last_used_at`, `revoked_at`, `rate_limit_rpm` (`CHECK (rate_limit_rpm > 0)`).

Only `key_hash` (SHA-256 of the full secret) can authenticate a request. `prefix` and `last4` exist so the dashboard can show `qs_live_Ab3d••••WXYZ`. The 10-active-key cap is enforced inside the `INSERT ... SELECT ... WHERE count < 10`, so concurrent creations cannot overshoot it.

### `request_logs`

`id` (primary key), `user_id` → `users(id)` `ON DELETE CASCADE` (nullable for anonymous demo rows), `key_id` → `api_keys(id)` `ON DELETE SET NULL`, `key_name`, `key_prefix` (snapshots taken at request time), `source` → `log_sources(id)`, `client_hash`, `created_at`, `status`, `error_code`, `prompt_tokens`, `completion_tokens`, `latency_ms`, `prompt_preview`.

Rows are the operational and usage record for generations. `key_name` / `key_prefix` preserve the label shown in history after a key is deleted — deleting a key sets `key_id` to `NULL` while the snapshot remains, so the dashboard still shows the key's name. `user_id` is nullable so anonymous demo rows remain valid. Rows older than 180 days are removed by maintenance; every usage view covers at most 90 days.

### `showcase`

`id`, `user_id` → `users(id)` `ON DELETE CASCADE`, `author_name`, `title`, `prompt`, `continuation`, `max_new_tokens`, `temperature`, `top_k`, `prompt_tokens`, `completion_tokens`, `created_at`.

Opt-in stories published from the playground. `author_name` is a snapshot taken at publish time. Token counts are recomputed on the server; the sampling parameters are typed, `CHECK`-constrained columns with the same ranges the API enforces. Rows are removed when the author deletes a story or their account.

### `rate_limit_events`

`bucket`, `event_id`, `created_at`, `expires_at`, `PRIMARY KEY (bucket, event_id)` `WITHOUT ROWID`.

One row is one admitted request in one sliding window. Admission is a single conditional `INSERT ... SELECT ... WHERE (SELECT COUNT(*) ...) < limit`, so concurrent requests cannot overshoot a limit; rejected requests insert nothing and therefore never extend their own window. Multi-bucket admission shares one `event_id` so a later bucket's rejection releases the earlier reservations. `expires_at` lets maintenance delete rows once they have left their window.

## Indexes

- `idx_sessions_user` — list/delete sessions by account.
- `idx_sessions_expires` — expired-session cleanup.
- `idx_keys_user` — dashboard key listing.
- `idx_logs_user (user_id, created_at)` — usage windows and recent requests.
- `idx_logs_key (key_id, created_at)` — per-key stats and joins.
- `idx_logs_client (client_hash, created_at)` — demo diagnostics.
- `idx_logs_created` — retention cleanup and public stats.
- `idx_showcase_created (created_at)` — public gallery, newest first.
- `idx_showcase_user (user_id)` — per-account publish cap and owner checks.
- `idx_rate_events_expires` — expired-event cleanup.

## Migrating from v1

When `applySchema()` opens a database that has the old unversioned tables and no `schema_migrations` row, it migrates once inside a transaction with `PRAGMA foreign_keys = OFF`:

1. Existing tables are renamed to `*_legacy` and the v2 tables are created.
2. Rows are copied with repairs rather than dropped where possible:
   - users: emails are trimmed and lower-cased, blank names become `QrioSera user`, rows with invalid emails are skipped;
   - sessions: malformed token hashes and rows without a valid user are skipped, inverted expiry is clamped;
   - API keys: names/prefixes/last4 are repaired, `rate_limit_rpm <= 0` falls back to 20, `revoked_at` is clamped, orphaned keys are skipped;
   - request logs: unknown sources become `demo`, unknown users become `NULL` (anonymous demo), dangling keys become `NULL`, statuses/tokens/latency are clamped, snapshots are copied from the legacy key row where it still exists;
   - showcase: `params_json` is parsed and clamped into typed columns with fallback defaults, text is trimmed and clamped, authors fall back to the user's name or `QrioSera user`, orphaned or blank-prompt rows are skipped.
3. The legacy tables are dropped, `PRAGMA foreign_key_check` must return no rows, and the migration is recorded. Any failure rolls the whole transaction back, leaving the v1 database untouched.

Existing v2 databases only run the idempotent reference-row seeding. See `tests/db.test.ts` for the migration fixtures.

## Lifecycle notes

- Deleting a key removes the `api_keys` row; `request_logs.key_id` becomes `NULL` and the snapshot columns keep the key's name and prefix.
- Revoking is a soft update (`revoked_at`), so the key immediately fails authentication but still appears under revoked keys.
- Rotating is a compare-and-swap on the previous `key_hash`: a concurrent rotation or revocation returns `409 key_conflict` instead of silently overwriting.
- 429 rows are logged for diagnostics only and every usage query filters `status != 429`.
- Deleting an account (`deleteAccount`) verifies the password, then removes the account's rate-limit buckets and the `users` row in one batch; foreign-key cascades remove sessions, keys, logs and showcase stories, with the password check and `official` guard enforced before the batch.
- Usage snapshots: `getUsageSummary` and CSV export read `COALESCE(live_key.name, request_logs.key_name)` so history survives key deletion.

## Production

On the host, the database lives at `/opt/qriosera-platform/data/qriosera.db` and is backed up daily by `qriosera-backup.service` (online `.backup`, `PRAGMA integrity_check`, gzip, 14 days). Without a hosted database URL, Vercel falls back to `/tmp/qriosera.db`; that is useful for a smoke test but ephemeral. Configure Turso for durable hosted data.
