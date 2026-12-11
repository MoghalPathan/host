# Contributing

Thanks for looking at the platform. It is a small, deliberately dependency-light Next.js app.

## Local setup

```bash
npm install
npm run dev
```

The local SQLite database is created automatically at `.data/qriosera.db`. Copy `.env.example` to `.env.local` only if you need to override the upstream or database.

## Before opening a pull request

```bash
npx tsc --noEmit
npm run lint
npm run build
```

If you change the tokenizer, run the parity checker with a Python-generated reference file:

```bash
npx tsx scripts/check-tokenizer.ts <reference.json>
```

## Code conventions

- Server components by default; add `"use client"` only where state or browser APIs are needed.
- Keep validation and limits in `src/lib`, not duplicated in pages.
- Use the existing CSS classes and tokens before adding new ones.
- Update `src/lib/model-info.ts` when a public limit changes; docs and validation read it.
- Never log secrets, raw session tokens, full API keys or raw IP addresses.

## Commit style

Use a short imperative subject (`feat:`, `fix:`, `docs:`, `chore:`), then explain the why in the body. The history is intended to be readable.

## Reporting bugs

Open an issue with the request id, timestamp, endpoint and error code. Never paste a full API key.
