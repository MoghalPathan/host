# Observability

## Request logs

`request_logs` is the operational record for generations. Each row stores source, status, error code, prompt/completion tokens, latency, a short prompt preview and key name/prefix snapshots. It powers usage charts and diagnostics; rate-limit windows live separately in `rate_limit_events`. Rows older than 180 days are deleted by maintenance (`src/lib/maintenance.ts`).

## Request IDs

Every response carries `x-request-id`. Pages and dashboard routes use a server-generated `req_<24 hex>` id from `src/proxy.ts`; generation responses use their `gen_<24 hex>` id. Include it when reporting a failure.

## Status

`GET /api/health` is the platform's own dependency-free liveness probe. On the public hostname `GET /health` belongs to the QrioSera-1 inference server. `GET /api/status` additionally probes the upstream `/health` with a 5 s timeout and returns platform state, upstream state/latency, published limits and aggregate `stats` (counts only, 429s excluded). The header status pill polls it.

`/status` (Mission Control) renders those live checks, the telemetry cards and the limits, refreshing every 30 seconds; a failed request shows an unreachable state rather than a stale green badge.

## Host watchdog

`deploy/host/health-watch.sh` runs every two minutes through `qriosera-health.timer` on the
model host. It checks four endpoints: the platform on loopback (`http://127.0.0.1:3000/api/health`),
the model server on loopback (`http://127.0.0.1:7860/health`), and both again over public HTTPS.
Transitions (`up` ↔ `down:…`) are logged to the journal as `qriosera-health`; steady state writes
nothing. `/opt/qriosera-platform/monitor.env` can optionally supply `ALERT_WEBHOOK_URL` (JSON
POST on transitions) and `PING_URL` (dead-man's-switch ping, `/fail` appended on failure).

## External uptime

`scripts/smoke.mjs` (`npm run smoke`) probes production end to end: both liveness endpoints,
`/api/status`, the OpenAPI version, `/model`, `/docs`, `sitemap.xml`, `robots.txt` and the PNG
share card. The `Uptime` GitHub Actions workflow runs it hourly and on pushes that touch the
workflow or `scripts/smoke.mjs`; it retries up to three times 15 seconds apart so a brief
platform restart during a deploy is not reported as an outage. Failures show in the Actions
tab and trigger GitHub's normal failed-workflow notification. The workflow is deliberately
unauthenticated and read-only — it never touches the host or exposes a key.

## Backups

Daily SQLite backups are written by `qriosera-backup.timer` to `/opt/qriosera-platform/backups/`
with `integrity_check` verification and 14-day retention. See
[`deployment.md`](./deployment.md#2-database) and the restore steps in
[`deploy/README.md`](../deploy/README.md#database-backups).

## What is not logged

- Raw IP addresses (demo uses a salted hash).
- Demo prompt previews.
- Rejected 401 key attempts.
- Tokenize calls.
- Passwords, session tokens or full API keys (anywhere).

## Debugging a failure

1. Check `/api/status` for upstream reachability.
2. Find the `x-request-id` in the response.
3. Look at the user's recent requests for status/error code and latency.
4. If the upstream is reachable, retry with a smaller `max_new_tokens`.
