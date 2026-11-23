# 0002 — Persist with libSQL

**Status:** accepted

## Context

The app needs users, sessions, keys and request logs. The project should run locally with zero services and deploy without a heavy database setup.

## Decision

Use `@libsql/client`. Locally it opens `.data/qriosera.db`; production uses Turso via `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`. Schema creation is idempotent on first use.

## Consequences

- Local development is one command.
- The same SQL works locally and in production.
- Vercel without Turso falls back to `/tmp`, which is explicitly a smoke-test path, not durable storage.
- No ORM; queries are explicit SQL with typed row helpers.
