# 0006 — Log 429s but exclude them from windows and usage

**Status:** accepted — window accounting moved to `rate_limit_events` in 0015; 429 exclusion still applies to every usage view

## Context

If a rate-limited response counted toward the same window, a client that retried would keep extending its own lockout. The dashboard would also show a misleading number of successful-looking attempts.

## Decision

Write 429 rows to `request_logs` for auditability, but require `status != 429` in every rate-limit query and every usage query (totals, series, per-key stats, recent requests).

## Consequences

- Retrying after a limit never extends it.
- Usage views describe work the platform actually attempted.
- Validation errors and upstream failures still count because they reached the gateway.
- The rule must be applied consistently in any new query.
