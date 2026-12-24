# 0016 — Static Content-Security-Policy shared by the proxy and Caddy

**Status:** accepted

## Context

The edge proxy and Caddy already send clickjacking, sniffing and referrer headers, but there was no `Content-Security-Policy`: a single injected external script or frame would have been unrestricted. Next.js App Router pages are heavily prerendered and emit inline hydration scripts; React components also use inline `style={{}}` attributes in about twenty places. A nonce-based policy would force every page to render dynamically and would still not cover inline style attributes without `'unsafe-inline'` styles, which is a poor trade for a small mostly-static site. The app also serves both a Next.js proxy and a Caddy listener in front of the same hostname, so two independent header definitions would drift.

## Decision

- **One static policy in `src/lib/security-headers.ts`** (`CONTENT_SECURITY_POLICY`): `default-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; media-src 'self'; worker-src 'self' blob:`. `'unsafe-inline'` is limited to scripts and styles; every other fetch/navigation directive stays `'self'`, with `data:`/`blob:` images for the TOTP QR PNG data URL, inline SVG/data assets and downloads.
- **Development adds `'unsafe-eval'` and `ws: wss:`** (`CONTENT_SECURITY_POLICY_DEV`, chosen by `contentSecurityPolicy(development)`) so React refresh and HMR keep working locally; production never sends them.
- **`src/proxy.ts` sends the header on every page and API response** via `SECURITY_HEADERS`; **`deploy/Caddyfile` repeats the production string verbatim** so requests served by the model container (`/generate`, `/health`) and any static answer still carry the same policy before the platform container is reached.
- **A test enforces parity**: `tests/proxy.test.ts` extracts the `Content-Security-Policy "..."` line from `deploy/Caddyfile` and asserts it equals `CONTENT_SECURITY_POLICY`. Editing the policy means editing both files in the same commit.

## Consequences

- No nonce plumbing, no forced dynamic rendering and no CSP breakage from React's inline styles; the policy blocks external scripts, frames, objects, plugins, form targets and non-self connections/fonts/manifests.
- `'unsafe-inline'` for scripts means CSP is not a defence against inline script injection (for example an XSS bug that injects a `<script>`), though it still blocks external script origins. Escaping stays the first line of defence.
- New third-party origins (analytics, external fonts, an error tracker) require a deliberate policy change in both `src/lib/security-headers.ts` and `deploy/Caddyfile`, caught immediately if only one is edited.
- A future nonce migration would add a per-request header in `src/proxy.ts` and remove the Caddy duplicate; the policy is isolated so that change stays local.
