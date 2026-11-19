# Rate limits

There are three independent limiters.

| Limiter | Window | Scope | Limit |
| --- | --- | --- | --- |
| Per-key minute | Sliding 60 s | API key | 20 requests |
| Account day | Rolling 24 h | Account, all keys + playground | 2,000 requests |
| Public demo | Rolling 5 min | Salted client IP hash | 6 requests |

## Counting

`checkKeyRateLimits` counts `request_logs` rows where `status != 429`. A request is counted from the moment it is logged until the window rolls past it; windows do not reset on a clock boundary.

Validation errors (`400`) and upstream failures (`502`–`504`) count because the request reached the gateway. Missing/invalid keys never reach logging. Tokenization is local and not counted.

## Why 429 rows are excluded

A 429 row is written so the dashboard could still explain a limit if needed, but every rate-limit query and every usage query filters it out. If 429s counted, a client that retried after a limit would keep extending its own window — a denial-of-service against itself.

## Headers

Successful responses, validation errors and 429s include:

- `x-ratelimit-limit-requests`
- `x-ratelimit-remaining-requests` (the tighter of minute/day)
- `x-ratelimit-reset-requests` (seconds)
- `retry-after` on 429

## 429 body

`error.code` is `rate_limit_exceeded`, `daily_quota_exceeded` or `demo_rate_limit_exceeded`. Clients should sleep for at least `Retry-After`; a daily quota can be hours, so do not busy-retry.

The implementation lives in `src/lib/usage.ts` (`checkKeyRateLimits`, `checkAccountPlaygroundLimit`, `checkDemoRateLimit`).
