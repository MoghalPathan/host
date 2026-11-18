# Model gateway

`src/lib/gateway.ts` is the only code that talks to the model server. It has three jobs: validate parameters, call the upstream, and normalize the result.

## Validation

`parseGenerationParams(body, limits)` returns `{ prompt, max_new_tokens, temperature, top_k }` or throws a `400` naming the offending field.

| Field | Rule | Default |
| --- | --- | --- |
| `prompt` | Required string, non-whitespace, ≤ 500 code points (demo ≤ 260) | — |
| `max_new_tokens` | Integer 1–300 (demo 1–80) | 200 (demo 64) |
| `temperature` | Number 0.1–1.5 | 0.8 |
| `top_k` | Integer 1–200 | 40 |

Unknown fields are ignored so clients can send extra metadata without breaking.

## Upstream contract

The gateway sends `POST {QRIOSERA_UPSTREAM_URL}/generate` with the validated parameters. The server returns `{ text, tokens }`, where `text` includes the prompt and `tokens` is the number of new tokens.

The gateway derives:

- `continuation` — upstream `text` with the prompt removed.
- `finish_reason` — `eos` when `tokens < max_new_tokens`, otherwise `length`.
- `completion_tokens` — upstream `tokens`.
- `prompt_tokens` — counted locally with the same BPE tokenizer.

## Timeouts and retries

One 100 s deadline covers the whole call. Transport failures (DNS blips, dropped sockets) are retried once after 300 ms, sharing the same budget. Timeouts are never retried.

## Error mapping

| Situation | Response |
| --- | --- |
| Upstream 422 | `502 upstream_rejected` |
| Upstream 429/503 | `503 upstream_busy` |
| Other non-OK | `502 upstream_error` |
| Invalid JSON/shape | `502 invalid_upstream_response` |
| Deadline exceeded | `504 upstream_timeout` |
| Transport failure | `502 upstream_unreachable` |

`checkUpstreamHealth()` probes `/health` with a 5 s timeout for `/api/status` and the UI status pill.
