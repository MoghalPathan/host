# HTTP API

All responses are JSON. `/v1` endpoints send permissive CORS headers and `OPTIONS` preflight is answered centrally by the edge proxy (`src/proxy.ts`) with `204`.

## Public endpoints

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| POST | `/v1/generations` | Bearer key | Continue a story. |
| POST | `/v1/tokenize` | Bearer key | Exact BPE tokenization. |
| GET | `/v1/models` | Public | Model catalog. |
| GET | `/v1/openapi.json` | Public | OpenAPI 3.1 description generated from the same constants the routes validate against. |
| GET | `/health` | Public | Model server liveness (served by the upstream, not the platform). |
| GET | `/api/health` | Public | Platform liveness. |
| GET | `/api/status` | Public | Platform + upstream health, published limits and aggregate usage `stats`. |
| GET | `/api/repo` | Public | Cached snapshot of the `MoghalPathan/QrioSera` repository: overview, recent commits and the root tree. |

## Dashboard endpoints

| Method | Path | Auth |
| --- | --- | --- |
| POST | `/api/auth/signup`, `/api/auth/login`, `/api/auth/logout` | Cookie |
| GET | `/api/auth/me` | Cookie (anonymous returns 200) |
| GET/POST | `/api/keys` | Session |
| POST | `/api/keys/:id/revoke` | Session |
| POST | `/api/keys/:id/rotate` | Session |
| DELETE | `/api/keys/:id` | Session |
| GET | `/api/usage` | Session |
| GET | `/api/usage/export?days=7|14|30|90` | Session (CSV) |
| PATCH | `/api/account` | Session |
| DELETE | `/api/account` | Session + password body |
| GET/POST | `/api/showcase` | Public read / session to publish |
| DELETE | `/api/showcase/:id` | Session (owner only) |
| POST | `/api/showcase/:id/report` | Public (optional session) + per-IP report limit |
| POST | `/api/showcase/:id/moderate` | Operator header `x-moderation-token` |
| GET | `/api/account/sessions` | Session |
| DELETE | `/api/account/sessions/:id` | Session (owner only) |
| POST | `/api/account/sessions/revoke-others` | Session |
| POST | `/api/account/2fa/setup`, `/confirm`, `/disable`, `/recovery-codes` | Session + password or code body |
| POST | `/api/playground` | Session |
| POST | `/api/demo` | Per-IP demo limiter |

`POST /api/auth/login` normally returns `{ user }` and sets the session cookie. For an account with 2FA enabled, a request without `code` returns `200 { two_factor_required: true }` and sets no cookie; repeat the request with `code` (a 6-digit TOTP or a recovery code) to finish sign-in. Wrong codes are `401 invalid_verification_code` (`5 / 15 min` then `429 too_many_attempts`).

## Status, showcase and export

`GET /api/status` keeps its existing fields and adds `stats`: `total_requests`, `successful_generations`, `completion_tokens`, `avg_latency_ms`, `requests_24h`, `first_request_at`. Stats cover all sources, count only rows with `status != 429`, and expose no prompts, keys or account identifiers.

`POST /api/showcase` expects `{ title?, prompt, continuation, params? }` and returns `{ item }` with `201`. Invalid input is `400` (`invalid_body`, `invalid_prompt`, `invalid_continuation`, `invalid_title`, `prompt_too_long`, `continuation_too_long`); the per-account cap of 25 is `400 showcase_limit_reached`. `GET /api/showcase` returns `{ items }` newest first with `mine`, `official` and `hidden` computed for the viewer; hidden stories are omitted for everyone except their owner. `DELETE /api/showcase/:id` removes an owned story (`404 showcase_not_found` otherwise).

`POST /api/showcase/:id/report` accepts `{ reason }` (1–300 characters) and returns `201 { reported: true, already_reported, open_reports }`. Re-reporting while a report from the same reporter is open is a no-op with `already_reported: true`. Official examples are `400 cannot_report_official`; unknown ids are `404 showcase_not_found`; hidden stories are `400 showcase_hidden`; invalid reasons are `400 invalid_report_reason`; more than 10 reports per hour per IP is `429 report_rate_limited`. Signed-in reporters are de-duplicated by `user:<id>`, anonymous ones by a salted IP hash.

`POST /api/showcase/:id/moderate` requires `x-moderation-token` (compared in constant time with `MODERATION_TOKEN`; unset → `503 moderation_unconfigured`, wrong/missing → `401 invalid_moderation_token`) and a body `{ action, reason? }` where `action` is `hide`, `unhide` or `dismiss_reports` (`400 invalid_action` otherwise). Hiding protects official stories (`400 protected_account`) and resolves open reports as `hidden`; dismissing resolves them as `dismissed`; reason defaults to `"Hidden by moderator review."` and is capped at 200 characters (`400 invalid_reason`). Response: `{ id, hidden, hidden_at, hidden_reason, open_reports, resolved_reports }`. There is no automatic hide threshold.

## Sessions and two-factor

- `GET /api/account/sessions` → `{ sessions }` newest first: `{ id, created_at, expires_at, user_agent, current }`.
- `DELETE /api/account/sessions/:id` → `{ ok: true, current }`; unknown or foreign ids are `404 session_not_found`; revoking the current session also clears the cookie.
- `POST /api/account/sessions/revoke-others` → `{ ok: true, revoked }`.
- `POST /api/account/2fa/setup` with `{ password }` → `{ secret, otpauth_uri, qr_data_url }`; `409 totp_already_enabled` when already on.
- `POST /api/account/2fa/confirm` with `{ code }` → `{ enabled: true, recovery_codes }` (ten codes shown once). Errors: `400 totp_not_started`, `400 totp_setup_expired`, `400 invalid_verification_code`, `409 totp_already_enabled`.
- `POST /api/account/2fa/disable` with `{ password }` → `{ enabled: false }`; clears the secret and every recovery code.
- `POST /api/account/2fa/recovery-codes` with `{ password }` → `{ recovery_codes }`; `400 totp_not_enabled` when 2FA is off.

The 2FA management routes share the per-account wrong-password budget (`401 invalid_current_password`, then `429 too_many_attempts`).

`GET /api/usage/export` returns `text/csv` as an attachment named `qriosera-usage-<days>d-<date>.csv`, capped at 5,000 rows.

## Repository and OpenAPI

`GET /api/repo` returns `{ object, repo, live, fetched_at, overview, commits, entries }`, cached for
ten minutes with `stale-while-revalidate`. `live: false` means the GitHub API was unreachable or
rate-limited; the collections are then empty rather than stale. Set `GITHUB_TOKEN` to raise the
budget from 60 to 5,000 requests per hour. No token or private data is ever returned.

`GET /v1/openapi.json` describes `/v1/generations`, `/v1/tokenize` and `/v1/models` with schemas,
limits and defaults taken from `model-info.ts`. `servers[0].url` is the current origin.

## Generation response

```json
{
  "id": "gen_…",
  "object": "generation",
  "model": "qriosera-1",
  "created": 1766400000000,
  "prompt": "…",
  "text": " continuation only",
  "finish_reason": "eos",
  "usage": { "prompt_tokens": 10, "completion_tokens": 32, "total_tokens": 42 },
  "latency_ms": 1840
}
```

`text` is the continuation, not the prompt. The prompt is echoed separately for convenience.

## Edge behavior

Before a request reaches a handler, `src/proxy.ts` applies one policy table (`src/lib/route-policy.ts`):

- **Methods**: unsupported methods on a known route return `405 method_not_allowed` with an `Allow` header. `HEAD` is accepted wherever `GET` is. Unknown `/api/*` or `/v1/*` paths return `404 not_found` as JSON; errors on `/v1/*` include CORS headers.
- **JSON framing**: non-empty bodies must use `Content-Type: application/json` (or `application/*+json`), otherwise `415 unsupported_media_type`. Bodies must declare `Content-Length`; chunked `Transfer-Encoding` is `411 length_required`, malformed lengths are `400 invalid_content_length`, and bodies over the route cap are `413 payload_too_large`. Caps: 32 KB generations/playground/demo/auth, 64 KB tokenize, 16 KB showcase publish, 8 KB account/keys/2FA/sessions/report/moderate.
- **Request ids**: every response has `x-request-id`. Pages and dashboard calls use a server-generated `req_<24 hex>`; generation routes use their `gen_<24 hex>` id. Client-supplied ids are never trusted.
- **Security headers**: `Content-Security-Policy` (static policy, mirrored verbatim in Caddy — see `docs/decisions/0016-static-csp.md`), `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and HSTS over HTTPS.

Trailing slashes are normalised. `POST /v1/tokenize` has its own 120 requests/minute per-key bucket and does not consume generation quota.

## Errors

Every failure uses `{ error: { type, code, message, param? } }` and carries `x-request-id`. Branch on `code`, not prose. Edge errors add `not_found`, `method_not_allowed`, `unsupported_media_type`, `length_required`, `invalid_content_length` and use the existing `payload_too_large`; auth endpoints add `signup_rate_limited`, `too_many_attempts` and `invalid_verification_code`; 2FA management adds `totp_already_enabled`, `totp_not_started`, `totp_setup_expired`, `totp_not_enabled`; sessions add `session_not_found`; key rotation adds `key_conflict`; showcase reporting and moderation add `invalid_report_reason`, `cannot_report_official`, `showcase_hidden`, `report_rate_limited`, `moderation_unconfigured`, `invalid_moderation_token`, `protected_account`, `invalid_reason` and `invalid_action`. See `/docs/errors` for the complete table.
