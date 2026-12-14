# Security policy

## Reporting a vulnerability

Please report security issues privately to the maintainer instead of opening a public issue. Include:

- The affected endpoint or page.
- Reproduction steps and the impact.
- The request id and timestamp, if available.

Never include a live API key, session cookie or password in a report. Revoke any key you believe was exposed.

## Scope

In scope: authentication and session handling, API key storage, rate-limit bypasses, injection, SSRF through the gateway, and accidental secret exposure.

Out of scope for the free beta: missing password reset/2FA, the upstream model's output quality, and denial of service through normal use of the published limits.

## Design notes

- Passwords use scrypt with a per-user salt.
- Session and API key secrets are stored only as SHA-256 hashes.
- The upstream URL is server-side configuration, not user input.
- Request bodies and prompts are capped before work begins.
