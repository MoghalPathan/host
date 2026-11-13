# QrioSera Platform

The developer platform for **QrioSera-1** — a 29.4M-parameter GPT-style story model trained from scratch on 500,000 TinyStories. It gives the model an OpenAI-Platform-style front door: accounts, API keys, a live playground, real usage logs, reference docs, and a public HTTP API anyone can call with a key.

- **Model repo:** [MoghalPathan/QrioSera](https://github.com/MoghalPathan/QrioSera) (Apache-2.0)
- **Weights:** [MoghalPathan/QrioSera-1](https://huggingface.co/MoghalPathan/QrioSera-1)
- **Portfolio:** [navedkorabu.vercel.app](https://navedkorabu.vercel.app/)

> Free public beta. The platform is real, runnable software: every page talks to real route handlers backed by libSQL, and generations are proxied to the live QrioSera-1 inference server. There are no mocked responses.

## What's included

- **Landing page + live demo** — try the model without an account, capped at 6 tries per 5 minutes per hashed IP.
- **Docs** — eight pages covering authentication, generations, tokenize, models, rate limits, errors, and Python/Node/browser/curl examples. The parameter tables, limits and base URLs are driven by the same source of truth as the running API.
- **Auth** — email/password sign-up and sign-in with scrypt hashing, opaque server-side sessions (SHA-256 at rest) and a 30-day `httpOnly` cookie.
- **Dashboard** — overview, API keys (create, one-time reveal, revoke, delete; max 10 active), usage charts (7/14/30 days, requests or tokens, failed-request markers), per-key breakdown and a recent-requests log.
- **Playground** — session-authenticated generation with starter prompts, `max_new_tokens` / `temperature` / `top_k` sliders, API-key attribution, session history, copy buttons and keyboard shortcut (`Ctrl/Cmd + Enter`).
- **Public HTTP API** — key-authenticated generation and tokenization, plus a public model catalog and health/status endpoints.

## Tech stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16.5 (App Router, route handlers, Turbopack) |
| UI | React 19, Tailwind CSS v4, Geist Sans / Serif / Mono, lucide-react |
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
npm run build && npm run start   # production build
npm run lint                     # eslint
npx tsc --noEmit                 # type-check
```

## Environment variables

All variables are optional for local development; see `.env.example`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | request origin, fallback `https://qriosera.vercel.app` | Canonical/OG metadata and the base URL displayed in docs and dashboard code samples |
| `QRIOSERA_UPSTREAM_URL` | `https://qriosera.duckdns.org` | Upstream inference server the gateway calls (`/generate`, `/health`) |
| `TURSO_DATABASE_URL` (alias `LIBSQL_URL`) | local `.data/qriosera.db` | Hosted libSQL database URL for production |
| `TURSO_AUTH_TOKEN` (alias `LIBSQL_AUTH_TOKEN`) | — | Token for the hosted database |
| `DEMO_RATE_SALT` / `SESSION_SECRET` | built-in dev salt | Salt for hashing demo visitor IPs |

**Persistence:** without a hosted database URL, local runs use `.data/qriosera.db`. On Vercel without Turso configured, the app falls back to `/tmp/qriosera.db` — fine for a smoke test, but ephemeral; configure Turso for durable accounts, keys and logs.

## Public API

Base URL: `NEXT_PUBLIC_SITE_URL` (or the origin you deployed to). All `/v1` endpoints send permissive CORS headers so browser apps can call them with a key.

| Method & path | Auth | Description |
| --- | --- | --- |
| `POST /v1/generations` | `Authorization: Bearer qs_live_…` | Continue a story prompt. Returns the **continuation** plus usage. |
| `POST /v1/tokenize` | Bearer key | Tokenize text with the model's exact byte-level BPE tokenizer. Not rate-limited or logged. |
| `GET /v1/models` | Public | Model catalog entry and capabilities. |
| `GET /health` | Public | Platform liveness probe. |
| `GET /api/status` | Public | Platform + live upstream health, latency and limits. |

Dashboard endpoints (`/api/auth/*`, `/api/keys/*`, `/api/usage`, `/api/playground`, `/api/demo`) use cookie sessions or the per-IP demo limiter; `/api/keys*`, `/api/usage` and `/api/playground` return `401 not_authenticated` when signed out.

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
| Public landing demo | 6 requests per rolling 5 minutes per hashed IP |
| Active API keys | 10 per account (revoked keys don't count) |
| Prompt | Required, non-whitespace, ≤ 500 characters (demo: ≤ 260) |
| `max_new_tokens` | Integer 1–300, default 200 (demo: 1–80, default 64) |
| `temperature` | 0.1–1.5, default 0.8 |
| `top_k` | Integer 1–200, default 40 |
| Upstream timeout | 100 s (gateway retries once on transient transport errors; timeouts are never retried) |
| Request body | 32 KB generations, 64 KB tokenize |

- API keys have the form `qs_live_` + 32 base64url characters. Only a SHA-256 hash is stored; the dashboard shows `prefix••••last4` after the one-time reveal.
- Every authenticated generation (API or Playground) is written to `request_logs`, including validation errors (`400`) and upstream failures (`502`–`504`).
- `429` responses are logged for window accounting but **excluded from every rate-limit window and every usage view** (totals, charts, per-key breakdown, recent requests), so retrying after a limit never extends it.
- Deleting a revoked key keeps its historical requests in totals and recent logs, labelled **Deleted key**.
- Playground requests use the selected owned active key, or the newest active key when none is selected, or are attributed to the account (`No key`) when none exists.

## Project structure

```
src/
  app/
    (marketing)/          Landing, docs (8 pages), login, signup
    (app)/playground/     Playground page
    dashboard/            Overview, API keys, usage
    api/                  Auth, keys, usage, playground, demo, status
    v1/                   Public API: generations, tokenize, models
    health/               Liveness probe
    globals.css           Design tokens + component classes
  components/             UI: header/footer, code blocks, landing demo, auth,
                          playground, dashboard shell/key manager/usage chart, docs
  lib/
    auth.ts               scrypt passwords, sessions, cookie helpers
    keys.ts               Key creation, hashing, listing, revoke/delete
    gateway.ts            Validation, upstream call/retry, health check
    usage.ts              Rate limits, logging, usage aggregation
    tokenizer.ts + tokenizer/{vocab,merges}.json
    db.ts                 libSQL client + idempotent schema
    model-info.ts         Single source of truth for model card + limits
scripts/
  check-tokenizer.ts      Compare TS tokenizer against Python reference vectors
  import-tokenizer.mjs    Re-import vocab/merges from the model repo
```

The DB schema is created idempotently on first use: `users`, `sessions`, `api_keys`, `request_logs` (plus indexes) — no separate migration step.

## Deploying to Vercel

1. Push this directory to a Git repository and import it in Vercel (framework preset: Next.js; no build settings to change).
2. Create a Turso database and set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in the Vercel project. Without these, data lands in `/tmp` and disappears between cold starts.
3. Set `NEXT_PUBLIC_SITE_URL` to your production origin and `DEMO_RATE_SALT` to a long random string.
4. Optionally override `QRIOSERA_UPSTREAM_URL` if you host the inference server elsewhere. The upstream server must be reachable over HTTPS and expose `POST /generate` and `GET /health`.
5. Deploy. Generation routes declare `maxDuration = 110` (seconds), matching Vercel's function limit.

The `/v1/generations`, `/api/playground` and `/api/demo` routes are `force-dynamic`; `@libsql/client` is externalized in `next.config.ts`.

## Notes and current limitations

- **Upstream dependency:** generations require the public inference server (`https://qriosera.duckdns.org` by default) to be online. If it is unreachable or busy, the gateway returns a documented `502`/`503`/`504` error rather than a fake result. `/api/status` reports live reachability.
- **Model scope:** QrioSera-1 is a small story-continuation model. It writes simple children's stories and is not a general-purpose assistant.
- **Beta friction:** there is no password reset, email verification, billing, or team/org support yet. Accounts and keys are single-user.
- **Rate limiting** uses libSQL request logs and is enforced per key/account; the demo limiter uses a salted SHA-256 of the client IP (`x-forwarded-for` on Vercel) stored in the database.
- **Local dev over HTTP:** the session cookie is marked `Secure` only when the request arrives over HTTPS, so localhost login works out of the box.

## License

Platform code in this repository is provided for the QrioSera project. QrioSera-1 model code and weights are Apache-2.0; TinyStories is used under its own terms.
