# Mission Control, Showcase and account lifecycle

The v0.2 release added a public status board, an opt-in story gallery, key rotation, account settings and CSV export. This page explains how they fit together.

## Mission Control (`/status`)

The page is a client component (`src/components/status/MissionControl.tsx`) fed by `GET /api/status`. It shows:

- **Service checks** — web console (page render), platform API & gateway, QrioSera-1 inference server (live `/health` probe), tokenizer and usage ledger. Each check has a real state: `operational`, `degraded`, `unreachable` or `checking`.
- **Telemetry cards** — requests handled, successful generations, completion tokens, average latency, requests in the last 24 h and when tracking began, from `stats` in `/api/status`.
- **Published limits** — mirrored from the same constants the API uses.
- **Auto-refresh** every 30 seconds; the refresh button re-runs the checks immediately.

`getPublicPlatformStats(db)` aggregates `request_logs` across every source with `status != 429`. It returns counts only — never prompts, keys, emails or account ids. A failed `/api/status` request switches the board to an unreachable state instead of showing a stale green badge.

## Showcase (`/showcase`)

An opt-in gallery of playground runs their authors chose to publish. See [ADR 0012](./decisions/0012-opt-in-showcase.md).

- **Publishing** happens from a successful playground result via the **Publish** button and a confirmation dialog. The title is optional (the server derives one from the opening line, truncated to 58 characters plus `…`). The server recomputes token counts and clamps sampling parameters to API ranges.
- **Official examples** are starter stories with `user_id = "official"` and author `QrioSera`. `GET /api/showcase` and the gallery set `official: true` on them, show an **Official example** label and keep the delete route owner-only, so nobody's session can remove them. `npx tsx scripts/seed-showcase.ts` generates six of them through the live model and prints idempotent `INSERT OR IGNORE` SQL (fixed `pub_official_*` ids, spaced timestamps); apply it with `sqlite3`.
- **Storage** lives in the `showcase` table. `author_name` is a snapshot at publish time, so later renames do not rewrite old stories.
- **Reading** is public (`GET /api/showcase`, newest first). The response includes `mine`, `official` and `hidden` flags computed for the viewer and never exposes `user_id`. Hidden stories are omitted for everyone except their owner, who sees them with a hidden banner.
- **Removing** is owner-only (`DELETE /api/showcase/:id`); anything else is `404 showcase_not_found`.
- **Reporting**: any visitor can flag a community story from the gallery (`POST /api/showcase/:id/report`, `{ reason }`, 1–300 chars). Reports are de-duplicated per reporter while open, capped at 10 per hour per IP (`429 report_rate_limited`), and official starter stories cannot be reported (`400 cannot_report_official`). The response reports `already_reported` and the story's open report count.
- **Moderation hooks**: an operator holding `MODERATION_TOKEN` can call `POST /api/showcase/:id/moderate` with header `x-moderation-token` and `{ action, reason? }`: `hide` (sets `hidden_at`/`hidden_reason`, resolves open reports as `hidden`), `unhide` or `dismiss_reports` (resolves open reports as `dismissed`). Official stories cannot be hidden. There is no auto-hide threshold and no moderator UI; see [ADR 0017](./decisions/0017-two-factor-sessions-and-moderation.md).
- **Limits**: 25 stories per account, title ≤ 70 code points, prompt ≤ 500, continuation ≤ 4,000. A full account gets `400 showcase_limit_reached`.

## Key rotation

`POST /api/keys/:id/rotate` issues a fresh 192-bit secret for the same key id. `prefix`, `last4` and `key_hash` change and `last_used_at` is cleared; the key's name, `created_at` and usage history stay put. The old secret fails immediately with `401 invalid_api_key`. Revoked keys return `400 key_revoked`; rotation does not count toward the 10-active-key limit. The UI shows a confirm dialog, then a one-time reveal modal.

## Account settings (`/dashboard/settings`)

- **Rename** — `PATCH /api/account` with `{ "action": "profile", "name" }`. Names are trimmed, whitespace-collapsed and capped at 60 characters. The change is reflected in the console sidebar and used as the author name for future showcase stories.
- **Change password** — `PATCH /api/account` with `{ "action": "password", "current_password", "new_password" }`. The current password is verified (`401 invalid_current_password`), the same password is rejected (`400 password_unchanged`), and every other session is signed out while the current session stays valid.
- **Two-factor authentication** — optional TOTP (any authenticator app). Setup starts with the current password and shows a QR code plus a manual key; confirming a live 6-digit code turns 2FA on and reveals ten one-time recovery codes (shown once). From then on, sign-in asks for a code after the password; the login form gains a second step. Recovery codes are accepted case-insensitively and each works once; they can be regenerated or 2FA turned off with the current password. Secrets are encrypted at rest and codes are stored hashed; see [auth.md](./auth.md#two-factor-authentication-totp).
- **Active sessions** — the settings page lists every unexpired session with its user-agent label, creation/expiry time and a **This device** marker. Each can be signed out individually (revoking the current one also clears the cookie) and there is a **Sign out other sessions** button (`POST /api/account/sessions/revoke-others`).
- **Delete account** — `DELETE /api/account` with `{ "password" }`. After verification the account's rate-limit buckets are removed and the user row is deleted in one batch; foreign-key cascades remove showcase stories (and their reports), request logs, API keys, recovery codes and sessions, then the cookie is cleared and the email can register again.

## CSV export

`GET /api/usage/export?days=7|14|30|90` returns the signed-in account's `api` and `playground` request logs within the window, newest first, at most 5,000 rows. Rows with `status = 429` and anonymous demo rows are excluded, matching the usage page. Columns:

`id, created_at_utc, source, status, error_code, key_name, key_prefix, prompt_tokens, completion_tokens, latency_ms, prompt_preview`

Free-text cells are quoted and values starting with `=`, `+`, `-`, `@`, tab or carriage return get a leading `'` so spreadsheets do not evaluate them as formulas. The download is an attachment named `qriosera-usage-<days>d-<YYYY-MM-DD>.csv` and is sent `cache-control: no-store`. Unknown `days` values fall back to 14.

## Command palette

`Ctrl/Cmd + K`, or the header and docs sidebar search buttons, opens `src/components/CommandPalette.tsx`. It lists 24 destinations across docs, platform pages, console screens and account pages. Typing filters by title and keywords; `ArrowUp`/`ArrowDown` move, `Enter` navigates and `Escape` closes. A query with no match shows an empty state.
