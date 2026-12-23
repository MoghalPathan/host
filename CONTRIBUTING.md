# Contributing

Thanks for looking at the platform. It is a small, deliberately dependency-light Next.js app.

## Local setup

Requires Node.js 20 or newer. `.nvmrc` pins the Node 24 version used for development and CI.

```bash
npm install
npm run dev
```

The local SQLite database is created automatically at `.data/qriosera.db`. Copy `.env.example` to `.env.local` only if you need to override the upstream or database.

## Before opening a pull request

```bash
npx tsc --noEmit
npm run lint
npm test
npm run build
```

`npm test` runs the Node test suite via `tsx`; see [`docs/testing.md`](docs/testing.md) for what each file covers. Maintainers can run `npm run smoke` after a deploy to probe the live production site end to end.

If you change the tokenizer, run the parity checker with a Python-generated reference file:

```bash
npx tsx scripts/check-tokenizer.ts <reference.json>
```

Host and deployment changes are documented in [`deploy/README.md`](deploy/README.md); `.sh` files must keep LF line endings (enforced by `.gitattributes`).

## Code conventions

- Server components by default; add `"use client"` only where state or browser APIs are needed.
- Keep validation and limits in `src/lib`, not duplicated in pages.
- Use the existing CSS classes and tokens before adding new ones.
- Update `src/lib/model-info.ts` when a public limit changes; docs and validation read it.
- Never log secrets, raw session tokens, full API keys or raw IP addresses.

## Commit style

Use a short imperative subject (`feat:`, `fix:`, `docs:`, `test:`, `ci:`, `chore:`), then explain the why in the body. The history is intended to be readable and each commit should stand on its own.

## Reporting bugs

Open an issue with the request id, timestamp, endpoint and error code. Never paste a full API key.
