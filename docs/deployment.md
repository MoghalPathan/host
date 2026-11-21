# Deployment

The app deploys to Vercel as a standard Next.js project.

## 1. Database

Create a Turso database and token, then set:

```bash
TURSO_DATABASE_URL=libsql://…
TURSO_AUTH_TOKEN=…
```

Without these, Vercel writes to `/tmp/qriosera.db`, which is ephemeral and not suitable for real accounts.

## 2. Environment

```bash
NEXT_PUBLIC_SITE_URL=https://your-domain.example
QRIOSERA_UPSTREAM_URL=https://qriosera.duckdns.org
DEMO_RATE_SALT=<long random string>
```

`NEXT_PUBLIC_SITE_URL` drives metadata and the base URL in docs/dashboard snippets. `QRIOSERA_UPSTREAM_URL` defaults to the public model server.

## 3. Build

Vercel detects Next.js automatically. The build runs `next build`; no custom output directory or start command is required.

Generation routes declare `maxDuration = 110` seconds to match the platform limit. The upstream timeout is 100 s, leaving headroom for serialization.

## 4. Verify

After deploy:

- `GET /health` → `{ ok: true }`
- `GET /v1/models` → one model
- `GET /api/status` → upstream reachability
- Sign up, create a key, call `/v1/generations`.

## Upstream

The inference server must expose `POST /generate` and `GET /health` over HTTPS. If it is down, the platform stays up and reports the failure; it does not fake completions.
