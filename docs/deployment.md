# Deployment

Production runs on the model host, `qriosera.duckdns.org`, next to the QrioSera-1 inference
container. The runbook — Caddy routing, compose file, first deploy, updates and rollback — lives
in [`deploy/README.md`](../deploy/README.md). This page covers the app-side requirements and how
the platform fits together with the model host.

## Topology

```
:443 ──► Caddy ──► /generate, /health ──► 127.0.0.1:7860   QrioSera-1 (FastAPI)
                   everything else    ──► 127.0.0.1:3000   QrioSera Platform (Next.js)
```

The platform container runs with `output: "standalone"` (the Dockerfile sets
`NEXT_OUTPUT=standalone`, so other builds keep the standard server), host networking and a
`/data` volume for SQLite. `/health` stays with the model server because it is part of that
public API; the platform's own probe is `/api/health`.

## 1. Environment

```bash
NEXT_PUBLIC_SITE_URL=https://qriosera.duckdns.org
QRIOSERA_UPSTREAM_URL=http://127.0.0.1:7860   # loopback, not the public URL
DEMO_RATE_SALT=<long random string>
QRIOSERA_DATA_DIR=/data                        # container path, bind-mounted
GITHUB_TOKEN=                                  # optional: 5,000 req/h instead of 60
```

`NEXT_PUBLIC_SITE_URL` drives metadata and the base URL in docs/dashboard snippets.
`QRIOSERA_UPSTREAM_URL` must not point back at the public hostname: once the platform answers
there, that would make the gateway call itself.

## 2. Database

With neither Turso nor libSQL configured, the app writes SQLite to `QRIOSERA_DATA_DIR`
(`.data` locally, `/data` in the container). Accounts, API keys, request logs and showcase
stories live in that one file, so the volume is what makes data survive a redeploy.

`TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` still take precedence if you move the database off
the host.

## 3. Build

The `Dockerfile` is a three-stage build (deps → `next build` → standalone runner). Build for the
host architecture explicitly:

```bash
docker build --platform linux/amd64 \
  --build-arg NEXT_PUBLIC_SITE_URL=https://qriosera.duckdns.org \
  -t qriosera-platform:latest .
```

`.\\deploy\\deploy.ps1` does this, ships the image and restarts the container.

Generation routes declare `maxDuration = 110` seconds to match the platform limit. The upstream
timeout is 100 s, leaving headroom for serialization.

## Other environments

qriosera.duckdns.org is the supported deployment target and the only one verified end to end.
Plain `npm run build && npm run start` works on any Node.js host because standalone output is
opt-in; platforms with an ephemeral filesystem need `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`
for durable data. Vercel is not a tested target.

## 4. Verify

After deploy:

- `GET /` → the platform landing page
- `GET /api/health` → `{ ok: true, service: "qriosera-platform" }`
- `GET /health` → the model server's health payload (unchanged)
- `GET /v1/models` → one model
- `GET /api/status` → upstream reachability
- `GET /api/repo` → live repository snapshot
- Sign up, create a key, call `/v1/generations`.

## Upstream

The inference server must expose `POST /generate` and `GET /health`. If it is down, the platform
stays up and reports the failure; it does not fake completions.
