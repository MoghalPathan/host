# Glossary

**API key** — `qs_live_…` credential used to authenticate `/v1` calls. Only its hash is stored.

**Account quota** — 2,000 generation requests per rolling 24 hours, shared by all keys and the playground.

**Command palette** — the `Ctrl/Cmd + K` overlay that searches docs, platform pages, console screens and account pages.

**Continuation** — the text the model adds after the prompt. The API's `text` field contains only this part.

**Demo** — the unauthenticated landing-page generator, limited per hashed IP and never storing prompts.

**Finish reason** — `eos` when the model stopped itself, `length` when it hit `max_new_tokens`.

**Gateway** — `src/lib/gateway.ts`, the only code allowed to call the model server.

**Key prefix** — `qs_live_` plus four characters, shown in the dashboard.

**Mission Control** — the public `/status` page: live platform and upstream checks, aggregate telemetry and published limits.

**Playground** — session-authenticated UI for trying the model and logging runs.

**Prompt tokens** — tokens in the user's prompt, counted locally with the BPE tokenizer.

**Request log** — a row in `request_logs` recording a generation attempt.

**Rolling window** — a window measured backwards from now, not a clock-aligned bucket.

**Rotate** — replace a key's secret while keeping its id, name and history; the old secret stops working immediately.

**Showcase** — opt-in public gallery of published playground stories at `/showcase`.

**TinyStories** — the synthetic children's-story dataset used to train QrioSera-1.

**Upstream** — the live QrioSera-1 inference server behind the gateway.

**BPE** — byte-pair encoding, the tokenizer algorithm used by the model.
