# Testing

The automated suite (`npm test`) runs in CI on every push and pull request, before the production
build. The older HTTP contract and browser suites below were run manually against a production
build during development.

## Automated suite (`npm test`)

Node's built-in test runner via `tsx` (`tests/*.test.ts`), using throwaway libSQL databases in a
temp directory and a mocked `fetch` for the model server and GitHub:

- `gateway.test.ts` — prompt/sampling validation boundaries, upstream URL resolution, prompt
  slicing, finish reasons, token recounts, retry on transport failure and the `502`/`503`/`504`
  error mapping, plus `checkUpstreamHealth`.
- `keys.test.ts` — key format and hashing, Bearer parsing, creation/listing/revocation and
  rotation (old secret invalidated, same key id, revoked keys refused, per-account cap including
  concurrent creation).
- `usage.test.ts` — prompt previews, request logging with key-label snapshots, log fallback after
  key deletion, usage aggregation, CSV export and public stats.
- `rate-limit.test.ts` — atomic sliding-window reservations, rollback of multi-bucket admission,
  concurrency (25 requests against a 5 RPM key admit exactly 5), per-key/playground/demo/tokenize
  buckets, 429 headers and `Retry-After`, credential failure budgets, scoped IP hashing and
  maintenance cleanup.
- `db.test.ts` — fresh schema v3 guarantees (migration rows 2 and 3, seeded reference rows,
  foreign keys, `CHECK` constraints, snapshot on key delete), legacy v1 → v3 migration (repairs,
  skipped orphans, preserved official showcase rows, partial legacy database, rollback-safe
  re-run, cascade after user deletion) and the incremental v2 → v3 migration (new columns,
  `session_id` backfill, recovery/report tables, refusals for older-with-version-table and future
  versions).
- `proxy.test.ts` — edge proxy request ids, security headers and HSTS rules, static CSP parity
  with `deploy/Caddyfile`, HEAD/trailing-slash handling, JSON 404/405 with `Allow`, CORS
  preflight, 411/413/415/400 framing guards, per-route body caps (including 2FA, session, report
  and moderation routes) and the static-asset matcher.
- `two-factor.test.ts` — RFC 6238 SHA-1 test vectors, ±1 window and replay rejection, base32
  secrets and otpauth URIs, AES-256-GCM encryption/tamper/key-rotation failure, recovery-code
  formatting and hashing, and route-level flows: sanitized user-agent on signup,
  password-gated setup, enrollment + one-time recovery codes, login challenge without a cookie,
  5-wrong-code lockout and reset, single-use case-insensitive recovery codes, code rotation,
  session list/revoke/revoke-others with cookie clearing, disable, report de-duplication/rate
  limits/official protection and operator moderation (`hide`, `unhide`, `dismiss_reports`, token
  and configuration errors).
- `auth.test.ts` — signup/login/logout/me, session cookie flags, duplicate/wrong-type bodies,
  per-IP signup cap, login lockout and reset, expired-session cleanup, password-change throttle
  and session invalidation, atomic account deletion cascade and official-account protection.
- `github.test.ts` — repository/commit/tree normalization, conditional `GITHUB_TOKEN` header and
  graceful `live: false` fallbacks for rate limits, network errors and partial failures.
- `openapi.test.ts` — the generated OpenAPI 3.1 document and `/v1/openapi.json` route (version,
  limits, schemas, CORS, caching, preflight).
- `routes.test.ts` — `/api/health` vs `/health`, degraded `/api/status`, `/api/repo` live and
  fallback responses, the full `/v1/generations` pipeline (auth, limits, mocked model,
  request id, 415), upstream-busy and upstream-down responses, and `/v1/tokenize` with its own
  120/min per-key budget.
- `showcase.test.ts` — official example flag on `user_id = "official"`, newest-first ordering, no
  `user_id` in responses, token recounting and clamping on publish, derived titles, the 25-story
  cap and owner-only deletion.
- `seo.test.ts` — sitemap routes, robots rules and share-card metadata.

## HTTP contract suites

`verify-api.mjs` (157 checks, v0.1 surface) and `verify-api-v02.mjs` (117 checks, v0.2 surface) run against a production build (`next start`).

The v0.1 suite covers:

- `/health`, `/v1/models`, `/api/status` and CORS.
- Signup, login, logout and the `/api/auth/me` anonymous contract.
- Key creation, listing, one-time reveal, revoke, delete and the 10-key limit.
- Generation success, defaults, validation, malformed JSON, body limits and tokenize.
- Playground attribution, usage math, per-key 20 RPM, demo 6-per-IP, 429 exclusion and deleted-key logs.

The v0.2 suite covers:

- **Rotation** — auth, ownership, `405` on GET, same key id, new secret differs, cleared `last_used_at`, history kept, old secret `401`, hash-only storage, revoked → `400 key_revoked`.
- **Showcase** — public listing, publish validation and defaults, derived titles, param clamping, token recounting, `mine`, ordering, no `user_id`, owner-only delete, 25-story cap.
- **Account** — rename trim/collapse and reflected author snapshots, password change (wrong, short, unchanged, other sessions signed out, current session kept), delete-account cascade across every owned table, email reuse.
- **CSV export** — auth, content type, filename, exact header and row contents, 429/demo/old exclusion, quoting and formula neutralisation, day windows, user isolation.
- **Status stats** — counters increase with real traffic, 429s excluded, no prompts or emails exposed.
- **Public pages** — `/status`, `/showcase`, `/changelog` render the real data.

## Browser suite

`ui-test.mjs` (230+ checks) in headless Chrome at 1440x900 and 390x844:

- Landing, live demo exhaustion, all docs pages, login/signup.
- Auth redirects and `?next=` handling.
- Command palette: header/docs triggers, `Ctrl+K`, filtering, empty state, keyboard navigation.
- Mission Control `/status`, `/changelog`, and the logged-out `/showcase` empty state.
- Key create/reveal/copy/rotate/revoke/delete flows and secret absence after closing.
- Playground presets, sliders, generation, copy, history, invalid-key recovery and publishing to the Showcase.
- Showcase owner card and removal.
- Usage ranges, metric toggle, tooltips, seeded multi-day history, CSV download, mobile tables.
- Account settings: profile validation and save, wrong/mismatched/valid password change, delete-account dialog cancel and wrong password.
- Logout, wrong-password error, deep-link login and destructive account deletion.

The suites also assert no unexpected console errors, page errors or horizontal overflow.

## Static checks

```bash
npm test
npx tsc --noEmit
npm run lint
npm run build
```

All four pass on the committed tree. After a deploy, `npm run smoke` probes the live host end to
end and the hourly `Uptime` workflow runs the same script. The tokenizer parity checker is
`npx tsx scripts/check-tokenizer.ts <reference.json>`.
