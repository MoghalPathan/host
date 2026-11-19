# HTTP API

All responses are JSON. `/v1` endpoints send permissive CORS headers and handle `OPTIONS` preflight.

## Public endpoints

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| POST | `/v1/generations` | Bearer key | Continue a story. |
| POST | `/v1/tokenize` | Bearer key | Exact BPE tokenization. |
| GET | `/v1/models` | Public | Model catalog. |
| GET | `/health` | Public | Platform liveness. |
| GET | `/api/status` | Public | Platform + upstream health. |

## Dashboard endpoints

| Method | Path | Auth |
| --- | --- | --- |
| POST | `/api/auth/signup`, `/api/auth/login`, `/api/auth/logout` | Cookie |
| GET | `/api/auth/me` | Cookie (anonymous returns 200) |
| GET/POST | `/api/keys` | Session |
| POST | `/api/keys/:id/revoke` | Session |
| DELETE | `/api/keys/:id` | Session |
| GET | `/api/usage` | Session |
| POST | `/api/playground` | Session |
| POST | `/api/demo` | Per-IP demo limiter |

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
