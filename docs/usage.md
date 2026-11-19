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

One bucket per UTC day for the requested range (`days` = 7, 14 or 30). Each bucket has `requests`, `errors` and `tokens`. Empty days are included so charts have a stable x-axis.

## Per-key breakdown

The query starts from `api_keys` and LEFT JOINs matching logs, so revoked keys still appear with their historical stats. Requests with no key (playground before any key existed) are counted in totals but cannot appear under a key.

## Recent requests

The latest 50 rows, newest first, with key name/prefix joined. A missing key name is rendered as **Deleted key**; a null key id is rendered as **No key**.

## UI

`/dashboard` uses a 14-day slice for its mini chart and latest 6 rows. `/dashboard/usage` accepts `?days=7|14|30` (invalid values fall back to 14), switches between request and token metrics, and caps error segments in red.
