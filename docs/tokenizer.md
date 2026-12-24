# Tokenizer

QrioSera-1 uses a byte-level BPE tokenizer with an 8,000-token vocabulary and 7,742 merges. The platform needs exact counts for limits, usage and `/v1/tokenize`, so it runs a TypeScript port in-process rather than approximating.

## Files

- `src/lib/tokenizer/vocab.json` — token string to id.
- `src/lib/tokenizer/merges.json` — ordered merge pairs.
- `src/lib/tokenizer.ts` — `encode`, `decode`, `countTokens`.
- `scripts/import-tokenizer.mjs` — copies vocab/merges from the training repo.
- `scripts/check-tokenizer.ts` — compares against Python reference vectors.

## Algorithm

Text is normalized and split with the GPT-2-style pattern, then each piece is mapped to UTF-8 bytes and merged according to the ranked merge table. Unknown bytes fall back to individual byte tokens. Special tokens are handled explicitly.

## Verification

The port was checked against 25 Python-generated vectors (ids, token strings, decoded text and counts). A representative result:

`Once upon a time, a little robot named Pip` → 10 tokens, ids `[428,442,260,398,13,260,397,2458,496,6012]`.

The docs tokenize page computes its sample with the same `encode()` function, so the displayed ids cannot drift from the API.

## Cost

Tokenization is CPU-only, has a 10,000-character cap and never calls the model server. It has its own per-key budget of 120 requests per rolling minute (`checkTokenizeLimit`), returns `x-ratelimit-*` headers, and never consumes generation quota or writes to usage logs.
