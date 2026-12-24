# QrioSera Platform

[![CI](https://github.com/MoghalPathan/host/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/MoghalPathan/host/actions/workflows/ci.yml)
[![Uptime](https://github.com/MoghalPathan/host/actions/workflows/uptime.yml/badge.svg?branch=main)](https://github.com/MoghalPathan/host/actions/workflows/uptime.yml)
[![Deploy](https://github.com/MoghalPathan/host/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/MoghalPathan/host/actions/workflows/deploy.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Live](https://img.shields.io/badge/live-qriosera.duckdns.org-brightgreen.svg)](https://qriosera.duckdns.org)

The developer platform for **QrioSera-1** — a 29.4M-parameter GPT-style story model trained from scratch on 500,000 TinyStories. It gives the model an OpenAI-Platform-style front door: accounts, API keys, a live playground, real usage logs, reference docs, and a public HTTP API anyone can call with a key — wrapped in a dark, SpaceX-inspired flight-deck interface with a Mission Control status board, an opt-in Showcase gallery and a ⌘K command palette.

- **Live site:** [qriosera.duckdns.org](https://qriosera.duckdns.org)
- **Model repo:** [MoghalPathan/QrioSera](https://github.com/MoghalPathan/QrioSera) (Apache-2.0) — train it yourself with the [training guide](https://qriosera.duckdns.org/docs/training)
- **Platform repo:** [MoghalPathan/host](https://github.com/MoghalPathan/host) (Apache-2.0) — this repository, public with issues and CI
- **Weights:** [MoghalPathan/QrioSera-1](https://huggingface.co/MoghalPathan/QrioSera-1)
- **Portfolio:** [navedkorabu.vercel.app](https://navedkorabu.vercel.app/)

> Free public beta. The platform is real, runnable software: every page talks to real route handlers backed by libSQL, and generations are proxied to the live QrioSera-1 inference server. There are no mocked responses.

## What's included

- **Landing page + live demo** — full-bleed hero and a real live demo capped at 6 tries per 5 minutes per hashed IP, plus numbered sections for capabilities, API, model card, pricing and FAQ.
- **Mission Control** (`/status`) — live platform checks, a real health probe of the QrioSera-1 inference server, aggregate usage telemetry (counts only, 429s excluded) and published limits, with 30-second auto-refresh.
- **Showcase** (`/showcase`) — official starter examples marked as such, plus an opt-in gallery of playground runs that authors choose to publish. Stories show the prompt, continuation, sampling settings, token counts and author name; only the owner can remove a community story. Visitors can report community stories, and an operator token enables hide/unhide/dismiss moderation hooks; hidden stories disappear from public listings but stay visible (flagged) to their owner. `npm run seed:showcase` generates the official examples from the live model as idempotent SQL.
- **Changelog** (`/changelog`) — plain-language release notes for what actually shipped.
- **Command palette** — ⌘K / Ctrl+K (or the header and docs search buttons) to jump across docs, platform pages, console screens and account pages; arrow keys + Enter.
- **Model & repository** (`/model`) — what QrioSera-1 is, and a live snapshot of the `MoghalPathan/QrioSera` training repository (overview, recent commits, root tree) from `/api/repo`, with a static fallback when GitHub is unreachable.
- **Docs** — nine pages covering authentication, generations, tokenize, models, rate limits, errors, Python/Node/browser/curl examples and a step-by-step training guide (`/docs/training`), plus an OpenAPI 3.1 spec at `/v1/openapi.json`. The parameter tables, limits and base URLs are driven by the same source of truth as the running API.
- **Auth** — email/password sign-up and sign-in with scrypt hashing, opaque server-side sessions (SHA-256 at rest, public session ids and sanitized device labels) and a 30-day `httpOnly` cookie. Optional TOTP two-factor authentication (RFC 6238, replay-guarded, secret encrypted at rest with AES-256-GCM) with ten one-time recovery codes; login becomes a two-step password + code flow.
- **Dashboard** — overview, API keys (create with one-time reveal, rotate, revoke, delete; max 10 active), usage charts (7/14/30/90 days, requests or tokens, failed-request markers), per-key breakdown, a recent-requests log and CSV export.
- **Account settings** (`/dashboard/settings`) — change your display name, change your password (signs out every other session), turn two-factor authentication on or off (QR code, manual key, recovery codes), review active sessions and revoke one or all others, or permanently delete the account and its data after password confirmation.
- **Playground** — session-authenticated generation with starter prompts, `max_new_tokens` / `temperature` / `top_k` sliders, API-key attribution, session history, copy buttons, keyboard shortcut (`Ctrl/Cmd + Enter`) and one-click publishing to the Showcase.
- **Public HTTP API** — key-authenticated generation and tokenization, plus a public model catalog and health/status endpoints.

## Tech stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16.5 (App Router, route handlers, Turbopack) |
| UI | React 19, Tailwind CSS v4, self-hosted Barlow (UI) / Barlow Condensed (display) / JetBrains Mono (code & telemetry) via Fontsource, lucide-react |
| Persistence | libSQL (`@libsql/client`) — SQLite file locally, Turso in production |
| Tokenizer | Pure TypeScript byte-level BPE port, verified against the Python tokenizer |
| Language | TypeScript (strict) |

## Quick start

Requires Node.js 20+ (developed on Node 24).

```bash
npm install
npm run dev
```

Open <http://localhost:3000>, create a free account, create an API key under **Dashboard → API keys**, and copy the one-time secret. The SQLite database is created automatically at `.data/qriosera.db` on first use.

```bash
npm run build && npm run start   # production build (standard Next server)
npm test                         # unit + route integration tests (node:test via tsx)
npm run lint                     # eslint
npx tsc --noEmit                 # type-check
npm run smoke                    # probe the live production site end to end
```

Docker sets `NEXT_OUTPUT=standalone` so the production image runs `.next/standalone/server.js`;
a regular `next build` keeps the standard server, which is what `npm run start` expects. See
[`docs/testing.md`](docs/testing.md) for what the test suite covers.

## Environment variables

All variables are optional for local development; see `.env.example`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | request origin, fallback `https://qriosera.duckdns.org` | Canonical/OG metadata and the base URL displayed in docs and dashboard code samples |
| `QRIOSERA_UPSTREAM_URL` | `https://qriosera.duckdns.org` | Upstream inference server the gateway calls (`/generate`, `/health`) |
| `TURSO_DATABASE_URL` (alias `LIBSQL_URL`) | local `.data/qriosera.db` | Hosted libSQL database URL for production |
| `TURSO_AUTH_TOKEN` (alias `LIBSQL_AUTH_TOKEN`) | — | Token for the hosted database |
| `DEMO_RATE_SALT` / `SESSION_SECRET` | built-in dev salt | Salt for hashing demo visitor IPs; fallback key material for TOTP secret encryption |
| `TOTP_ENCRYPTION_KEY` | falls back to `DEMO_RATE_SALT` | Preferred key material for encrypting stored TOTP secrets at rest (`openssl rand -hex 32`) |
| `MODERATION_TOKEN` | unset | Enables `POST /api/showcase/:id/moderate` via the `x-moderation-token` header |

**Persistence:** without a hosted database URL, local runs use `.data/qriosera.db`. On Vercel without Turso configured, the app falls back to `/tmp/qriosera.db` — fine for a smoke test, but ephemeral; configure Turso for durable accounts, keys and logs.

## Public API

Base URL: `NEXT_PUBLIC_SITE_URL` (or the origin you deployed to). All `/v1` endpoints send permissive CORS headers so browser apps can call them with a key.

| Method & path | Auth | Description |
| --- | --- | --- |
| `POST /v1/generations` | `Authorization: Bearer qs_live_…` | Continue a story prompt. Returns the **continuation** plus usage. |
| `POST /v1/tokenize` | Bearer key | Tokenize text with the model's exact byte-level BPE tokenizer. 120 requests/min per key (separate bucket); not logged. |
| `GET /v1/models` | Public | Model catalog entry and capabilities. |
| `GET /v1/openapi.json` | Public | OpenAPI 3.1 description generated from the same constants the routes enforce. |
| `GET /api/health` | Public | Platform liveness probe. |
| `GET /api/status` | Public | Platform + live upstream health, latency, published limits and aggregate usage `stats` (counts only, 429s excluded). |
| `GET /api/repo` | Public | Cached snapshot of the `MoghalPathan/QrioSera` training repository; `live: false` when GitHub is unavailable. |

On the public hostname `https://qriosera.duckdns.org`, `GET /health` belongs to the QrioSera-1
inference server and returns its status and parameter count; the platform's probe is `/api/health`.

Dashboard, console and showcase endpoints:

| Method & path | Auth | Description |
| --- | --- | --- |
| `POST /api/auth/signup`, `/login`, `/logout`; `GET /api/auth/me` | Cookie | Account sessions (`qs_session`, `httpOnly`). |
| `GET/POST /api/keys`, `POST /api/keys/:id/revoke`, `POST /api/keys/:id/rotate`, `DELETE /api/keys/:id` | Cookie | Manage API keys. Rotate issues a new secret for the same key id and returns it once; the old secret stops working immediately. |
| `GET /api/usage?days=7\|14\|30\|90` | Cookie | Totals, per-key breakdown and recent logs. |
| `GET /api/usage/export?days=7\|14\|30\|90` | Cookie | Request-log CSV (max 5,000 rows, 429s and demo rows excluded, formula-injection protected). |
| `PATCH /api/account` | Cookie | `{ "action": "profile", "name" }` or `{ "action": "password", "current_password", "new_password" }`. |
| `DELETE /api/account` | Cookie | Permanently deletes the account and its keys, logs, sessions, recovery codes and showcase stories; body `{ "password" }`. |
| `GET /api/account/sessions`, `DELETE /api/account/sessions/:id`, `POST /api/account/sessions/revoke-others` | Cookie | List active sessions, revoke one (clears the cookie when it is the current one), or sign out every other session. |
| `POST /api/account/2fa/setup`, `/confirm`, `/disable`, `/recovery-codes` | Cookie + password/code | Enroll TOTP (returns secret, otpauth URI and QR PNG data URL), confirm and get ten one-time recovery codes, disable 2FA, or rotate recovery codes. |
| `GET /api/showcase` | Public | Published showcase stories, newest first; hidden stories are omitted except to their owner (`hidden: true`). |
| `POST /api/showcase` | Cookie | Publish a successful playground run (`title`, `prompt`, `continuation`, `params`). |
| `DELETE /api/showcase/:id` | Cookie | Remove your own showcase story. |
| `POST /api/showcase/:id/report` | Public (optional cookie) | Report a community story (`{ "reason" }`); 10/hour/IP, de-duplicated per reporter, official examples cannot be reported. |
| `POST /api/showcase/:id/moderate` | `x-moderation-token` | Operator hook: `{ "action": "hide" \| "unhide" \| "dismiss_reports", "reason"? }`. |

`/api/auth/*` and `/api/demo` use cookie sessions or the per-IP demo limiter; the cookie-authenticated routes return `401 not_authenticated` when signed out. `/api/demo` never stores prompts. `POST /api/auth/login` answers `200 { "two_factor_required": true }` (no cookie) for a 2FA-enabled account until the request repeats with `code`.

### Generate a story

```bash
curl "$BASE_URL/v1/generations" \
  -H "Authorization: Bearer $QRIOSERA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "Once upon a time, a little robot named Pip",
    "max_new_tokens": 200,
    "temperature": 0.8,
    "top_k": 40
  }'
```

```json
{
  "id": "gen_…",
  "object": "generation",
  "model": "qriosera-1",
  "created": 1766400000000,
  "prompt": "Once upon a time, a little robot named Pip",
  "text": " lived in a big, shiny city. …",
  "finish_reason": "eos",
  "usage": { "prompt_tokens": 10, "completion_tokens": 32, "total_tokens": 42 },
  "latency_ms": 1840
}
```

Response headers include `x-ratelimit-limit-requests`, `x-ratelimit-remaining-requests`, `x-ratelimit-reset-requests` and `x-request-id`. `finish_reason` is `"eos"` when the model stopped on its own, `"length"` when it hit `max_new_tokens`.

The edge proxy (`src/proxy.ts`) answers unknown `/api/*` and `/v1/*` paths with JSON `404`, unsupported methods with JSON `405` + `Allow`, chunked bodies with `411`, oversized bodies with `413` and non-empty bodies without a JSON `Content-Type` with `415`. Every response carries a server-generated `x-request-id` (`req_…`, or the generation id `gen_…`) and baseline security headers.

### Tokenize

```bash
curl "$BASE_URL/v1/tokenize" \
  -H "Authorization: Bearer $QRIOSERA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"text": "Once upon a time, a little robot named Pip"}'
```

Returns `{ object: "token_list", model, count, ids, tokens }`. The tokenizer is a faithful TypeScript port of the Python byte-level BPE tokenizer (`vocab` 8,000 tokens, 7,742 merges) and runs in-process.

### Errors

Every error uses one shape and a stable `code`:

```json
{ "error": { "type": "invalid_request_error", "code": "invalid_value", "message": "max_new_tokens must be between 1 and 300 (got 301).", "param": "max_new_tokens" } }
```

Full status-code and error-code tables live in the app at `/docs/errors`; rate-limit behavior is documented at `/docs/rate-limits`.

## Limits, validation and usage accounting

| Limit | Value |
| --- | --- |
| Generation requests | 20 per minute per API key (Playground without a key: per account) |
| Account quota | 2,000 requests per rolling 24 hours, shared across keys, API and Playground |
| Tokenize requests | 120 per minute per API key (separate bucket, no generation quota) |
| Public landing demo | 6 requests per rolling 5 minutes per hashed IP |
| Sign-in failures | 30 per 15 minutes per IP, 10 per 15 minutes per email |
| Sign-ups | 5 per hour per IP |
| Wrong current password | 5 per 15 minutes per account |

All request limits are enforced atomically as sliding-window reservations in `rate_limit_events`, so concurrent requests cannot overshoot them and rejected requests never extend their own window. Failure budgets for sign-in, sign-up and password checks use the same table with salted, scoped hashes of IPs and emails.
| Active API keys | 10 per account (revoked keys don't count) |
| Showcase stories | 25 per account (title ≤ 70 chars, prompt ≤ 500, continuation ≤ 4,000; published on purpose) |
| Account name | 1–60 characters |
| Prompt | Required, non-whitespace, ≤ 500 characters (demo: ≤ 260) |
| `max_new_tokens` | Integer 1–300, default 200 (demo: 1–80, default 64) |
| `temperature` | 0.1–1.5, default 0.8 |
| `top_k` | Integer 1–200, default 40 |
| Upstream timeout | 100 s (gateway retries once on transient transport errors; timeouts are never retried) |
| Request body | 8 KB account/keys, 16 KB showcase, 32 KB auth/generations/playground/demo, 64 KB tokenize; JSON `Content-Type` and `Content-Length` required |

- API keys have the form `qs_live_` + 32 base64url characters. Only a SHA-256 hash is stored; the dashboard shows `prefix••••last4` after the one-time reveal.
- Every authenticated generation (API or Playground) is written to `request_logs`, including validation errors (`400`) and upstream failures (`502`–`504`).
- Rejected requests never reserve a rate-limit slot, and `429` rows are **excluded from every usage view** (totals, charts, per-key breakdown, recent requests), so retrying after a limit never extends it.
- Rotating a key keeps its id, name and history but replaces the stored hash; the old secret returns `401 invalid_api_key` immediately. Revoked keys cannot be rotated (`400 key_revoked`); a concurrent change returns `409 key_conflict`.
- Deleting a revoked key keeps its historical requests in totals and recent logs: the foreign key nulls `key_id` while the stored `key_name`/`key_prefix` snapshot preserves the key's label.
- Showcase stories are opt-in copies of generated runs; they store the author name snapshot and typed sampling parameters, and are removed with the account or by their owner. Official examples are owned by the reserved `official` account. The public demo never stores prompts.
- Deleting an account removes its rate-limit buckets plus its users row, and foreign-key cascades remove its sessions, API keys, request logs and showcase stories; the email becomes available again.
- Expired rate-limit events, sessions and request logs older than 180 days are cleaned up lazily every five minutes (`src/lib/maintenance.ts`).
- Playground requests use the selected owned active key, or the newest active key when none is selected, or are attributed to the account (`No key`) when none exists.

## Project structure

```
src/
  app/
    (marketing)/          Landing, Model & training repository (/model), Mission Control
                          (/status), Showcase, Changelog, docs (9 pages), login, signup
    (app)/playground/     Playground page
    dashboard/            Overview, API keys, usage, settings
    api/                  Auth, account, keys (+rotate), usage (+CSV export),
                          showcase, playground, demo, status, repo, health
    v1/                   Public API: generations, tokenize, models, openapi.json
    health/               Liveness probe
    globals.css           SpaceX-inspired dark tokens + component classes
  components/             UI: header/footer, command palette, logo, code blocks,
                          landing demo, auth, playground (publish to showcase),
                          dashboard shell/key manager/usage chart/settings,
                          Mission Control board, showcase gallery, docs
  proxy.ts                Edge proxy: request ids, security headers, CORS preflight,
                          API 404/405 and body framing guards
  lib/
    auth.ts               scrypt passwords, sessions, cookie helpers
    keys.ts               Key creation, hashing, listing, rotate/revoke/delete
    showcase.ts           Opt-in showcase publishing, listing and owner delete
    showcase-params.ts    Shared showcase parameter parsing + clamping
    gateway.ts            Validation, upstream call/retry, health check
    rate-limit.ts         Atomic sliding-window limiters + credential abuse budgets
    maintenance.ts        Throttled cleanup of expired events, sessions and old logs
    route-policy.ts       Method/CORS/body-cap table for every /api and /v1 route
    request-id.ts         Server-side request id generation
    usage.ts              Request logging, usage aggregation, CSV export data
    github.ts             Live QrioSera repository data (cached, degrades gracefully)
    openapi.ts            OpenAPI 3.1 document builder (tested, used by /v1/openapi.json)
    tokenizer.ts + tokenizer/{vocab,merges}.json
    db.ts                 libSQL client + versioned schema, migration and query helpers
    model-info.ts         Single source of truth for model card + limits
tests/
  *.test.ts               Unit + route integration tests (npm test)
deploy/
  docker-compose.yml      Platform container for the model host (host network, /data volume)
  Caddyfile               One hostname: /generate + /health -> model, everything else -> platform
  .env.example            Server-side environment template
  deploy.ps1              Build, ship and restart from Windows
  remote.sh               Shared host-side load, compose restart and rollback tagging
  host/
    provision.sh          Idempotent host setup: swap, backups, watchdog, SSH, fail2ban, UFW
    backup-db.sh          Daily online SQLite backup with integrity check and retention
    health-watch.sh       Two-minute local + public health watchdog
  systemd/                Units and timers for the daily backup and health watchdog
  README.md               Runbook (host baseline, operations, rollback, DuckDNS)
Dockerfile                Multi-stage standalone production image
scripts/
  check-tokenizer.ts      Compare TS tokenizer against Python reference vectors
  import-tokenizer.mjs    Re-import vocab/merges from the model repo
  seed-showcase.ts        Generate official starter stories as idempotent SQL
  smoke.mjs               Production smoke / uptime probe (npm run smoke)
```

The database schema is versioned in `schema_migrations` and applied idempotently on first use (version 2: `log_sources`, `users`, `sessions`, `api_keys`, `request_logs`, `showcase`, `rate_limit_events` with foreign keys, `CHECK` constraints and indexes). An existing v1 database is migrated once in a transaction — repairs and snapshots included — with rollback on failure; there is no separate migration command. See `docs/database.md`.

## Running at qriosera.duckdns.org

Production is a single host: the QrioSera-1 FastAPI container on `127.0.0.1:7860`, Caddy on `:80`/`:443`, and the platform container on `127.0.0.1:3000`. Caddy routes `/generate` and `/health` to the model (keeping the existing public API) and everything else to the platform, so one hostname serves both.

```bash
# on the host
sudo install -d -o ubuntu -g ubuntu /opt/qriosera-platform
cd /opt/qriosera-platform
# docker-compose.yml + .env (see deploy/), then:
sudo docker compose up -d
```

From Windows, `.\deploy\deploy.ps1` builds the `linux/amd64` image, ships it, loads it and restarts the container. The same host-side steps run from the manual **Deploy** GitHub Actions workflow (`workflow_dispatch`) once the repository secrets are set. The full runbook, including the Caddyfile, host baseline, backups and rollback steps, is in [`deploy/README.md`](deploy/README.md).

The platform talks to the model over loopback (`QRIOSERA_UPSTREAM_URL=http://127.0.0.1:7860`) and keeps its SQLite database on the `/data` volume. `/health` is intentionally the model's health endpoint; the platform's own probe is `/api/health`.

`deploy.ps1` tags the previously live image as `qriosera-platform:previous` and the new image as `qriosera-platform:v<package.json version>` before starting the container, so rollback starts a known image with its data volume intact.

Host operations live in [`deploy/host/`](deploy/host/) and are documented in [`deploy/README.md`](deploy/README.md): `provision.sh` adds 1 GB of swap, fail2ban, UFW (only 22/80/443), an SSH hardening drop-in, a two-minute health watchdog and a daily verified SQLite backup with 14-day retention. The watchdog can post transition alerts to a webhook or dead-man's-switch URL from `/opt/qriosera-platform/monitor.env`; `npm run smoke` and the hourly `Uptime` workflow provide an independent external check. The host's existing DuckDNS cron updater keeps the A record pointed at the instance.

```bash
sudo systemctl start qriosera-backup.service     # run a backup now
sudo systemctl list-timers 'qriosera-*'
sudo journalctl -t qriosera-health -n 20 --no-pager
```

### Other environments

qriosera.duckdns.org is the supported and verified target. A plain Node.js host works with `npm run build && npm run start` (standalone output is only enabled when `NEXT_OUTPUT=standalone`, which the Dockerfile sets). Hosts with an ephemeral filesystem need `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` for durable data. Vercel is not a tested target.

## Notes and current limitations

- **Upstream dependency:** generations require the inference server (`https://qriosera.duckdns.org` by default, or the loopback container in production) to be online. If it is unreachable or busy, the gateway returns a documented `502`/`503`/`504` error rather than a fake result. `/api/status` reports live reachability.
- **GitHub integration:** `/model`, `/api/repo` and the changelog activity panel read the public `MoghalPathan/QrioSera` repository through the GitHub API, cached for 30 minutes. Without `GITHUB_TOKEN` the unauthenticated budget is 60 requests/hour; if the API is unavailable the pages fall back to static model facts instead of stale commit data.
- **Model scope:** QrioSera-1 is a small story-continuation model. It writes simple children's stories and is not a general-purpose assistant.
- **Beta friction:** there is no password reset, email verification, email change, billing, or team/org support yet. Accounts and keys are single-user. Changing a password requires the current one and signs out every other session; deleting an account requires the current password and removes all of its data.
- **Rate limiting** uses atomic sliding-window reservations in `rate_limit_events`, enforced per key/account/tokenize key and per salted client IP hash for the demo (`x-forwarded-for` behind a proxy); credential endpoints have their own failure budgets. See `docs/rate-limits.md`.
- **Local dev over HTTP:** the session cookie is marked `Secure` only when the request arrives over HTTPS, so localhost login works out of the box.

## License

Platform code in this repository is provided for the QrioSera project. QrioSera-1 model code and weights are Apache-2.0; TinyStories is used under its own terms.
