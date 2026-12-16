# 0012 - Opt-in Showcase publishing from the playground

**Status:** accepted

## Context

Generated stories are private by default: playground runs live in the session or are summarised in usage logs, and the public demo stores no prompts. A public gallery could show off the model, but only if publishing is explicit and owners stay in control.

## Decision

- Add a `showcase` table and `/showcase` page with `GET/POST /api/showcase` and owner-only `DELETE /api/showcase/:id`.
- Publishing happens only from a successful playground result panel via a confirmation dialog that explains what becomes public (title, prompt, continuation, sampling settings, token counts, author name).
- The server revalidates limits and recomputes token counts; it does not trust client token counts. Params are clamped to API ranges.
- Cap each account at 25 published stories, title ≤ 70 code points, prompt ≤ 500, continuation ≤ 4,000.
- The public list returns a `mine` flag computed for the viewer and never exposes `user_id`.
- Account deletion removes the user's showcase rows.

## Consequences

- Nothing is published implicitly; cancelling the dialog creates nothing.
- Authors can remove their own stories at any time; no cross-user deletion exists.
- `author_name` is a snapshot at publish time rather than a join, so history stays stable if a name changes.
- Moderation tooling and reporting are future work.
