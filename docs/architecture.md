# Architecture

QrioSera Platform is a single Next.js application. There is no separate backend service: App Router pages render the UI, route handlers implement the HTTP APIs, and server-only modules own persistence and the model gateway.

## Layers

| Layer | Location | Responsibility |
| --- | --- | --- |
| UI | `src/components`, `src/app/**/page.tsx` | Render pages, forms and charts; call same-origin APIs. |
| Edge proxy | `src/proxy.ts`, `src/lib/route-policy.ts`, `src/lib/request-id.ts`, `src/lib/security-headers.ts` | Request ids, security headers + static CSP, central CORS preflight, JSON 404/405, method and body framing guards. |
| Route handlers | `src/app/api`, `src/app/v1`, `src/app/health` | Authenticate, validate, rate-limit and serialize. |
| Domain | `src/lib/auth.ts`, `keys.ts`, `usage.ts`, `rate-limit.ts`, `showcase.ts`, `totp.ts`, `two-factor.ts`, `gateway.ts`, `maintenance.ts` | Sessions (including active-session listing), TOTP 2FA and recovery codes, keys, atomic quotas, showcase stories and moderation hooks, upstream calls, cleanup. |
| Persistence | `src/lib/db.ts` | libSQL client, versioned schema and migration, typed query helpers. |
| Upstream | `QRIOSERA_UPSTREAM_URL` | The live QrioSera-1 inference server. |

## Route groups

- `(marketing)` — landing, `/status` (Mission Control), `/showcase`, `/changelog`, docs, login and signup. Uses `SiteHeader` + `SiteFooter` and a `<main>` landmark.
- `(app)` — the playground. Uses `SiteHeader` only so the page can fill the viewport.
- `dashboard` — its own `DashboardShell`; no marketing header or footer.

The root layout only owns `<html>`, `<body>`, self-hosted font CSS, metadata and the global command palette listener. This keeps each area free to choose its own chrome.

## Request edge

`src/proxy.ts` runs for every page and API request except `_next/static`, `_next/image`, icons and static assets. It mints a server-side request id, adds security headers (including the static `Content-Security-Policy` from `src/lib/security-headers.ts`, plus HSTS on HTTPS) and, for `/api/*` and `/v1/*`, consults the shared policy table:

- unknown path → JSON `404 not_found`;
- unsupported method → JSON `405 method_not_allowed` with `Allow` (`HEAD` allowed wherever `GET` is);
- `OPTIONS` on a CORS route → `204` preflight;
- JSON body without `Content-Length` (chunked) → `411`; invalid `Content-Length` → `400`; over the route's cap → `413`; non-empty body without a JSON `Content-Type` → `415`.

The proxy cannot know if a user is signed in, so authentication stays in the handlers.

## A generation request

1. A caller sends `POST /v1/generations` with `Authorization: Bearer qs_live_…`.
2. The proxy generates/forwards a request id, applies security headers and validates the method, `Content-Length` cap and JSON `Content-Type`.
3. `extractBearerKey` + `authenticateApiKey` resolve the key by SHA-256 hash.
4. `readJsonBody` repeats the body cap and Content-Type check; `parseGenerationParams` validates every field.
5. `checkKeyRateLimits` atomically reserves the per-key minute slot and the per-account 24-hour slot (rolling back the first if the second is full).
6. `callUpstream` posts `{ prompt, max_new_tokens, temperature, top_k }` to the model server with a 100 s budget.
7. The gateway strips the echoed prompt, derives `finish_reason`, and returns the continuation.
8. `logRequest` writes status, tokens, latency, key name/prefix snapshots and a short prompt preview.
9. The route returns the generation JSON with rate-limit headers and `x-request-id` (`gen_…`).

The browser never sees the upstream URL or talks to it directly.

## Failure philosophy

Errors are explicit and machine-readable. A missing key is `401 missing_api_key`; bad input is `400` with a `param`; an unreachable model server is `502 upstream_unreachable`; a timeout is `504 upstream_timeout`. The platform does not invent a fake story when the model is down.

## Housekeeping

`src/lib/maintenance.ts` runs at most once per five minutes per process, triggered lazily from rate-limit checks, sign-in checks and session lookups. It deletes expired `rate_limit_events`, expired `sessions` and `request_logs` older than 180 days. Failures are logged and never affect the triggering request.

See [Database](./database.md), [Rate limits](./rate-limits.md), [Gateway](./gateway.md) and [Frontend](./frontend.md) for the next level of detail.
