# Changelog

## 0.2.0 — 2026-12-22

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

- 157 HTTP contract checks for v0.1 + 117 checks for v0.2 endpoints.
- Browser checks across desktop (1440×900) and mobile (390×844) sizes.
- `tsc --noEmit`, ESLint and `next build` pass.

## 0.1.0 — 2026-12-22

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

- 157 HTTP contract checks.
- 161 browser checks at desktop and mobile sizes.
- `tsc --noEmit`, ESLint and `next build` pass.

### Known gaps

- No password reset, email verification, teams or billing.
- No streaming responses yet.
- Turso must be configured for durable production storage.
