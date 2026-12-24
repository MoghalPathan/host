# Deploying to qriosera.duckdns.org

The public hostname serves two things:

```
:443 -> Caddy
  /generate, /health -> 127.0.0.1:7860  QrioSera-1 (FastAPI)
  everything else    -> 127.0.0.1:3000  QrioSera Platform (Next.js)
```

- The model server keeps its existing public contract (`POST /generate`, `GET /health`), so
  scripts and the Hugging Face Space continue to work.
- The platform owns the site, `/v1/*`, `/api/*`, `/docs`, `/playground` and `/dashboard`.
- The platform reaches the model over loopback, not by calling its own public URL.

## Host layout

| Path | Contents |
| --- | --- |
| `/opt/qriosera-platform/docker-compose.yml` | Platform container definition |
| `/opt/qriosera-platform/.env` | Server environment (mode `600`) |
| `/opt/qriosera-platform/data/qriosera.db` | SQLite database (accounts, keys, logs), directory owned by uid `1001` (the container's `nextjs` user) |
| `/opt/qriosera-platform/bin/backup-db.sh` | Online SQLite backup script |
| `/opt/qriosera-platform/bin/health-watch.sh` | Local and public health watchdog |
| `/opt/qriosera-platform/backups/` | Gzipped daily backups (14 kept, mode `700`) |
| `/opt/qriosera-platform/monitor.env` | Optional webhook / ping URLs for the watchdog (mode `600`) |
| `/etc/caddy/Caddyfile` | One site block routing the two backends and setting security headers |
| `/etc/systemd/system/qriosera-{backup,health}.{service,timer}` | Daily backup and two-minute health timers |
| `/etc/ssh/sshd_config.d/10-qriosera-hardening.conf` | SSH hardening drop-in |
| `/home/ubuntu/duckdns/duck.sh` | DuckDNS IP updater run from the `ubuntu` crontab |

The host runs Ubuntu 26.04 with Docker and Caddy already installed. No Node.js is required on
the host — the platform runs from its image.

## First deploy

1. Build and ship from Windows:

   ```powershell
   .\deploy\deploy.ps1
   ```

   This runs `docker build --platform linux/amd64`, saves the image, uploads it, loads it,
   installs the compose file, creates `.env` with a random `DEMO_RATE_SALT` if missing,
   tags the image that was previously live as `qriosera-platform:previous`, tags the new
   image as `qriosera-platform:v<package.json version>` (override with `-Tag`) and starts
   the container.

2. Install the Caddy site block (only needed once):

   ```bash
   sudo cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak
   sudo tee /etc/caddy/Caddyfile < deploy/Caddyfile
   sudo caddy validate --config /etc/caddy/Caddyfile
   sudo systemctl reload caddy
   ```

3. Apply the host baseline (swap, backups, watchdog, SSH hardening, fail2ban, UFW):

   ```powershell
   $key = "$env:USERPROFILE\OneDrive\Documents\AWS\documind-key.pem"
   ssh -4 -i $key ubuntu@qriosera.duckdns.org "rm -rf /tmp/qriosera-deploy"
   scp -4 -r -i $key deploy ubuntu@qriosera.duckdns.org:/tmp/qriosera-deploy
   ssh -4 -i $key ubuntu@qriosera.duckdns.org "sudo bash /tmp/qriosera-deploy/host/provision.sh"
   ```

   `provision.sh` is idempotent, so removing the upload first and re-running it is safe after
   changing the scripts or units. It expects `deploy/systemd/` one directory above `deploy/host/`.

4. Verify:

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' https://qriosera.duckdns.org/
   curl -s https://qriosera.duckdns.org/api/health
   curl -s https://qriosera.duckdns.org/health            # model server
   curl -s https://qriosera.duckdns.org/v1/models
   curl -s https://qriosera.duckdns.org/api/status | head -c 400
   ```

   From a checkout with Node 20+, `npm run smoke` runs the same production checks end to end.

5. Create an account at `/signup`, create a key at `/dashboard/keys`, then call
   `POST /v1/generations` with it.

## Host operations

### Swap and memory

The host has ~2 GB RAM and the model container is the large consumer. `provision.sh` adds a
1 GB `/swapfile` (persisted in `/etc/fstab`, `vm.swappiness=20`) so the platform is not
OOM-killed during model load spikes.

### Database backups

`qriosera-backup.timer` runs `backup-db.sh` daily at 03:15 with a random delay of up to five
minutes. The script uses SQLite's online `.backup` API (safe while the platform is writing),
runs `PRAGMA integrity_check`, counts tables, gzips the copy and keeps 14 days:

```bash
sudo systemctl start qriosera-backup.service     # run one now
sudo journalctl -u qriosera-backup.service -n 20 --no-pager
sudo ls -lh /opt/qriosera-platform/backups/
```

Restore a backup only while the platform is stopped:

```bash
cd /opt/qriosera-platform
sudo docker compose down
gunzip -c /opt/qriosera-platform/backups/qriosera-<timestamp>.db.gz | sudo tee data/qriosera.db >/dev/null
sudo chown 1001:1001 data/qriosera.db
sudo docker compose up -d
```

The backups are local to the host. Copy them off-host (or move to hosted libSQL/Turso) if
you need to survive losing the instance itself.

### Official Showcase examples

The six starter stories on `/showcase` are rows with `user_id = "official"` and author
`QrioSera`. They are rendered with an **Official example** badge and cannot be removed through
the owner-only delete route. Generate their SQL locally (through the public model endpoint):

```bash
npm run seed:showcase -- --out showcase-seed.sql
```

The script calls `/generate` for each prompt, recounts tokens with the platform tokenizer and
writes `INSERT OR IGNORE` statements with fixed `pub_official_*` ids and dates spaced over the
past few days. Upload and apply once on the host:

```powershell
scp -4 -i $key showcase-seed.sql ubuntu@qriosera.duckdns.org:/tmp/showcase-seed.sql
ssh -4 -i $key ubuntu@qriosera.duckdns.org "sudo sqlite3 /opt/qriosera-platform/data/qriosera.db < /tmp/showcase-seed.sql"
```

Re-running the file only inserts missing rows, so it is safe to apply again after adding new
stories to the script. `--base-time` anchors the dates and `--upstream` selects another model
server; `sqlite3` is installed by `provision.sh`.

### Health watchdog

`qriosera-health.timer` runs `health-watch.sh` every two minutes. It probes four endpoints:

- platform on loopback (`http://127.0.0.1:3000/api/health`)
- model server on loopback (`http://127.0.0.1:7860/health`)
- platform over public HTTPS (`/api/health`)
- model server over public HTTPS (`/health`)

State transitions are logged to the journal and echoed on failure; no log line is written
while the state stays the same. To send alerts without paying for a monitoring service, put
either or both of these in `/opt/qriosera-platform/monitor.env` (mode `600`):

```bash
ALERT_WEBHOOK_URL="https://hooks.example.com/your-webhook"
PING_URL="https://hc-ping.com/your-check-id"
```

`ALERT_WEBHOOK_URL` gets a JSON POST on every `up` ↔ `down` transition. `PING_URL` is a
dead-man's-switch ping on each run (`/fail` appended when a probe fails).

```bash
sudo systemctl start qriosera-health.service     # run one now
sudo systemctl list-timers 'qriosera-*'
sudo journalctl -t qriosera-health -n 30 --no-pager
```

The repository's hourly `Uptime` GitHub Actions workflow is an independent external check
(`scripts/smoke.mjs`); a failed run appears in the Actions tab and triggers GitHub's normal
failed-workflow notification. Scheduled workflows can pause after 60 days without repository
activity.

### SSH hardening and firewall

`provision.sh` writes `/etc/ssh/sshd_config.d/10-qriosera-hardening.conf`, which loads before
the cloud image's own drop-in: root login and password/keyboard-interactive auth are off,
public-key auth stays on, `MaxAuthTries 3`, X11 forwarding off, and idle sessions close after
10 minutes. It validates with `sshd -t` before reloading `ssh`.

It also installs fail2ban with the `systemd` backend for `sshd` (five failures in ten
minutes → one-hour ban) and enables UFW allowing only `22/tcp`, `80/tcp`, `443/tcp` and
`443/udp` inbound. Keep the cloud security group limited to the same ports.

```bash
sudo sshd -T | grep -E '^(permitrootlogin|passwordauthentication|maxauthtries) '
sudo ufw status verbose
sudo fail2ban-client status sshd
```

Adding a new SSH key means appending it to `/home/ubuntu/.ssh/authorized_keys`. The
`ubuntu` account has passwordless sudo and Docker access; root login stays disabled.

### DuckDNS IP updater

The host ships with a small updater in `/home/ubuntu/duckdns/`:

- `duck.sh` calls `https://www.duckdns.org/update?domains=qriosera&token=…&ip=` and writes
  the result to `duck.log` (should contain `OK`).
- `token` holds the DuckDNS token (mode `600`) and is never copied to this repository.
- The `ubuntu` crontab runs it every five minutes and 30 seconds after boot (`@reboot`).

```bash
crontab -l
tail -n 5 /home/ubuntu/duckdns/duck.log
getent ahostsv4 qriosera.duckdns.org | head -2
```

Caddy renews the TLS certificate automatically once DNS points at the host.

### Optional GitHub token

The `/model` page and `/api/repo` read the public GitHub API. Without a token the limit is 60
requests/hour per host IP; with a fine-grained read-only token it is 5,000/hour. Add it to
`/opt/qriosera-platform/.env` and recreate the container so the new environment is applied:

```bash
GITHUB_TOKEN=github_pat_...
sudo docker compose -f /opt/qriosera-platform/docker-compose.yml up -d
```

## Updating

```powershell
.\deploy\deploy.ps1                 # rebuild and restart
.\deploy\deploy.ps1 -SkipBuild      # re-ship the current image
```

Data survives updates because it lives in the bind mount, not the container.

### Automated deploy from GitHub Actions

`.github/workflows/deploy.yml` is a manual (`workflow_dispatch`) release workflow. Given a ref
(default `main`), it runs `npm ci` and `npm test`, builds the `linux/amd64` image, saves and
gzips it, uploads it with the compose file, `.env.example` and `deploy/remote.sh` over SSH,
runs `remote.sh` on the host and then verifies production with `npm run smoke` (retried while
the new container starts). It shares `deploy/remote.sh` with `deploy.ps1` and never touches
the model container.

Add these repository secrets under **Settings → Secrets and variables → Actions**:

| Secret | Required | Value |
| --- | --- | --- |
| `DEPLOY_HOST` | yes | `qriosera.duckdns.org` |
| `DEPLOY_USER` | yes | `ubuntu` |
| `DEPLOY_SSH_KEY` | yes | Full private key (including header/footer) whose public key is in `/home/ubuntu/.ssh/authorized_keys` |
| `DEPLOY_KNOWN_HOSTS` | recommended | Pinned host keys from `ssh-keyscan -4 qriosera.duckdns.org` |

Without `DEPLOY_KNOWN_HOSTS` the workflow trusts the key returned by `ssh-keyscan` during
that run and logs a warning; setting it pins the host key. The workflow only runs when
dispatched (it does not deploy on push), has read-only repository permissions and uses a
few minutes of GitHub-hosted runner time per release. Use it when you do not want to build
from the Windows workstation; both paths produce the same deployment.

## Rollback

Each deploy first tags the image that is currently serving as `qriosera-platform:previous`,
then loads the new image as `qriosera-platform:latest`, and finally tags it with the release
version, for example `qriosera-platform:v0.3.2` (`deploy.ps1 -Tag` overrides the label; the
Deploy workflow reads it from `package.json`). List what is on the host with:

```bash
sudo docker images qriosera-platform
```

To roll back to the previous deploy, or to any version tag still on the host, replace
`qriosera-platform:previous` below with that tag:

```bash
cd /opt/qriosera-platform
sudo docker compose down
sudo docker run -d --name qriosera-platform --restart unless-stopped --network host \
  -e HOSTNAME=127.0.0.1 -e PORT=3000 -e QRIOSERA_DATA_DIR=/data \
  -e QRIOSERA_UPSTREAM_URL=http://127.0.0.1:7860 \
  --env-file /opt/qriosera-platform/.env \
  -v /opt/qriosera-platform/data:/data qriosera-platform:previous
```

Version tags keep their images on disk until removed; delete old ones you no longer need with
`sudo docker rmi qriosera-platform:v0.3.0`. To roll back the routing or headers, copy the live
file aside before editing, restore a timestamped backup (on this host `/etc/caddy/Caddyfile.bak`
holds the previous platform config) and reload Caddy; the model server is untouched by the
platform deploy. To roll back host scripts, check out the previous commit and re-run
`sudo bash deploy/host/provision.sh`.

## Operations

```bash
sudo docker logs -f qriosera-platform        # application logs
sudo docker compose -f /opt/qriosera-platform/docker-compose.yml ps
sudo systemctl status caddy
sudo systemctl list-timers 'qriosera-*'
sudo ls -lh /opt/qriosera-platform/backups/
```

Container logs use Docker's `json-file` driver capped at three 10 MB files, so a crash loop
cannot fill the root disk. `provision.sh` writes the backup/watchdog scripts and units; the
compose file is replaced on each deploy.

Caddy sets `Strict-Transport-Security`, `Content-Security-Policy` (the same static policy the app's
proxy sends; the string is mirrored verbatim from `src/lib/security-headers.ts` and a test checks
they match), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
`Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera, microphone,
geolocation, payment and USB disabled) and `Cross-Origin-Opener-Policy: same-origin` on every
route, and removes the `Server` header. After editing `deploy/Caddyfile`, copy it to
`/etc/caddy/Caddyfile`, run `sudo caddy validate --config /etc/caddy/Caddyfile` and reload Caddy.
Check the headers with `curl -sI https://qriosera.duckdns.org/`.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `502` from the site | `sudo docker ps` — is `qriosera-platform` running? `sudo docker logs qriosera-platform` |
| `/health` returns the platform, not the model | The Caddy `@model path /generate /health` matcher is missing; reload the Caddyfile |
| Generations return `502 upstream_unreachable` | `curl -s http://127.0.0.1:7860/health` on the host; the model container may be restarting |
| Login works but the dashboard redirects to `/login` | The cookie is `Secure` only over HTTPS; use the public HTTPS origin, not the container port |
| GitHub panels are empty | The GitHub API may be rate-limited (60/h without `GITHUB_TOKEN`); the pages fall back to static facts |
| Accounts disappeared after a redeploy | The `/data` volume was not mounted; check `docker inspect qriosera-platform` |
| Host feels sluggish or OOMs | `free -m`, `swapon --show`, `sudo journalctl -k | grep -i oom`; re-run `provision.sh` if swap is missing |
| Watchdog reports down | `sudo journalctl -t qriosera-health -n 20 --no-pager`, then run `npm run smoke` from your machine |

## Environment

See [`deploy/.env.example`](.env.example). The important values:

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Canonical origin in metadata, docs snippets and OpenAPI |
| `QRIOSERA_UPSTREAM_URL` | Loopback URL of the model container (`http://127.0.0.1:7860`) |
| `DEMO_RATE_SALT` | Salt for hashed demo-client identifiers |
| `GITHUB_TOKEN` | Optional; raises the GitHub API budget for `/model` and `/api/repo` |
| `TOTP_ENCRYPTION_KEY` | Optional; key material for encrypting stored 2FA secrets at rest (`openssl rand -hex 32`). Falls back to `DEMO_RATE_SALT` |
| `MODERATION_TOKEN` | Optional; enables `POST /api/showcase/:id/moderate` via the `x-moderation-token` header. Unset → `503 moderation_unconfigured` |
| `QRIOSERA_DATA_DIR` | SQLite directory (`/data` in the container) |

External to `.env`, `/opt/qriosera-platform/monitor.env` accepts optional `ALERT_WEBHOOK_URL`
and `PING_URL` for the host watchdog.

Append new production values to `/opt/qriosera-platform/.env` (keep mode `600`) and recreate the
container with `sudo docker compose -f /opt/qriosera-platform/docker-compose.yml up -d`. Example
for the two v0.5.0 variables:

```bash
printf 'TOTP_ENCRYPTION_KEY=%s\nMODERATION_TOKEN=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" \
  | sudo tee -a /opt/qriosera-platform/.env >/dev/null
sudo chmod 600 /opt/qriosera-platform/.env
```

Moderation hook usage (operator only):

```bash
curl -s -X POST https://qriosera.duckdns.org/api/showcase/pub_xxx/moderate \
  -H "x-moderation-token: $MODERATION_TOKEN" -H 'Content-Type: application/json' \
  -d '{"action":"hide","reason":"Spam"}'
```

`totp_secret` values are encrypted with `TOTP_ENCRYPTION_KEY`; rotating the key makes existing
TOTP secrets unreadable (accounts can still sign in with a recovery code, turn 2FA off with their
password and re-enroll), so treat it as long-lived.

`TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` remain supported if you ever move the database off
the host; when set they take precedence over the local file.
