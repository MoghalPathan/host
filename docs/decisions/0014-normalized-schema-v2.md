# 0014 — Normalised schema v2 with a transactional migration

**Status:** accepted

## Context

The beta schema grew without foreign keys, `CHECK` constraints or a version marker. Production had rows that only stayed consistent because application code never deleted anything: sessions could outlive users, showcase stored sampling settings in a `params_json` string, request logs pointed at deleted keys without keeping the key's label, and rate limiting counted mutable log rows. An in-place migration had to preserve the existing production database without risking partial loss.

## Decision

- Version the schema in `schema_migrations`; `applySchema()` creates or upgrades the database on first use with no separate CLI.
- Enable `PRAGMA foreign_keys = ON` and `busy_timeout = 5000` on every connection and WAL on file databases.
- Add foreign keys with explicit actions: sessions, keys, community showcase and owned logs cascade from `users`; `request_logs.key_id` becomes `NULL` on key deletion while `key_name`/`key_prefix` snapshots keep the label.
- Make `showcase` parameters typed, `CHECK`-constrained columns instead of JSON.
- Seed `log_sources` and a reserved `official` user (unusable random discarded scrypt hash, undeletable) to own the seeded showcase rows.
- Migrate a legacy database once inside a transaction with `foreign_keys = OFF`: rename legacy tables, create v2, copy and repair valid rows, skip rows that cannot be repaired (orphaned or blank showcase, invalid emails, orphaned keys), drop legacy tables, run `PRAGMA foreign_key_check` and record the migration. Any failure rolls back.

## Consequences

- The production database upgrades on first boot of the release with rollback safety; a daily backup is taken before deploy anyway.
- Repaired history may differ slightly from legacy input (trimmed emails, clamped ranges, `demo` fallback for unknown sources), which is preferable to dropping rows silently.
- New queries can rely on referential integrity and `CHECK` constraints instead of defensive joins alone.
- Future schema changes increment `schema_migrations` and follow the same apply-on-boot pattern.
