# 0009 — Tailwind v4 tokens plus a small CSS component layer

**Status:** accepted

## Context

The platform needs a distinctive, production-quality look without shipping a heavy component library or maintaining a parallel CSS architecture.

## Decision

Define color, font and shadow tokens in `globals.css` with Tailwind v4 `@theme`, then add a small set of reusable classes (`.card`, `.btn`, `.input`, `.docs`, `.qs-range`). Use utilities for layout and one-off styling.

## Consequences

- The design language is consistent across marketing, docs and dashboard.
- There is no runtime CSS-in-JS cost.
- New components should reuse existing classes before adding new ones.
- Dark code surfaces use the same tokens as the rest of the app.
