# 0011 - SpaceX-inspired dark redesign with self-hosted technical fonts

**Status:** accepted

## Context

The first beta used a warm paper palette, Geist fonts loaded through `next/font/google`, a rounded-pill component language and a simple Q-ring mark. The product needed a distinct technical identity closer to a modern aerospace console, and builds should not depend on fetching fonts from Google at build time.

## Decision

- Replace the brand with a custom SVG **QRIOSERA** wordmark (sweeping arc, orbital O) and matching favicon/emblem in `src/components/Logo.tsx` and `src/app/icon.svg`.
- Move to a dark, near-black palette with hairline borders, uppercase condensed display headlines and 2px corners. Existing semantic token names are remapped in `globals.css` rather than renamed, so prose styles and docs tables inherit the new theme.
- Self-host the type system with Fontsource: Barlow (UI), Barlow Condensed (display) and JetBrains Mono (code and telemetry), imported in `src/app/layout.tsx`.
- Keep Tailwind v4 `@theme inline` plus a small component layer. Literal light-only utilities in older TSX are replaced with token-based classes where needed.

## Consequences

- Marketing, docs, console and auth screens share one coherent dark visual language.
- Builds have no external font requests.
- The legacy token aliases mean new code should target semantic tokens, not literal white/black backgrounds.
- Screenshot review at 1440×900 and 390×844 is part of the verification loop.
