# Design system

The visual language is warm paper, ink and a single blue accent, with a night surface for code and model output.

## Tokens

| Token | Value | Use |
| --- | --- | --- |
| `paper` | `#faf9f6` | Page background |
| `ink` | `#161614` | Primary text and dark buttons |
| `night` | `#0d1015` | Code, model output, dark panels |
| `accent` | `#2f6fed` | Links, focus, primary actions |
| `good` / `warn` / `bad` | status palette | Success, caution, errors |

## Typography

- Geist Serif for display headings (`.font-serif`).
- Geist Sans for UI and body.
- Geist Mono for code, metrics, dates and labels.

## Classes

`globals.css` defines `.wrap`, `.btn` variants, `.card`, `.eyebrow`, `.input`, `.label`, `.pill`, `.kbd`, `.docs` prose, `.qs-range` and `.scroll-thin`, plus dot/line grid backgrounds and fade/shimmer animations.

## Rules

- Use the existing classes before adding one-off Tailwind stacks.
- Keep the accent for actions and links, not decoration.
- Night surfaces get light text and blue highlights; paper surfaces use ink/muted text.
- Tables scroll inside their own container on narrow screens.
- Every interactive control needs a visible focus state.
