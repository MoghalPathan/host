# HTTP API

All responses are JSON. `/v1` endpoints send permissive CORS headers and handle `OPTIONS` preflight.

## Public endpoints

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| POST | `/v1/generations` | Bearer key | Continue a story. |
| POST | `/v1/tokenize` | Bearer key | Exact BPE tokenization. |
| GET | `/v1/models` | Public | Model catalog. |
| GET | `/v1/openapi.json` | Public | OpenAPI 3.1 description generated from the same constants the routes validate against. |
| GET | `/health` | Public | Model server liveness (served by the upstream, not the platform). |
| GET | `/api/health` | Public | Platform liveness. |
| GET | `/api/status` | Public | Platform + upstream health, published limits and aggregate usage `stats`. |
| GET | `/api/repo` | Public | Cached snapshot of the `MoghalPathan/QrioSera` repository: overview, recent commits and the root tree. |

## Dashboard endpoints

| Method | Path | Auth |
| --- | --- | --- |
| POST | `/api/auth/signup`, `/api/auth/login`, `/api/auth/logout` | Cookie |
| GET | `/api/auth/me` | Cookie (anonymous returns 200) |
| GET/POST | `/api/keys` | Session |
| POST | `/api/keys/:id/revoke` | Session |
| POST | `/api/keys/:id/rotate` | Session |
| DELETE | `/api/keys/:id` | Session |
| GET | `/api/usage` | Session |
| GET | `/api/usage/export?days=7|14|30|90` | Session (CSV) |
| PATCH | `/api/account` | Session |
| DELETE | `/api/account` | Session + password body |
| GET/POST | `/api/showcase` | Public read / session to publish |
| DELETE | `/api/showcase/:id` | Session (owner only) |
| POST | `/api/playground` | Session |
| POST | `/api/demo` | Per-IP demo limiter |

## Status, showcase and export

`GET /api/status` keeps its existing fields and adds `stats`: `total_requests`, `successful_generations`, `completion_tokens`, `avg_latency_ms`, `requests_24h`, `first_request_at`. Stats cover all sources, count only rows with `status != 429`, and expose no prompts, keys or account identifiers.

`POST /api/showcase` expects `{ title?, prompt, continuation, params? }` and returns `{ item }` with `201`. Invalid input is `400` (`invalid_body`, `invalid_prompt`, `invalid_continuation`, `invalid_title`, `prompt_too_long`, `continuation_too_long`); the per-account cap of 25 is `400 showcase_limit_reached`. `GET /api/showcase` returns `{ items }` newest first with `mine` computed for the viewer. `DELETE /api/showcase/:id` removes an owned story (`404 showcase_not_found` otherwise).

`GET /api/usage/export` returns `text/csv` as an attachment named `qriosera-usage-<days>d-<date>.csv`, capped at 5,000 rows.

## Repository and OpenAPI

`GET /api/repo` returns `{ object, repo, live, fetched_at, overview, commits, entries }`, cached for
ten minutes with `stale-while-revalidate`. `live: false` means the GitHub API was unreachable or
rate-limited; the collections are then empty rather than stale. Set `GITHUB_TOKEN` to raise the
budget from 60 to 5,000 requests per hour. No token or private data is ever returned.

`GET /v1/openapi.json` describes `/v1/generations`, `/v1/tokenize` and `/v1/models` with schemas,
limits and defaults taken from `model-info.ts`. `servers[0].url` is the current origin.

## Generation response

```json
{
  "id": "gen_…",
  "object": "generation",
  "model": "qriosera-1",
  "created": 1766400000000,
  "prompt": "…",
  "text": " continuation only",
  "finish_reason": "eos",
  "usage": { "prompt_tokens": 10, "completion_tokens": 32, "total_tokens": 42 },
  "latency_ms": 1840
}
```

`text` is the continuation, not the prompt. The prompt is echoed separately for convenience.

## Errors

Every failure uses `{ error: { type, code, message, param? } }` and carries `x-request-id`. Branch on `code`, not prose. See `/docs/errors` for the complete table.
