# Security

## Secrets

- Passwords: scrypt with per-user salt; never logged.
- Sessions: raw token only in an httpOnly cookie; SHA-256 hash at rest.
- API keys: plaintext shown once (on create or rotate); SHA-256 hash at rest; prefix/last4 for display.
- Upstream URL: server-side environment variable, never sent to browsers.
- The reserved `official` account carries a discarded random scrypt hash and cannot sign in or be deleted.

## Edge proxy (`src/proxy.ts`)

Every request except Next's compiled assets and static files passes through `src/proxy.ts` (Next.js 16 proxy convention, formerly middleware) before any page or route handler runs:

- **Request ids**: a fresh `req_<24 hex>` id is generated server-side for every request (client-supplied `x-request-id` is ignored), forwarded to handlers and set on the response. Generation routes keep their `gen_<24 hex>` id in the body and response header.
- **Security headers**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera, microphone, geolocation, payment, USB off), `Cross-Origin-Opener-Policy: same-origin`, plus `Strict-Transport-Security` on HTTPS (including requests behind TLS-terminating Caddy via `x-forwarded-proto`). Caddy sets the same headers at the public listener.
- **Route policy** (`src/lib/route-policy.ts`): one table of allowed methods, CORS flags and JSON body caps for every `/api` and `/v1` route. Unknown `/api/*` and `/v1/*` paths return a JSON `404 not_found`; unsupported methods return JSON `405 method_not_allowed` with an `Allow` header (`HEAD` is implied by `GET`). Trailing slashes are normalised.
- **CORS**: preflight `OPTIONS` for `/v1/*` and `/api/repo` is answered centrally with `204` and `Access-Control-Allow-Origin: *`. Proxy-generated 404/405/413/415/411 errors on those routes include the CORS headers too.
- **Body framing**: JSON bodies must be sent with `Content-Length`. Chunked `Transfer-Encoding` bodies are rejected with `411 length_required`, malformed lengths with `400 invalid_content_length`, oversized declared bodies with `413 payload_too_large` (per-route caps), and non-empty bodies without an `application/json` (or `application/*+json`) `Content-Type` with `415 unsupported_media_type`. `experimental.proxyClientMaxBodySize` is 128 KB, above the largest API cap (64 KB).

Route handlers repeat the Content-Type and size checks inside `readJsonBody`, so direct handler calls in tests and future callers get the same guarantees.

## Request boundaries

- JSON body caps: 32 KB generations/playground/demo/signup/login, 64 KB tokenize, 16 KB showcase publish, 8 KB account and key management.
- Prompt caps: 500 code points (demo 260); output caps 300 tokens (demo 80).
- Rate limits per key, per account, per tokenize key and per hashed IP for the demo, with separate credential failure budgets (see [rate-limits.md](./rate-limits.md)).
- CORS `*` only on the key-authenticated `/v1` endpoints; browsers still need a valid key.
- Active API key creation is atomic under the 10-key cap; rotation is compare-and-swap and returns `409 key_conflict` if another request changed the key first.

## SSRF

The upstream host is fixed by server configuration. Users cannot supply a URL, so the gateway cannot be pointed at arbitrary internal services.

## Data handling

- Demo prompts are never stored (`prompt_preview` is null).
- API/playground prompts store only a short preview for the dashboard.
- Raw IPs and emails are never stored in rate-limit buckets; salted, scoped SHA-256 hashes are used instead.
- Request logs keep key name/prefix snapshots so deleting a key does not erase history; the foreign key nulls `key_id` and keeps the label.
- Showcase stories are only created by an explicit, session-authenticated publish action; deletion is owner-only; the public API never returns `user_id`.
- Account deletion requires the current password, is throttled after repeated wrong passwords, removes the account's rate-limit buckets and deletes the user row in one batch; foreign-key cascades remove sessions, keys, logs and showcase stories.
- CSV export neutralises spreadsheet formula prefixes (`=`, `+`, `-`, `@`) and quotes free-text cells.
- Password changes require the current password, are throttled after repeated wrong passwords, update the hash and delete every other session in one batch.
- Database storage enables `PRAGMA foreign_keys = ON`, `busy_timeout = 5000` and WAL; every lookup of a session drops expired rows on sight and maintenance sweeps expired sessions, rate events and logs older than 180 days.

## Known gaps

No password reset, email verification, email change, 2FA, session listing UI, audit export, per-key scopes or CSP header yet. The beta is single-user and free. Showcase stories are user-published content and are not moderated.

Report vulnerabilities privately to the maintainer rather than opening a public issue with a live key.
