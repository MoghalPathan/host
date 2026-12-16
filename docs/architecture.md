# Architecture

QrioSera Platform is a single Next.js application. There is no separate backend service: App Router pages render the UI, route handlers implement the HTTP APIs, and server-only modules own persistence and the model gateway.

## Layers

| Layer | Location | Responsibility |
| --- | --- | --- |
| UI | `src/components`, `src/app/**/page.tsx` | Render pages, forms and charts; call same-origin APIs. |
| Route handlers | `src/app/api`, `src/app/v1`, `src/app/health` | Authenticate, validate, rate-limit and serialize. |
| Domain | `src/lib/auth.ts`, `keys.ts`, `usage.ts`, `showcase.ts`, `gateway.ts` | Sessions, keys, quotas, showcase stories, upstream calls. |
| Persistence | `src/lib/db.ts` | libSQL client, schema and typed query helpers. |
| Upstream | `QRIOSERA_UPSTREAM_URL` | The live QrioSera-1 inference server. |

## Route groups

- `(marketing)` — landing, `/status` (Mission Control), `/showcase`, `/changelog`, docs, login and signup. Uses `SiteHeader` + `SiteFooter` and a `<main>` landmark.
- `(app)` — the playground. Uses `SiteHeader` only so the page can fill the viewport.
- `dashboard` — its own `DashboardShell`; no marketing header or footer.

The root layout only owns `<html>`, `<body>`, self-hosted font CSS, metadata and the global command palette listener. This keeps each area free to choose its own chrome.

## A generation request

1. A caller sends `POST /v1/generations` with `Authorization: Bearer qs_live_…`.
2. `extractBearerKey` + `authenticateApiKey` resolve the key by SHA-256 hash.
3. `readJsonBody` enforces the 32 KB body cap; `parseGenerationParams` validates every field.
4. `checkKeyRateLimits` applies the per-key minute window and the per-account 24-hour window.
5. `callUpstream` posts `{ prompt, max_new_tokens, temperature, top_k }` to the model server with a 100 s budget.
6. The gateway strips the echoed prompt, derives `finish_reason`, and returns the continuation.
7. `logRequest` writes status, tokens, latency and a short prompt preview.
8. The route returns the generation JSON with rate-limit headers and `x-request-id`.

The browser never sees the upstream URL or talks to it directly.

## Failure philosophy

Errors are explicit and machine-readable. A missing key is `401 invalid_api_key`; bad input is `400` with a `param`; an unreachable model server is `502 upstream_unreachable`; a timeout is `504 upstream_timeout`. The platform does not invent a fake story when the model is down.

See [Database](./database.md), [Gateway](./gateway.md) and [Frontend](./frontend.md) for the next level of detail.
