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
- **Reading** is public (`GET /api/showcase`, newest first). The response includes `mine` and `official` flags computed for the viewer and never exposes `user_id`.
- **Removing** is owner-only (`DELETE /api/showcase/:id`); anything else is `404 showcase_not_found`.
- **Limits**: 25 stories per account, title ≤ 70 code points, prompt ≤ 500, continuation ≤ 4,000. A full account gets `400 showcase_limit_reached`.

## Key rotation

`POST /api/keys/:id/rotate` issues a fresh 192-bit secret for the same key id. `prefix`, `last4` and `key_hash` change and `last_used_at` is cleared; the key's name, `created_at` and usage history stay put. The old secret fails immediately with `401 invalid_api_key`. Revoked keys return `400 key_revoked`; rotation does not count toward the 10-active-key limit. The UI shows a confirm dialog, then a one-time reveal modal.

## Account settings (`/dashboard/settings`)

- **Rename** — `PATCH /api/account` with `{ "action": "profile", "name" }`. Names are trimmed, whitespace-collapsed and capped at 60 characters. The change is reflected in the console sidebar and used as the author name for future showcase stories.
- **Change password** — `PATCH /api/account` with `{ "action": "password", "current_password", "new_password" }`. The current password is verified (`401 invalid_current_password`), the same password is rejected (`400 password_unchanged`), and every other session is signed out while the current session stays valid.
- **Delete account** — `DELETE /api/account` with `{ "password" }`. After verification the user's showcase stories, request logs, API keys, sessions and user row are removed in that order; the cookie is cleared and the email can register again.

## CSV export

`GET /api/usage/export?days=7|14|30|90` returns the signed-in account's `api` and `playground` request logs within the window, newest first, at most 5,000 rows. Rows with `status = 429` and anonymous demo rows are excluded, matching the usage page. Columns:

`id, created_at_utc, source, status, error_code, key_name, key_prefix, prompt_tokens, completion_tokens, latency_ms, prompt_preview`

Free-text cells are quoted and values starting with `=`, `+`, `-`, `@`, tab or carriage return get a leading `'` so spreadsheets do not evaluate them as formulas. The download is an attachment named `qriosera-usage-<days>d-<YYYY-MM-DD>.csv` and is sent `cache-control: no-store`. Unknown `days` values fall back to 14.

## Command palette

`Ctrl/Cmd + K`, or the header and docs sidebar search buttons, opens `src/components/CommandPalette.tsx`. It lists 22 destinations across docs, platform pages, console screens and account pages. Typing filters by title and keywords; `ArrowUp`/`ArrowDown` move, `Enter` navigates and `Escape` closes. A query with no match shows an empty state.
