# Security

## Secrets

- Passwords: scrypt with per-user salt; never logged.
- Sessions: raw token only in an httpOnly cookie; SHA-256 hash at rest. Each session has a public `session_id` and a sanitized `user_agent` label (never used for authentication).
- API keys: plaintext shown once (on create or rotate); SHA-256 hash at rest; prefix/last4 for display.
- Two-factor secrets: AES-256-GCM encrypted at rest (`v1:<iv>:<tag>:<ciphertext>`) with a key derived from `TOTP_ENCRYPTION_KEY` (fallback `DEMO_RATE_SALT`, then `SESSION_SECRET`); never logged or returned after setup. Recovery codes: plaintext shown once on confirm/regenerate; only unsalted SHA-256 hex stored; each code is single-use.
- Moderation: `MODERATION_TOKEN` is compared in constant time with `x-moderation-token`; when unset the moderation route answers `503 moderation_unconfigured`.
- Upstream URL: server-side environment variable, never sent to browsers.
- The reserved `official` account carries a discarded random scrypt hash and cannot sign in or be deleted.

## Edge proxy (`src/proxy.ts`)

Every request except Next's compiled assets and static files passes through `src/proxy.ts` (Next.js 16 proxy convention, formerly middleware) before any page or route handler runs:

- **Request ids**: a fresh `req_<24 hex>` id is generated server-side for every request (client-supplied `x-request-id` is ignored), forwarded to handlers and set on the response. Generation routes keep their `gen_<24 hex>` id in the body and response header.
- **Security headers**: `Content-Security-Policy` (static policy from `src/lib/security-headers.ts`, see [ADR 0016](./decisions/0016-static-csp.md)), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera, microphone, geolocation, payment, USB off), `Cross-Origin-Opener-Policy: same-origin`, plus `Strict-Transport-Security` on HTTPS (including requests behind TLS-terminating Caddy via `x-forwarded-proto`). Caddy sets the same headers at the public listener, including the same CSP string (a test asserts parity with `deploy/Caddyfile`).
- **Content-Security-Policy**: `default-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; media-src 'self'; worker-src 'self' blob:`. `'unsafe-inline'` is required because Next.js emits inline hydration scripts and React uses inline style attributes; every other source stays `'self'` (plus `data:`/`blob:` images for QR codes, uploads and downloads). Development builds add `'unsafe-eval'` and `ws: wss:` for React refresh and HMR.
- **Route policy** (`src/lib/route-policy.ts`): one table of allowed methods, CORS flags and JSON body caps for every `/api` and `/v1` route. Unknown `/api/*` and `/v1/*` paths return a JSON `404 not_found`; unsupported methods return JSON `405 method_not_allowed` with an `Allow` header (`HEAD` is implied by `GET`). Trailing slashes are normalised.
- **CORS**: preflight `OPTIONS` for `/v1/*` and `/api/repo` is answered centrally with `204` and `Access-Control-Allow-Origin: *`. Proxy-generated 404/405/413/415/411 errors on those routes include the CORS headers too.
- **Body framing**: JSON bodies must be sent with `Content-Length`. Chunked `Transfer-Encoding` bodies are rejected with `411 length_required`, malformed lengths with `400 invalid_content_length`, oversized declared bodies with `413 payload_too_large` (per-route caps), and non-empty bodies without an `application/json` (or `application/*+json`) `Content-Type` with `415 unsupported_media_type`. `experimental.proxyClientMaxBodySize` is 128 KB, above the largest API cap (64 KB).

Route handlers repeat the Content-Type and size checks inside `readJsonBody`, so direct handler calls in tests and future callers get the same guarantees.

## Request boundaries

- JSON body caps: 32 KB generations/playground/demo/signup/login, 64 KB tokenize, 16 KB showcase publish, 8 KB account and key management (including 2FA, sessions, report and moderation routes).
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
- Showcase reporting accepts a signed-in session or an anonymous caller (keyed by a salted scoped IP hash), stores only `user:<id>` or the IP hash as `reporter_hash`, caps reasons at 300 characters, de-duplicates open reports per reporter, and rate-limits to 10 reports per hour per IP. Official starter stories cannot be reported. Hiding a story removes it from public listings; its owner still sees it flagged `hidden: true`; moderation requires the operator `x-moderation-token`.
- Two-factor login creates no session or cookie until a valid TOTP or recovery code arrives; wrong codes share a 5-per-15-minute per-account budget and a TOTP time step can be claimed only once. All 2FA management routes re-verify the current password.
- Session listing exposes only public ids, timestamps, user-agent labels and the current-session flag — never token hashes or cookie values. Revoking a session is ownership-checked; revoking the current session also clears the cookie.
- Account deletion requires the current password, is throttled after repeated wrong passwords, removes the account's rate-limit buckets (including the TOTP failure bucket) and deletes the user row in one batch; foreign-key cascades remove sessions, keys, logs, recovery codes and showcase stories (and reports on them).
- CSV export neutralises spreadsheet formula prefixes (`=`, `+`, `-`, `@`) and quotes free-text cells.
- Password changes require the current password, are throttled after repeated wrong passwords, update the hash and delete every other session in one batch.
- Database storage enables `PRAGMA foreign_keys = ON`, `busy_timeout = 5000` and WAL; every lookup of a session drops expired rows on sight and maintenance sweeps expired sessions, rate events and logs older than 180 days.

## Known gaps

No email-based password reset, email verification or email change yet. There is no moderator UI or moderator role: moderation is an operator-only token-protected hook, reports are not auto-hidden by a threshold, and the CSP script/style sources still allow `'unsafe-inline'` (nonces would require dynamic rendering on every page). No audit export or per-key scopes yet. The beta is single-user and free. Showcase stories are user-published content; reporting and operator hide/unhide/dismiss hooks exist, but there is no proactive review queue UI.

Report vulnerabilities privately to the maintainer rather than opening a public issue with a live key.
