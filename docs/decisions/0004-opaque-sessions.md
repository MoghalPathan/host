# 0004 — Opaque sessions in httpOnly cookies

**Status:** accepted

## Context

The dashboard needs revocable login state. A JWT would be self-contained but hard to revoke and easy to misuse in client code.

## Decision

Generate 32 random bytes, put the raw token in an httpOnly cookie and store only its SHA-256 hash in `sessions`. Logout deletes the row.

## Consequences

- Sessions can be revoked server-side immediately.
- No token signing secret is required.
- Each authenticated request performs one indexed lookup.
- The cookie is Secure only over HTTPS so localhost works.
