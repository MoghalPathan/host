# Playground

The playground is a session-authenticated page at `/playground`. It always calls the real model through `/api/playground`; there is no separate mock mode.

## Server handoff

`src/app/(app)/playground/page.tsx` loads the user and their active keys, then renders `PlaygroundClient`. The client never sees key hashes or other accounts' keys.

## Controls

- Prompt textarea with a 500-character counter and inline over-limit error.
- `max_new_tokens` (1–300), `temperature` (0.1–1.5) and `top_k` (1–200) sliders.
- Presets: Little robot, Shiny red ball, Little dragon, Shiny key, Park with Max.
- Key selector: newest active key by default; **Account (no key)** is available.

The defaults mirror the API defaults (200 / 0.8 / 40), so **Reset to defaults** is meaningful.

## Request

`POST /api/playground` with `{ key_id?, prompt, max_new_tokens, temperature, top_k }`. The server validates ownership and revocation. An explicit revoked/foreign key returns `400 invalid_key` and is logged under that key when possible; an omitted key uses the newest active key, or account attribution when none exist.

## State

The client keeps the active run, an error card, and up to six previous runs. Selecting a history row restores both the output and the parameters. **Use full story as prompt** concatenates prompt + continuation when it still fits the 500-character limit.

`Ctrl/Cmd + Enter` submits. The Generate button is disabled while pending or when the prompt is blank/too long.

## Failure UX

A failed request keeps the prompt and settings. `invalid_key` explains that the key was revoked or belongs to another account and offers **Refresh my keys**; a rate limit shows the retry delay.
