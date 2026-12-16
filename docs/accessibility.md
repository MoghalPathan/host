# Accessibility

Accessibility is treated as part of the UI contract, not a later pass.

## Landmarks and headings

- Every layout exposes one `<main>`; dashboard pages render inside `DashboardShell`'s main.
- Pages start with an `h1`; sections use `h2`/`h3` in order.
- The header and footer use semantic `<header>`, `<nav>` and `<footer>` elements.

## Names and labels

- Icon-only buttons have `aria-label` (menu, close, show/hide password, sign out).
- Form inputs have associated `<label>` elements.
- Range sliders have labels and `<output>` values.
- Charts use `role="img"` with descriptive `aria-label`s for every day.

## Keyboard

- All actions are native buttons/links or form controls.
- The playground supports `Ctrl/Cmd + Enter`.
- The command palette opens with `Ctrl/Cmd + K` or the header/docs search buttons; arrow keys move the selection, Enter opens, Escape closes and returns focus to the page.
- Modals close with Escape and restore focus to the trigger.
- Tooltips appear on focus as well as hover.

## Motion and contrast

Animations are short and decorative; `prefers-reduced-motion` is respected globally. Text colors are chosen to keep readable contrast on the dark panels (white/silver text on near-black surfaces with hairline borders); status is never conveyed by color alone — badges also carry text.

## Verification

Browser checks cover keyboard focus on chart bars, mobile drawers, modal Escape behavior and absence of horizontal overflow at 390 px.
