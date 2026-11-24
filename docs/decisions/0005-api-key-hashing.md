# 0005 — Store only API key hashes

**Status:** accepted

## Context

API keys are bearer credentials. A database leak must not hand an attacker working keys.

## Decision

Generate `qs_live_` + 32 base64url characters. Store SHA-256 of the full secret, plus a display prefix and last four characters. Return the plaintext exactly once at creation.

## Consequences

- A leaked database cannot authenticate requests.
- Users must save the key when it is shown; it cannot be recovered.
- The dashboard can still identify a key by prefix/last4.
- Key lookup is a single indexed hash comparison.
