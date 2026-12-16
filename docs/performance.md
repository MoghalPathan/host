# Performance

## Where time goes

Generation latency is dominated by the upstream model server (seconds), not by the platform. The gateway adds validation, a local token count and one database insert.

## Server rendering

Marketing pages and dashboard pages render on the server. Dashboard queries are indexed by `(user_id, created_at)`; the summary runs a small number of aggregate queries rather than loading raw rows into JavaScript.

## Client bundle

The playground, key manager and usage chart are the largest client components. Everything else is server-rendered. The syntax highlighter is a small local tokenizer, not a full editor bundle.

## Limits that protect the service

- 20 RPM per key and 2,000 requests/day per account.
- 100 s upstream budget; one retry only for transport errors.
- 32 KB request bodies and 300 output tokens.

## Charts

The usage chart renders up to 90 bars plus tooltips; the overview mini chart renders 14. No charting library is shipped. The Mission Control page polls `/api/status` every 30 seconds, and each call makes one 5 s-bounded upstream health probe.

## Future work

If traffic grows, move rate-limit counters to a dedicated store and cache `/api/status` briefly. The current design favors correctness and a small dependency surface.
