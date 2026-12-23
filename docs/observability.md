# Observability

## Request logs

`request_logs` is the operational record for generations. Each row stores source, status, error code, prompt/completion tokens, latency and a short prompt preview. It powers both usage charts and rate-limit windows.

## Request IDs

Generation responses include `x-request-id`, which equals the generation id. Error responses use the same header. Include it when reporting a failure.

## Status

`GET /api/health` is the platform's own dependency-free liveness probe. On the public hostname `GET /health` belongs to the QrioSera-1 inference server. `GET /api/status` additionally probes the upstream `/health` with a 5 s timeout and returns platform state, upstream state/latency, published limits and aggregate `stats` (counts only, 429s excluded). The header status pill polls it.

`/status` (Mission Control) renders those live checks, the telemetry cards and the limits, refreshing every 30 seconds; a failed request shows an unreachable state rather than a stale green badge.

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
