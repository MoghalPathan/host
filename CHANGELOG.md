# Changelog

## 0.1.0 — 2026-12-22

First complete beta of the QrioSera Platform.

### Added

- Landing page with a real, per-IP rate-limited live demo.
- Eight documentation pages driven by the same limits as the API.
- Email/password accounts, scrypt hashing and opaque sessions.
- API key creation with one-time reveal, revoke and delete.
- Dashboard overview, usage charts, per-key breakdown and request log.
- Playground with presets, sampling controls, key attribution and history.
- `POST /v1/generations`, `POST /v1/tokenize`, `GET /v1/models`.
- `/health` and `/api/status` for liveness and upstream reachability.
- TypeScript byte-level BPE tokenizer verified against Python vectors.

### Verified

- 157 HTTP contract checks.
- 161 browser checks at desktop and mobile sizes.
- `tsc --noEmit`, ESLint and `next build` pass.

### Known gaps

- No password reset, email verification, teams or billing.
- No streaming responses yet.
- Turso must be configured for durable production storage.
