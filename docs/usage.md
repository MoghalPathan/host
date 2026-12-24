# Usage

`getUsageSummary(db, userId, days)` returns everything the dashboard needs in one call:

```ts
{ totals, series, keys, active_keys, recent }
```

## Scope

Only rows with `user_id = ?` and `source IN ('api','playground')` are included. Demo rows are anonymous and excluded. All queries also require `status != 429`.

## Totals

Requests, errors (`status >= 400`), prompt/completion/total tokens and average latency for successful generations. A deleted key's rows still count because they belong to the user, not the key.

## Series

One bucket per UTC day for the requested range (`days` = 7, 14, 30 or 90). Each bucket has `requests`, `errors` and `tokens`. Empty days are included so charts have a stable x-axis.

## Per-key breakdown

The query starts from `api_keys` and LEFT JOINs matching logs, so revoked keys still appear with their historical stats. Requests with no key (playground before any key existed) are counted in totals but cannot appear under a key.

## Recent requests

The latest 50 rows, newest first. Key name and prefix come from the live `api_keys` row when it still exists, otherwise from the `key_name` / `key_prefix` snapshot written at request time, so deleting a key keeps its name in history while `key_id` becomes `NULL`. A null key id with no snapshot is rendered as **No key**.

## UI

`/dashboard` uses a 14-day slice for its mini chart and latest 6 rows. `/dashboard/usage` accepts `?days=7|14|30|90` (invalid values fall back to 14), switches between request and token metrics, and caps error segments in red. Chart axis ticks round up to four even integer steps so labels never repeat.

## CSV export

`GET /api/usage/export?days=7|14|30|90` (session cookie required) uses `getUsageLogsForExport`: the signed-in user's `api` and `playground` rows, `status != 429`, within the window, newest first, up to 5,000 rows. Columns: `id, created_at_utc, source, status, error_code, key_name, key_prefix, prompt_tokens, completion_tokens, latency_ms, prompt_preview`. Fields containing commas, quotes or newlines are quoted; values starting with `=`, `+`, `-`, `@`, tab or carriage return are prefixed with `'` to stop spreadsheet formula injection. Invalid `days` falls back to 14. The response is `no-store`.

## Public platform stats

`getPublicPlatformStats(db)` powers `/status` and the `stats` object in `/api/status`. It aggregates across all sources, excludes 429s, counts successful generations as `status = 200`, averages latency over successful rows and reports the earliest logged request.
