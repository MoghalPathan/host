# Testing

The platform was verified at two levels before handoff.

## HTTP contract suite

157 checks against a production build (`next start`) covering:

- `/health`, `/v1/models`, `/api/status` and CORS.
- Signup, login, logout and the `/api/auth/me` anonymous contract.
- Key creation, listing, one-time reveal, revoke, delete and the 10-key limit.
- Generation success, defaults, validation, malformed JSON, body limits and tokenize.
- Playground attribution, usage math, per-key 20 RPM, demo 6-per-IP, 429 exclusion and deleted-key logs.

## Browser suite

161 checks in headless Chrome at 1440×900 and 390×844:

- Landing, live demo exhaustion, all docs pages, login/signup.
- Auth redirects and `?next=` handling.
- Key create/reveal/copy/revoke/delete flows and secret absence after closing.
- Playground presets, sliders, generation, copy, history and invalid-key recovery.
- Usage ranges, metric toggle, tooltips, seeded multi-day history, mobile tables.
- Logout, wrong-password error and deep-link login.

The suites also assert no unexpected console errors, page errors or horizontal overflow.

## Static checks

```bash
npx tsc --noEmit
npm run lint
npm run build
```

All three pass on the committed tree. The tokenizer parity checker is `npx tsx scripts/check-tokenizer.ts <reference.json>`.
