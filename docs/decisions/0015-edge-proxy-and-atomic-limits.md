# 0015 — Edge proxy and atomic rate-limit reservations

**Status:** accepted (amends the window mechanism of 0006)

## Context

Rate limits were enforced by counting `request_logs` rows and writing the log after the upstream call. Concurrent requests could all pass the count before any row was written, and 429 rows had to be filtered out everywhere to avoid self-extending windows. Separately, each route re-implemented method handling, CORS preflight, JSON content checks and body limits, and non-generation responses had no consistent request id.

## Decision

- **Edge proxy (`src/proxy.ts`)** runs before pages and route handlers. It mints a server-generated `req_<24 hex>` request id, applies security headers (HSTS over HTTPS) and enforces a shared route policy (`src/lib/route-policy.ts`) for `/api/*` and `/v1/*`: JSON 404 for unknown paths, JSON 405 with `Allow` for unsupported methods, central 204 preflight, and body guards (JSON `Content-Type`, required `Content-Length`, per-route byte caps). Handlers keep authentication and validation.
- **Rate-limit events**: each admitted request inserts a row into `rate_limit_events` via a single conditional `INSERT ... SELECT ... WHERE (SELECT COUNT(*) ...) < limit`. SQLite's per-statement write lock makes admission atomic. Rejected requests insert nothing.
- **Multi-bucket admission** shares one `event_id`; if a later bucket is full, earlier rows with that id are deleted before returning 429.
- **Separate budgets**: per-key minute, account day, keyless playground minute, tokenize minute (120/min per key) and per-hashed-IP demo. Credential endpoints use the same table with failure budgets and salted scoped hashes (sign-in per IP/email, sign-up per IP, wrong current password per account).
- **429 rows** are still logged for diagnostics but excluded from every usage view; they no longer participate in rate limiting at all.

## Consequences

- Concurrency cannot overshoot a limit; tests admit exactly 5 of 25 concurrent requests against a 5 RPM key.
- `x-ratelimit-remaining-requests` reports remaining slots after the admitted request; routes no longer subtract one.
- `rate_limit_events` grows with recent traffic only; maintenance deletes rows once `expires_at` passes.
- Every API error, including edge-generated ones, carries an `x-request-id` and the standard JSON error shape.
