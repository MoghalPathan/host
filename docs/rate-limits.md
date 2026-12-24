# Rate limits

Every limit is a sliding-window reservation stored in `rate_limit_events`. There is no fixed-minute clock: a slot counts from the moment it is admitted until the window rolls past it.

## Request limits

| Limiter | Window | Scope | Limit | 429 code |
| --- | --- | --- | --- | --- |
| Per-key minute | Sliding 60 s | API key | 20 requests | `rate_limit_exceeded` |
| Account day | Rolling 24 h | Account, all keys + playground | 2,000 requests | `daily_quota_exceeded` |
| Playground minute (no key) | Sliding 60 s | Account | 20 requests | `rate_limit_exceeded` |
| Tokenize minute | Sliding 60 s | API key | 120 requests | `rate_limit_exceeded` |
| Public demo | Rolling 5 min | Salted client IP hash | 6 requests | `demo_rate_limit_exceeded` |

Tokenization has its own per-key bucket and never consumes generation quota. The public demo uses a separate bucket (`demo:`) and never touches account quotas. Keyed playground calls consume the selected key's minute bucket plus the account day bucket; keyless playground calls use `pg_user_rpm:<user>` plus `user_day:<user>`.

## Atomic admission

`acquireRateLimit` runs one conditional statement:

```sql
INSERT INTO rate_limit_events (bucket, event_id, created_at, expires_at)
SELECT ?, ?, ?, ?
 WHERE (SELECT COUNT(*) FROM rate_limit_events WHERE bucket = ? AND created_at > ?) < ?
```

SQLite executes each write statement atomically under its write lock, so 25 concurrent requests against a 5-RPM key admit exactly 5 and reject 20. A rejected request inserts nothing, so retrying after a 429 never extends the window.

Generation admission needs two buckets (per-key minute and account day). Both slots share one `event_id`; if the second bucket is full, the first slot is deleted before the 429 is returned — no orphaned key event is left behind. The same applies to playground admission (`pg_user_rpm` + `user_day`).

`RateResult.remaining` already excludes the request that was just admitted. The response headers report the tighter remaining count of the buckets the request consumed.

## What counts

- Admitted generation requests (API and keyed or keyless Playground) reserve slots immediately, before validation and before the upstream call. That means validation errors (`400`) and upstream failures (`502`–`504`) consume a slot because the request reached the gateway.
- Rejected requests (`429`) never insert a rate-limit event and are excluded from every usage view. A `429` row is still logged to `request_logs` for diagnostics.
- Authentication failures (`401 missing_api_key` / `invalid_api_key`) never reach the limiter.
- Maintenance deletes events whose `expires_at` has passed, so the table stays proportional to recent traffic.

## Credential abuse limits

Credential endpoints have their own failure budgets, stored in the same table and keyed by salted hashes so raw IPs and emails never reach the database (`clientIpHash(req, scope)`, scoped per endpoint):

| Budget | Limit | Window | 429 code |
| --- | --- | --- | --- |
| Failed sign-ins per IP | 30 | 15 min | `too_many_attempts` |
| Failed sign-ins per email | 10 | 15 min | `too_many_attempts` |
| Accounts created per IP | 5 | 1 hour | `signup_rate_limited` |
| Wrong current password per account | 5 | 15 min | `too_many_attempts` |
| Wrong verification codes per account | 5 | 15 min | `too_many_attempts` |
| Showcase reports per IP | 10 | 1 hour | `report_rate_limited` |

- Sign-in checks both IP and email failure budgets before running the expensive scrypt verification. A successful sign-in clears the email budget but keeps the IP count; otherwise failures expire with the window.
- Sign-up consumes a per-IP slot after parsing the body and before hashing the password or checking for duplicate emails.
- Password change, account deletion and the 2FA management routes (setup, disable, recovery-code rotation) check the per-account wrong-password budget before verifying; a successful check clears it.
- Two-factor sign-in checks the per-account TOTP failure budget (`totp_fail:<userId>`) before verifying the code. A wrong TOTP or recovery code records a failure; a valid code clears the budget. Deleting the account clears the bucket too.
- Showcase reports consume a `showcase_report` per-IP bucket before the story lookup; the bucket is keyed by a salted, scoped IP hash.
- TOTP replay protection is not a rate limit: a code can be accepted only for a time step later than `users.totp_last_step`.

Limits are defined in `src/lib/rate-limit.ts` (`AUTH_LIMITS`, `MODERATION_LIMITS`) and `src/lib/model-info.ts` (`LIMITS`).

## Headers

Successful responses, validation errors and 429s include:

- `x-ratelimit-limit-requests` — the limit of the tightest bucket shape reported (the per-key minute limit for generation routes, 120 for tokenize).
- `x-ratelimit-remaining-requests` — the tighter of the buckets consumed by this request, after counting this request.
- `x-ratelimit-reset-requests` — seconds until the oldest event in the window leaves it.
- `retry-after` — on 429, at least 1 second.

Credential 429s return the same `rate_limit_error` shape with `Retry-After` and `x-ratelimit-*` headers.

## 429 body

`error.code` is `rate_limit_exceeded`, `daily_quota_exceeded`, `demo_rate_limit_exceeded`, `signup_rate_limited`, `report_rate_limited` or `too_many_attempts`. Clients should sleep for at least `Retry-After`; a daily quota can be hours, so do not busy-retry.

The implementation lives in `src/lib/rate-limit.ts`; the routes call `checkKeyRateLimits`, `checkAccountPlaygroundLimit`, `checkDemoRateLimit`, `checkTokenizeLimit`, `consumeShowcaseReportQuota` and the credential helpers (`checkLoginAllowed`, `consumeSignupQuota`, `checkPasswordAttempts`, `checkTotpAttempts`). Expired events and sessions are cleaned up lazily every five minutes by `src/lib/maintenance.ts`.
