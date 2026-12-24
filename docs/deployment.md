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
TOTP_ENCRYPTION_KEY=<64 hex chars>             # optional: encrypts stored 2FA secrets at rest
MODERATION_TOKEN=<long random string>          # optional: enables POST /api/showcase/:id/moderate
```

`NEXT_PUBLIC_SITE_URL` drives metadata and the base URL in docs/dashboard snippets.
`QRIOSERA_UPSTREAM_URL` must not point back at the public hostname: once the platform answers
there, that would make the gateway call itself.

`TOTP_ENCRYPTION_KEY` is the preferred key material for encrypting TOTP secrets at rest (the
app derives an AES-256-GCM key with `sha256("qriosera-totp-secret-v1:" + material)` and falls
back to `DEMO_RATE_SALT`, then `SESSION_SECRET`). Rotating it makes stored TOTP secrets
unreadable; affected accounts sign in with a recovery code, then turn 2FA off and re-enroll.
`MODERATION_TOKEN` enables the operator moderation hook (`x-moderation-token` header); when it
is unset the route answers `503 moderation_unconfigured`. Generate both with
`openssl rand -hex 32` and append them to `/opt/qriosera-platform/.env` (mode `600`).

## 2. Database

With neither Turso nor libSQL configured, the app writes SQLite to `QRIOSERA_DATA_DIR`
(`.data` locally, `/data` in the container). Accounts, API keys, request logs and showcase
stories live in that one file, so the volume is what makes data survive a redeploy.

`TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` still take precedence if you move the database off
the host.

On the host, `qriosera-backup.timer` runs `backup-db.sh` daily at 03:15 (with a randomized
delay): SQLite's online `.backup`, `PRAGMA integrity_check`, gzip, 14-day retention under
`/opt/qriosera-platform/backups/`. Backups are local to the box; copy them off-host or move to
hosted libSQL/Turso if you need to survive losing the instance. Restore steps are in
[`deploy/README.md`](../deploy/README.md#database-backups).

### Official Showcase examples

The Showcase has six official starter stories marked **Official example**. They are not owned by
any account: their rows use `user_id = "official"` and author `QrioSera`, so the owner-only
delete route can never remove them. Generate the SQL from a machine that can reach the model
(defaults to `https://qriosera.duckdns.org`):

```bash
npm run seed:showcase -- --out showcase-seed.sql
```

Each prompt is sent to `/generate`, continuation tokens are recounted with the platform
tokenizer and the script prints `INSERT OR IGNORE` statements with fixed `pub_official_*` ids, a
short transaction and spaced timestamps. Re-running only adds missing stories. Apply the file
on the host:

```bash
sudo sqlite3 /opt/qriosera-platform/data/qriosera.db < showcase-seed.sql
```

`--base-time` anchors the displayed dates (ISO date or epoch ms) and `--upstream` points at a
different model server. `provision.sh` installs `sqlite3`; the SQL is safe to apply while the
platform is serving.

## Host baseline

`deploy/host/provision.sh` is the idempotent root setup for the model host: 1 GB swapfile,
SQLite backup tooling, the two-minute local/public health watchdog, SSH hardening drop-in,
fail2ban for `sshd` and UFW allowing only 22/80/443. It also leaves the existing DuckDNS
updater (every five minutes from the `ubuntu` crontab) in place. Full runbook and optional
alert webhook/dead-man's-switch settings: [`deploy/README.md`](../deploy/README.md).

## Edge and releases

Caddy adds baseline security headers on every route (HSTS with `includeSubDomains`,
`Content-Security-Policy` with the same static policy the app's proxy sends, `X-Content-Type-Options: nosniff`,
`X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` and `Cross-Origin-Opener-Policy`)
and removes the `Server` header; see [`deploy/Caddyfile`](../deploy/Caddyfile). A test asserts
the Caddy CSP line matches `src/lib/security-headers.ts` verbatim, so update both together.

Both deploy paths tag each new platform image twice: `qriosera-platform:v<package.json version>`
for audit and version rollback, plus `qriosera-platform:latest`, while the previously serving
image stays available as `qriosera-platform:previous`. Pass `-Tag` to `deploy.ps1` to override
the version label. Rollback commands and pruning notes are in
[`deploy/README.md`](../deploy/README.md#rollback).

## 3. Build

The `Dockerfile` is a three-stage build (deps → `next build` → standalone runner). Build for the
host architecture explicitly:

```bash
docker build --platform linux/amd64 \
  --build-arg NEXT_PUBLIC_SITE_URL=https://qriosera.duckdns.org \
  -t qriosera-platform:latest .
```

`deploy.ps1` does this, ships the image and restarts the container; both `deploy.ps1` and the
manual `Deploy` GitHub Actions workflow (`.github/workflows/deploy.yml`) run the same
host-side `deploy/remote.sh` script. The workflow's required repository secrets are listed in
[`deploy/README.md`](../deploy/README.md#automated-deploy-from-github-actions).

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
- `curl -sI https://qriosera.duckdns.org/` → `content-security-policy` and the other security headers
- `npm run smoke` → the production probe (`scripts/smoke.mjs`) checks the endpoints, OpenAPI
  version, docs, sitemap, robots and share image; the `Uptime` workflow runs it hourly.
- Sign up, create a key, call `/v1/generations`.
- Open Settings → turn on 2FA with an authenticator app, confirm a code, sign out and back in with a code; list and revoke a session.
- Submit a report on a community story (or check `400 cannot_report_official` on an official one) and confirm `POST /api/showcase/:id/moderate` answers `503 moderation_unconfigured` if `MODERATION_TOKEN` is not set on that deployment.

## Upstream

The inference server must expose `POST /generate` and `GET /health`. If it is down, the platform
stays up and reports the failure; it does not fake completions.
