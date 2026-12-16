# Frontend

The UI is React 19 with the Next.js App Router. Pages are server components by default; interactivity is isolated in client components.

## Layouts

- `src/app/layout.tsx` — html/body, self-hosted Fontsource CSS (Barlow, Barlow Condensed, JetBrains Mono), metadata, global CSS, and the global `CommandPalette`.
- `(marketing)/layout.tsx` — site header, `<main>`, dark footer. Covers the landing page, `/status` (Mission Control), `/showcase`, `/changelog`, docs, login and signup.
- `(app)/layout.tsx` — site header and a main area without the footer (the playground).
- `dashboard/layout.tsx` — auth redirect plus `DashboardShell`.
- `docs/layout.tsx` — docs sidebar and prose column.

## Server data

Marketing and dashboard pages fetch with `getCurrentUser`, `listApiKeys`, `getUsageSummary`, `getPublicPlatformStats`, `listShowcase` and `getBaseUrl` on the server. They pass serializable props to client components. This avoids exposing database access or secrets to the browser.

## Client components

`LiveDemo`, `AuthScreen`, `PlaygroundClient`, `KeysManager`, `UsageChart`, `SettingsClient`, `MissionControl`, `ShowcaseGallery`, `CommandPalette`, `SiteHeader`, `StatusPill`, `CopyButton` and the modal interactions are client components. They call same-origin `/api` routes and handle loading, errors and keyboard behavior locally.

- `MissionControl` (`/status`) loads `/api/status` on mount, refreshes every 30 seconds and shows checking / operational / degraded / unreachable states from the real probe. It never invents uptime.
- `ShowcaseGallery` renders published stories and lets owners remove their own with `DELETE /api/showcase/:id`.

## Shared composition

`CodeBlock`, `CodeTabs`, `StatusPill`, `Logo` (`LogoMark`, `LogoWordmark`, `Logo`) and the docs bits are reused across marketing, docs, dashboard and playground. Styling lives in `globals.css` classes plus Tailwind utilities.

## Navigation rules

- Logged-out `/dashboard` and `/playground` redirect to `/login?next=…`.
- Login/signup honor a safe `next` path and call `router.replace` + `router.refresh`.
- The header swaps Sign in / Get API key for Dashboard when a session exists.
- Mobile drawers close on link click and Escape.
- `Ctrl/Cmd + K` (or the header and docs search buttons) toggles the command palette; arrow keys move, Enter navigates, Escape closes.
- The showcase publish dialog is available only for successful playground runs with non-empty continuation text.
- `/dashboard/settings` is linked from the console sidebar and offers profile rename, password change and account deletion with confirmation dialogs.
