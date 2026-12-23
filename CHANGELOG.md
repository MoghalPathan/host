# Changelog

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
