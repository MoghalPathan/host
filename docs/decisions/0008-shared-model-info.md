# 0008 — One source of truth for model metadata and limits

**Status:** accepted

## Context

Limits and model facts appear in validation, API responses, docs tables, landing copy and dashboard hints. Duplicating them causes drift.

## Decision

Keep the model card, public limits, demo limits and outbound links in `src/lib/model-info.ts`. Import it from both server and client code.

## Consequences

- Changing a limit updates validation and documentation together.
- The module must stay dependency-free and safe for client bundles.
- Environment-specific values (site URL, upstream URL) still live in env/config.
