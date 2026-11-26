# 0010 — Separate chrome with route groups

**Status:** accepted

## Context

Marketing pages need a footer, docs need a sidebar, the playground needs a full-height app shell, and the dashboard needs its own sidebar without the marketing header.

## Decision

Use `(marketing)`, `(app)` and `dashboard` layouts. The root layout only owns html/body/fonts/metadata. Each area supplies its own header, main landmark and footer.

## Consequences

- No conditional header/footer logic in one giant layout.
- Each area can evolve independently.
- Every layout must remember to provide a `<main>` landmark.
- Navigation between areas is a normal link; the browser handles the transition.
