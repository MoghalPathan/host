# Changelog

## 0.5.0 — 2026-12-24

Flight deck safety: optional TOTP two-factor authentication with one-time recovery codes, an active-session list with remote sign-out, showcase reporting and operator moderation hooks, and a static Content-Security-Policy at both the proxy and Caddy.

### Added

- **Two-factor authentication** (`src/lib/totp.ts`, `src/lib/two-factor.ts`): RFC 6238 TOTP (SHA-1, 6 digits, 30-second steps, ±1 step window) with a replay guard on `users.totp_last_step`. Secrets are encrypted at rest with AES-256-GCM (`v1:<iv>:<tag>:<ciphertext>`) keyed by `TOTP_ENCRYPTION_KEY` (falling back to `DEMO_RATE_SALT`). Ten single-use recovery codes (`XXXX-XXXX-XXXX` from a 30-symbol unambiguous alphabet) are stored as unsalted SHA-256 hashes and shown once; a consumed TOTP time step is claimed with a conditional `UPDATE`, and each recovery code is marked used atomically.
- **Two-factor routes** under `/api/account/2fa`: `POST setup` (password re-auth; returns `secret`, `otpauth_uri` and a `qr_data_url` PNG from the new `qrcode` dependency), `POST confirm` (`{ code }`; enables 2FA and returns the recovery codes), `POST disable` (`{ password }`; removes the secret and all recovery codes) and `POST recovery-codes` (`{ password }`; rotates all codes). Wrong passwords share the per-account password-attempt budget (`5 / 15 min`).
- **Two-step login**: `POST /api/auth/login` verifies the password first. Accounts with 2FA enabled and no `code` receive `200 { two_factor_required: true }` with no session cookie; a 6-digit TOTP or a recovery code completes sign-in. Wrong codes return `401 invalid_verification_code` and consume a per-account TOTP failure budget (`5 / 15 min`, `429 too_many_attempts`); a valid code clears it. `AuthScreen` gained a verification-code step.
- **Active sessions**: `sessions.session_id` (`ses_` + 24 hex, unique, backfilled for existing rows) and `sessions.user_agent` (control characters stripped, ≤ 200 chars) are recorded on sign-in. `GET /api/account/sessions` lists unexpired sessions with the current one flagged; `DELETE /api/account/sessions/:id` revokes one (clearing the cookie when it is the current one); `POST /api/account/sessions/revoke-others` signs out every other session. Settings shows the session list with per-session and bulk sign-out.
- **Showcase moderation**: `showcase.hidden_at` / `hidden_reason`; hidden stories disappear from public listings while their owner still sees them flagged `hidden: true`. `POST /api/showcase/:id/report` (`{ reason }`, 1–300 chars, optional session, `10 / hour / IP` rate limit, idempotent per reporter while a report is open; official examples cannot be reported) and `POST /api/showcase/:id/moderate` (`x-moderation-token` compared in constant time to `MODERATION_TOKEN`, actions `hide`, `unhide`, `dismiss_reports`; `503 moderation_unconfigured` when unset, `401 invalid_moderation_token` when wrong). Reports resolve as `hidden` or `dismissed`. The gallery gained a Report form and a hidden banner.
- **Content-Security-Policy**: `src/lib/security-headers.ts` defines one static policy (`default-src 'self'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`, `object-src 'none'`, `script-src 'self' 'unsafe-inline'`, `style-src 'self' 'unsafe-inline'`, `img-src 'self' data: blob:`, `font-src 'self'`, `connect-src 'self'`, `manifest-src 'self'`, `media-src 'self'`, `worker-src 'self' blob:`) sent by `src/proxy.ts` and mirrored verbatim in `deploy/Caddyfile`. Development adds `'unsafe-eval'` and websocket sources for React refresh/HMR; a test asserts Caddyfile parity.
- **Schema v3** (`src/lib/db.ts`, migration `two_factor_sessions_moderation`): `users.totp_secret` / `totp_enabled_at` / `totp_last_step`, `sessions.session_id` / `user_agent`, `showcase.hidden_at` / `hidden_reason`, plus `user_recovery_codes` and `showcase_reports` tables and indexes. Existing v2 databases upgrade in one transaction with session ids backfilled; v1 databases migrate straight to v3 inside the same legacy transaction. Migration history now records both versions `2` and `3`.
- **Environment**: optional `TOTP_ENCRYPTION_KEY` and `MODERATION_TOKEN` documented in `deploy/.env.example`, `docs/deployment.md` and `deploy/README.md`.
- **Docs**: new `docs/decisions/0016-static-csp.md` and `docs/decisions/0017-two-factor-sessions-and-moderation.md`; `docs/auth.md`, `docs/security.md`, `docs/database.md`, `docs/rate-limits.md`, `docs/http-api.md`, `docs/features.md`, `docs/roadmap.md`, `/docs/errors` and `/docs/rate-limits` updated.

### Changed

- `createSession` records the sanitized `User-Agent` and returns the public session id; login and signup pass the request's user agent.
- Account deletion also clears the account's `totp_fail:<userId>` bucket, and `deleteAccount` / `verifyAccountPassword` share the password-attempt budget helper.
- `AUTH_LIMITS.totpFailuresPerUser` (`5 / 15 min`) and `MODERATION_LIMITS.showcaseReportsPerIp` (`10 / hour`) added to `src/lib/rate-limit.ts`.
- Route policy table gains `account_2fa_*`, `account_sessions*`, `showcase_report` and `showcase_moderate` entries (`8 KB` body cap, `revoke-others` matched before `sessions/:id`).
- `ShowcaseItem` now carries `hidden`; `GET /api/showcase` filters hidden stories for everyone except their owner.

### Verified

- `npm test` (147/147, including RFC 6238 vectors, encryption round-trips, replay/failure-budget/recovery-code flows, session revocation, moderation hooks and Caddyfile CSP parity), `npx tsc --noEmit`, `npm run lint` and `npm run build` pass.

## 0.4.0 — 2026-12-24

Production hardening: an edge proxy for request identity, security headers and API guards; a normalised schema v2 with a transactional migration from v1; atomic sliding-window rate limits with credential abuse budgets; and lazy maintenance cleanup.

### Added

- **Edge proxy** (`src/proxy.ts`): runs on every page and API request except Next assets. It mints a server-generated `req_<24 hex>` request id, forwards it to handlers, sets baseline security headers (plus HSTS over HTTPS) and applies a shared route policy (`src/lib/route-policy.ts`): JSON `404 not_found` for unknown `/api/*` and `/v1/*` paths, JSON `405 method_not_allowed` with `Allow` for unsupported methods (`HEAD` implied by `GET`), central `204` CORS preflight for `/v1/*` and `/api/repo`, `411 length_required` for chunked bodies, `400 invalid_content_length` for malformed lengths, `413 payload_too_large` per route (8 KB account/keys, 16 KB showcase, 32 KB auth/generations/playground/demo, 64 KB tokenize), and `415 unsupported_media_type` for non-empty bodies without a JSON `Content-Type`. `experimental.proxyClientMaxBodySize` is 128 KB.
- **Schema v2** (`src/lib/db.ts`): `schema_migrations`, `log_sources`, reserved `official` user (random discarded scrypt hash, undeletable), foreign keys with cascade/set-null actions, `CHECK` constraints, typed showcase parameters (`max_new_tokens`, `temperature`, `top_k` replacing `params_json`), `key_name`/`key_prefix` snapshots on `request_logs`, WAL + `busy_timeout = 5000`, and the new `rate_limit_events` table.
- **Transactional v1 → v2 migration**: renames legacy tables, creates v2, repairs and copies valid rows (email/name/prefix/status/token/latency clamping, unknown sources to `demo`, orphan user to anonymous, dangling keys to `NULL` with snapshot copy, showcase `params_json` parsing/clamping, skipping blank or orphaned showcase rows), drops legacy tables, runs `PRAGMA foreign_key_check` and records the migration; any failure rolls back leaving v1 intact.
- **Atomic rate limiting** (`src/lib/rate-limit.ts`): sliding-window slots are reserved with one conditional `INSERT ... SELECT ... WHERE count < limit` into `rate_limit_events`, so concurrent requests cannot overshoot. Multi-bucket admission shares an `event_id` and releases earlier buckets if a later one is full. `remaining` already excludes the admitted request. New per-key tokenize bucket (`LIMITS.tokenizePerMinute = 120`, separate from generation quota).
- **Credential abuse budgets** in `AUTH_LIMITS`: failed sign-ins per IP (30 / 15 min) and per email (10 / 15 min), sign-ups per IP (5 / hour), wrong current password per account (5 / 15 min). Buckets use salted, scoped SHA-256 hashes of IPs and emails, never raw values. Sign-in checks budgets before scrypt verification; success clears the account failure budget.
- **Maintenance** (`src/lib/maintenance.ts`): throttled lazy cleanup (once per 5 minutes per process) of expired `rate_limit_events`, expired sessions and `request_logs` older than 180 days.
- **Docs**: new `docs/database.md`, `docs/rate-limits.md`, `docs/security.md` and `docs/architecture.md` content covering schema v2, migration, atomic limits, abuse budgets, the proxy and maintenance; `/docs/rate-limits`, `/docs/errors` and README updated with the new limits and edge error codes.

### Changed

- **Keys** (`src/lib/keys.ts`): the 10-active-key cap is enforced inside the `INSERT ... SELECT ... WHERE`, rotation is a compare-and-swap on the previous `key_hash` (`409 key_conflict` on a concurrent change), and a second revoke re-reads the first timestamp.
- **Showcase** (`src/lib/showcase.ts`, `src/lib/showcase-params.ts`): typed parameter columns, shared param parsing/clamping, code-point text truncation and an atomic publish-cap insert.
- **Auth** (`src/lib/auth.ts`): expired sessions are deleted on sight and pruned on session creation; password changes update the hash and delete other sessions in one batch; account deletion removes the account's rate-limit buckets plus the user row in one batch (cascades clean up sessions, keys, logs and showcase) and refuses the reserved `official` account.
- **Usage** (`src/lib/usage.ts`): request logs store key name/prefix snapshots; usage and export read `COALESCE(live key, snapshot)` so deleting a key preserves its name instead of showing a placeholder; 429 rows remain excluded from every usage view.
- **Routes**: generation, playground, demo, tokenize, login, signup and account routes use the new limiters and snapshot fields; `readJsonBody` returns `415 unsupported_media_type` for non-JSON bodies; CORS preflight advertises `GET, HEAD, POST, OPTIONS`.
- **Dashboard**: usage and overview views treat snapshot key names as a real key label when `key_id` is null.

### Fixed

- Rate-limit admission could overshoot under concurrent requests and the `x-ratelimit-remaining-requests` header was off by one (it subtracted the current request a second time).
- Rejected requests no longer reserve or extend any rate-limit window.
- Deleting a key no longer makes its request history show a generic **Deleted key** label.

### Verified

- `npm test` (128/128), `npx tsc --noEmit`, `npm run lint` and `npm run build` pass; `next start` smoke checks confirm request ids, security headers, JSON 404/405, CORS preflight, 411, 413 and 415 responses.

## 0.3.3 — 2026-12-23

Ground support: the passing Dependabot updates adopted into `main`, Actions on checkout/setup-node v7 and an extra Uptime trigger so probe edits are tested on push.

### Changed

- **Dependencies**: `tailwindcss` and `@tailwindcss/turbopack` 4.3.3 → 4.3.5; `@types/node` `^20` → `^26` (26.6.12).
- **GitHub Actions**: `actions/checkout` and `actions/setup-node` v4 → v7 in the CI, Deploy and Uptime workflows (Dependabot PRs #2, #3 and #5).
- **Uptime workflow**: also runs on pushes to `main` that change `.github/workflows/uptime.yml` or `scripts/smoke.mjs`, so probe edits are verified immediately; the hourly schedule at :17 is unchanged.

### Deferred

- Dependabot PR #4 (TypeScript 7.1.2) fails the CI typecheck and #1 (`node:26-bookworm-slim` Docker base) is a runtime major left for a planned upgrade; both stay open.

### Verified

- `npm test` (89/89), `npx tsc --noEmit`, `npm run lint` and `npm run build` pass; the CI and Uptime runs on the release push succeed.

## 0.3.2 — 2026-12-23

Clear signal: accessibility fixes across the site, a branded 404 page, a step-by-step training guide, Caddy security headers, version-tagged deploys and README badges now that the platform repository is public.

### Added

- **Training guide** at `/docs/training` ("Train it yourself"): a step-by-step tutorial from the public `MoghalPathan/QrioSera` repository covering the virtual environment and requirements, `python -m qriosera.data`, `scripts/train.py --out checkpoints --max_iters 5000`, CLI generation, `uvicorn serve.app:app`, the raw `/health` and `/generate` endpoints, using the Hugging Face checkpoint and pointing the platform at a local server with `QRIOSERA_UPSTREAM_URL`. Linked from the docs sidebar, command palette, docs index, model card, `/model`, sitemap and README.
- **Branded 404 page** (`src/app/not-found.tsx`): header, `<main>` landmark, footer and links back to home, docs and Mission Control for unknown routes.
- **Security headers** in `deploy/Caddyfile`: `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera, microphone, geolocation, payment and USB off), `Cross-Origin-Opener-Policy: same-origin` and the `Server` header removed, applied on every route of both backends.
- **Version-tagged deploys**: `deploy/remote.sh` accepts an optional `DEPLOY_TAG`, and both `deploy.ps1` and the Deploy workflow now tag each new image as `qriosera-platform:v<package.json version>` in addition to `:latest` and the rollback tag `:previous`. `deploy/README.md` documents listing, rolling back to and pruning version tags.
- **README badges** for CI, Uptime, Deploy, license and the live site, plus links to the public platform and training repositories.

### Changed

- **Accessibility**: `--color-muted-2` was lightened from `#5c616c` to `#7a808c` and low-opacity white text on dark surfaces was raised so small labels meet WCAG AA contrast; scrollable code blocks and the request-log table are keyboard-focusable with accessible labels; footer column headings are now `h2` after the page `h1`; the docs training guide joins the sitemap.
- README and `docs/features.md` counts updated for nine documentation pages and 24 command-palette destinations.

### Verified

- `npm test`, `npx tsc --noEmit`, `npm run lint` and `npm run build` pass.
- `axe-core` audit of the public pages reports no remaining violations.

## 0.3.1 — 2026-12-23

Flight operations: daily verified backups, a local and public health watchdog, SSH/firewall hardening and swap on the model host, a manual GitHub Actions deploy workflow, six official Showcase examples and repository housekeeping.

### Added

- **Host baseline** (`deploy/host/provision.sh`): idempotent root setup adding a 1 GB `/swapfile` (`vm.swappiness=20`), `sqlite3`, `fail2ban`, `ufw` and `python3-systemd`; installing the backup and watchdog scripts under `/opt/qriosera-platform/bin` and their systemd units; applying an sshd hardening drop-in (no root or password login, `MaxAuthTries 3`, X11 forwarding off, idle timeout); a systemd-backed fail2ban jail for `sshd`; and UFW allowing only 22/tcp, 80/tcp, 443/tcp and 443/udp. The existing DuckDNS cron updater is documented and left in place.
- **Daily database backups** (`deploy/host/backup-db.sh`, `qriosera-backup.timer`): run at 03:15 with a random delay, use SQLite's online `.backup`, verify with `PRAGMA integrity_check`, gzip the copy and keep 14 days in `/opt/qriosera-platform/backups/`. Restore and rollback steps are in `deploy/README.md`.
- **Health watchdog** (`deploy/host/health-watch.sh`, `qriosera-health.timer`): every two minutes probes the platform and model over loopback and public HTTPS, logs state transitions to the journal, exits non-zero when down and optionally posts transitions to `ALERT_WEBHOOK_URL` or pings a dead-man's-switch `PING_URL` from `/opt/qriosera-platform/monitor.env`.
- **Production smoke probe** (`scripts/smoke.mjs`, `npm run smoke`): nine checks covering both health endpoints, `/api/status`, `/v1/openapi.json` version, `/model`, `/docs`, `sitemap.xml`, `robots.txt` and the PNG share card. The hourly `Uptime` GitHub Actions workflow runs it without touching the host.
- **Manual Deploy workflow** (`.github/workflows/deploy.yml`): `workflow_dispatch` release job that runs `npm ci` and `npm test`, builds the `linux/amd64` image, uploads it with the compose file, env template and shared `deploy/remote.sh`, restarts the platform and retries `npm run smoke` until production answers. Required repository secrets are documented in `deploy/README.md`.
- **Official Showcase examples**: items with `user_id = "official"` and author `QrioSera` now carry `official: true`, show an **Official example** badge on `/showcase` and the landing featured strip, and cannot be deleted through the owner-only route. `scripts/seed-showcase.ts` (`npm run seed:showcase`) generates six starter stories through the live model, recounts tokens and prints idempotent `INSERT OR IGNORE` SQL with fixed `pub_official_*` ids.
- **Repository housekeeping**: `.gitattributes` (LF for scripts/docs/units, CRLF for PowerShell, binary guards), `.editorconfig`, `.nvmrc` (Node 24), weekly Dependabot updates for npm/Actions/Docker, a feature-request issue form, a private vulnerability reporting link and an updated PR template.

### Changed

- `deploy/deploy.ps1` now uploads and runs `deploy/remote.sh` (extracted host-side load, compose restart, rollback tagging and prune) so local and GitHub Actions deploys behave identically.
- Platform container logs use Docker's `json-file` driver capped at three 10 MB files, and the seed script retries transient network errors while fetching stories.
- `deploy/README.md` is now a full operations runbook (host layout, first deploy, swap, backups and restore, watchdog alerts, SSH/firewall, DuckDNS, optional `GITHUB_TOKEN`, rollback, troubleshooting). `docs/deployment.md`, `docs/observability.md`, `docs/roadmap.md`, `docs/features.md`, `docs/testing.md`, `README.md` and `CONTRIBUTING.md` reflect the new operations and Showcase behavior.

### Fixed

- Added a multi-size `src/app/favicon.ico` matching the SVG mark so browsers that request `/favicon.ico` directly (for example on `/v1/openapi.json` or an error page) get an icon instead of a 404.

### Verified

- `npm test` (including the new `tests/showcase.test.ts`), `npx tsc --noEmit`, `npm run lint` and `npm run build` pass.
- `npm run seed:showcase` produced six stories from the live model as idempotent SQL.

## 0.3.0 — 2026-12-23

Production flight: the platform now runs at qriosera.duckdns.org next to the model server, reads the training repository live, publishes an OpenAPI spec and ships with an automated test suite.

### Added

- **Production host** at `https://qriosera.duckdns.org`: Caddy routes `/generate` and `/health` to the QrioSera-1 FastAPI container and everything else to the platform container, so the existing model API keeps its contract. The platform reaches the model over loopback.
- **OpenAPI 3.1** at `GET /v1/openapi.json`, generated in `src/lib/openapi.ts` from the same constants the routes validate against and the package version.
- **Model page** at `/model` and `GET /api/repo`: cached snapshot of `MoghalPathan/QrioSera` (overview, recent commits, root tree). When GitHub is unreachable or rate-limited the API returns `live: false` with empty collections and the page keeps the static model facts.
- **Repository activity panels** on `/changelog` for both the training repo and this platform repo.
- **Automated tests** (`npm test`, Node's built-in test runner via `tsx`): gateway parameter validation and upstream error mapping (`502`/`503`/`504`), key creation/rotation/revocation, sliding-window rate limits and usage aggregation, GitHub fallbacks, the OpenAPI builder, and route handlers including the `/api/health` vs `/health` split. CI runs them before the build.
- `sitemap.xml`, `robots.txt` and a generated Open Graph image.

### Changed

- The platform liveness probe is `GET /api/health`; on the public hostname `GET /health` belongs to the model server. In-app docs, the docs sidebar and README now reflect that and link the OpenAPI spec.
- `next.config.ts` only enables `output: "standalone"` when `NEXT_OUTPUT=standalone` (set by the `Dockerfile`), so `next build && next start` works locally and in CI without warnings.
- `deploy/deploy.ps1` tags the previously live image as `qriosera-platform:previous` on the host before loading the new image, matching the rollback runbook.
- Deployment docs identify qriosera.duckdns.org as the supported target; untested Vercel instructions were removed.

### Verified

- `npm test`, `npx tsc --noEmit`, `npm run lint` and `npm run build` pass.
- Live checks at qriosera.duckdns.org: platform pages, `/api/health`, `/health`, `/api/repo`, `/v1/openapi.json` and a full signup → key → generation → usage → CSV export flow.
- Degraded paths: model server unreachable and busy return the documented `502`/`503` errors; GitHub failures degrade to `live: false` and static fallbacks.

## 0.2.0 — 2026-12-16

Mission Control: a full SpaceX-inspired redesign plus showcase publishing, key rotation, account settings, CSV export and a command palette.

### Added

- **Mission Control** at `/status`: live service checks, a real health probe of the QrioSera-1 inference server, aggregate usage telemetry (counts only, 429s excluded) and the published limits, refreshed every 30 seconds. `GET /api/status` gains an additive `stats` object; all existing fields are unchanged.
- **Showcase** at `/showcase`: opt-in gallery of successful playground runs. Authors publish from the result panel with an optional title; cards show prompt, continuation, sampling settings, token counts and author, and only the owner can remove a story (`GET/POST /api/showcase`, `DELETE /api/showcase/:id`, 25 stories per account).
- **Key rotation**: `POST /api/keys/:id/rotate` issues a new 192-bit secret for the same key id and shows it once. The old secret stops authenticating immediately; revoked keys cannot be rotated.
- **Account settings** at `/dashboard/settings`: change display name, change password (verifies the current one and signs out every other session) or delete the account and its keys, logs, sessions and showcase stories after password confirmation (`PATCH /api/account`, `DELETE /api/account`).
- **Usage CSV export**: `GET /api/usage/export?days=7|14|30|90` downloads up to 5,000 request-log rows for the signed-in account with the same 429 exclusion as the usage page; free-text cells are quoted and spreadsheet-formula prefixes neutralised.
- **Changelog** at `/changelog`: plain-language release notes.
- **Command palette** (⌘K / Ctrl+K, or the header and docs search buttons): keyboard navigation across docs, platform pages, console screens and account pages.

### Changed

- New brand system: a custom QRIOSERA wordmark and emblem, matching favicon, and a dark flight-deck look — full-bleed hero with starfield/rings/horizon visuals, numbered uppercase section labels, hairline borders, monochrome primary buttons and 2px corners.
- Typography moved to self-hosted Fontsource faces: Barlow for UI, Barlow Condensed for display headlines, JetBrains Mono for code and telemetry. `next/font/google` was removed, so builds no longer fetch fonts.
- Landing page rebuilt around the redesign with Mission Control, Showcase and Changelog entry points.
- Docs prose, code blocks, code tabs, tables, auth screens, playground, dashboard shell, key manager and usage chart restyled for the dark theme.
- Usage chart axis ticks now round to even integer steps so labels never repeat; usage page supports 90-day windows.

### Unchanged

- All `/v1` API contracts and error envelope: `POST /v1/generations`, `POST /v1/tokenize`, `GET /v1/models`.
- Limits: 20 requests per minute per key, 2,000 per rolling 24 hours per account, 6 demo tries per 5 minutes per hashed IP.
- 429 responses remain excluded from rate-limit windows and every usage view, and the public demo still never stores prompts.
- API secrets are stored only as SHA-256 hashes and shown once; upstream URLs are never exposed to clients.

### Verified

- Browser checks across desktop (1440×900) and mobile (390×844) sizes.
- `tsc --noEmit`, ESLint and `next build` pass.

## 0.1.0 — 2026-12-14

First complete beta of the QrioSera Platform.

### Added

- Landing page with a real, per-IP rate-limited live demo.
- Eight documentation pages driven by the same limits as the API.
- Email/password accounts, scrypt hashing and opaque sessions.
- API key creation with one-time reveal, revoke and delete.
- Dashboard overview, usage charts, per-key breakdown and request log.
- Playground with presets, sampling controls, key attribution and history.
- `POST /v1/generations`, `POST /v1/tokenize`, `GET /v1/models`.
- `/health` and `/api/status` for liveness and upstream reachability.
- TypeScript byte-level BPE tokenizer verified against Python vectors.

### Verified

- Browser checks at desktop and mobile sizes.
- `tsc --noEmit`, ESLint and `next build` pass.

### Known gaps

- No password reset, email verification, teams or billing.
- No streaming responses yet.
- Production persistence requires a mounted volume / configured database.
