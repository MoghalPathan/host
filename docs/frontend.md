# Frontend

The UI is React 19 with the Next.js App Router. Pages are server components by default; interactivity is isolated in client components.

## Layouts

- `src/app/layout.tsx` — html/body, Geist fonts, metadata, global CSS.
- `(marketing)/layout.tsx` — site header, `<main>`, dark footer.
- `(app)/layout.tsx` — site header and a main area without the footer.
- `dashboard/layout.tsx` — auth redirect plus `DashboardShell`.
- `docs/layout.tsx` — docs sidebar and prose column.

## Server data

Dashboard pages fetch with `getCurrentUser`, `listApiKeys`, `getUsageSummary` and `getBaseUrl` on the server. They pass serializable props to client components. This avoids exposing database access or secrets to the browser.

## Client components

`LiveDemo`, `AuthScreen`, `PlaygroundClient`, `KeysManager`, `UsageChart`, `SiteHeader`, `StatusPill`, `CopyButton` and the modal interactions are client components. They call same-origin `/api` routes and handle loading, errors and keyboard behavior locally.

## Shared composition

`CodeBlock`, `CodeTabs`, `StatusPill`, `Logo` and the docs bits are reused across marketing, docs, dashboard and playground. Styling lives in `globals.css` classes plus Tailwind utilities.

## Navigation rules

- Logged-out `/dashboard` and `/playground` redirect to `/login?next=…`.
- Login/signup honor a safe `next` path and call `router.replace` + `router.refresh`.
- The header swaps Sign in / Get API key for Dashboard when a session exists.
- Mobile drawers close on link click and Escape.
