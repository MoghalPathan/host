# Security

## Secrets

- Passwords: scrypt with per-user salt; never logged.
- Sessions: raw token only in an httpOnly cookie; SHA-256 hash at rest.
- API keys: plaintext shown once (on create or rotate); SHA-256 hash at rest; prefix/last4 for display.
- Upstream URL: server-side environment variable, never sent to browsers.

## Request boundaries

- JSON body caps: 32 KB generations, 64 KB tokenize.
- Prompt caps: 500 code points (demo 260); output caps 300 tokens (demo 80).
- Rate limits per key, per account and per hashed IP for the demo.
- CORS `*` only on the key-authenticated `/v1` endpoints; browsers still need a valid key.

## SSRF

The upstream host is fixed by server configuration. Users cannot supply a URL, so the gateway cannot be pointed at arbitrary internal services.

## Data handling

- Demo prompts are never stored (`prompt_preview` is null).
- API/playground prompts store only a short preview for the dashboard.
- Raw IPs are never stored; the demo uses a salted SHA-256 hash.
- Showcase stories are only created by an explicit, session-authenticated publish action; deletion is owner-only; the public API never returns `user_id`.
- Account deletion requires the current password and removes showcase stories, request logs, API keys, sessions and the user row.
- CSV export neutralises spreadsheet formula prefixes (`=`, `+`, `-`, `@`) and quotes free-text cells.
- Password changes require the current password and invalidate every other session.

## Known gaps

No password reset, email verification, email change, 2FA, session listing UI, audit export or per-key scopes yet. The beta is single-user and free. Showcase stories are user-published content and are not moderated.

Report vulnerabilities privately to the maintainer rather than opening a public issue with a live key.
