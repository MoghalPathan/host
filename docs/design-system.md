# Design system

The visual language is a dark, SpaceX-inspired flight deck: near-black pages, off-black panels, hairline borders, white and silver type, monochrome primary buttons and square 2px corners.

## Tokens

| Token | Value | Use |
| --- | --- | --- |
| `#050506` (`--bg` / page) | near-black | Page background |
| `panel` / `panel-2` | off-black surfaces | Cards, inputs, sidebars |
| `ink` / `ink-soft` | white / silver | Primary and secondary text |
| `muted` / `muted-2` | grey tones | Labels, hints, telemetry |
| `line` / `line-2` | hairline white alphas | Borders and dividers |
| `accent` | cool blue | Links, focus rings, chart bars, glows |
| `good` / `warn` / `bad` | status palette | Operational, caution, errors |

The legacy token names (`paper`, `ink`, `night`, `accent`, `line`, `good`, `warn`, `bad`, `*-soft`, `*-deep`) still exist so components and docs prose do not need a parallel theme; they now resolve to the dark palette. Do not introduce light-theme literals (`bg-white`, `bg-paper` as a light card, dark-on-light text).

## Typography

Fonts are self-hosted through `@fontsource` CSS imports in `src/app/layout.tsx` (no build-time network fetch; `next/font/google` is not used).

- **Barlow** (400–700) for UI and body copy (`.font-sans`).
- **Barlow Condensed** (400–700) for display headlines (`.font-serif`, `.font-display`), set uppercase with tight line-height and slightly expanded tracking.
- **JetBrains Mono** (400/500) for code, metrics, dates, eyebrows and telemetry labels (`.font-mono`).

Display headings are uppercase and condensed; small labels are uppercase mono with wide tracking (`.eyebrow`, `.label`).

## Classes

`globals.css` defines `.wrap`, `.btn` variants (`btn-primary` white-on-black, `btn-outline`, `btn-ghost`, `btn-accent`, `btn-danger`), `.card`, `.eyebrow`, `.input`, `.label`, `.pill`, `.kbd`, `.docs` prose, `.qs-range`, `.scroll-thin`, visual utilities (`bg-stars`, `qs-horizon`, `qs-rings`, `bg-linegrid`, `animate-fade-up`, `animate-shimmer`) and the reduced-motion guard.

## Rules

- Use the existing classes before adding one-off Tailwind stacks.
- The cool blue accent stays for links, focus, chart bars and glow; primary actions are monochrome white buttons with uppercase tracking.
- Radii are 2px (`rounded-[2px]`); only dots, rings and glow blobs use `rounded-full`.
- Every interactive control needs a visible focus state; the palette, dialogs and drawers close with Escape.
- Tables scroll inside their own container on narrow screens.
- Status is honest: "operational", "degraded", "unreachable" or "checking" come from real probes, never decorative uptime numbers.
