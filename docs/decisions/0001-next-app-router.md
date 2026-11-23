# 0001 — Use the Next.js App Router

**Status:** accepted

## Context

The platform needs marketing pages, docs, authenticated pages, API routes and server-side database access. A separate React SPA plus Express service would add a deployment and CORS surface for a small project.

## Decision

Use Next.js 16 with the App Router. Pages are server components by default; interactive pieces are client components. API routes live in `src/app/api` and `src/app/v1`.

## Consequences

- One deployable unit and one set of types.
- Server components can query libSQL directly without exposing it.
- Route groups keep marketing, app and dashboard chrome independent.
- Generation routes need a long function duration (110 s), which is configured per route.
