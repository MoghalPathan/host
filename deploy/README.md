# Deploying to qriosera.duckdns.org

The public hostname serves two things:

```
                       ┌──────────────────────────────┐
  :443  ──►  Caddy  ──► │ /generate, /health ──► :7860 │  QrioSera-1 FastAPI container
                       │ everything else    ──► :3000 │  QrioSera Platform (Next.js)
                       └──────────────────────────────┘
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
| `/etc/caddy/Caddyfile` | One site block routing the two backends |

The host runs Ubuntu 26.04 with Docker and Caddy already installed. No Node.js is required on
the host — the platform runs from its image.

## First deploy

1. Build and ship from Windows:

   ```powershell
   .\deploy\deploy.ps1
   ```

   This runs `docker build --platform linux/amd64`, saves the image, uploads it, loads it,
   installs the compose file, creates `.env` with a random `DEMO_RATE_SALT` if missing,
   tags the image that was previously live as `qriosera-platform:previous` and starts the
   container.

2. Install the Caddy site block (only needed once):

   ```bash
   sudo cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak
   sudo tee /etc/caddy/Caddyfile < deploy/Caddyfile
   sudo caddy validate --config /etc/caddy/Caddyfile
   sudo systemctl reload caddy
   ```

3. Verify:

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' https://qriosera.duckdns.org/
   curl -s https://qriosera.duckdns.org/api/health
   curl -s https://qriosera.duckdns.org/health            # model server
   curl -s https://qriosera.duckdns.org/v1/models
   curl -s https://qriosera.duckdns.org/api/status | head -c 400
   ```

4. Create an account at `/signup`, create a key at `/dashboard/keys`, then call
   `POST /v1/generations` with it.

## Updating

```powershell
.\deploy\deploy.ps1                 # rebuild and restart
.\deploy\deploy.ps1 -SkipBuild      # re-ship the current image
```

Data survives updates because it lives in the bind mount, not the container.

## Rollback

Each deploy first tags the image that is currently serving as `qriosera-platform:previous`, then
loads the new image as `qriosera-platform:latest`. To roll back to it:

```bash
cd /opt/qriosera-platform
sudo docker compose down
sudo docker run -d --name qriosera-platform --restart unless-stopped --network host \
  -e HOSTNAME=127.0.0.1 -e PORT=3000 -e QRIOSERA_DATA_DIR=/data \
  -e QRIOSERA_UPSTREAM_URL=http://127.0.0.1:7860 \
  --env-file /opt/qriosera-platform/.env \
  -v /opt/qriosera-platform/data:/data qriosera-platform:previous
```

To roll back the routing only, restore `/etc/caddy/Caddyfile.bak` and reload Caddy; the model
server is untouched by the platform deploy.

## Operations

```bash
sudo docker logs -f qriosera-platform        # application logs
sudo docker compose -f /opt/qriosera-platform/docker-compose.yml ps
sudo systemctl status caddy
```

Memory: the host has ~2 GB RAM. The model container is the large consumer; the platform adds
roughly 120–200 MB. If the box starts swapping or the platform is OOM-killed, add swap:

```bash
sudo fallocate -l 1G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `502` from the site | `sudo docker ps` — is `qriosera-platform` running? `sudo docker logs qriosera-platform` |
| `/health` returns the platform, not the model | The Caddy `@model path /generate /health` matcher is missing; reload the Caddyfile |
| Generations return `502 upstream_unreachable` | `curl -s http://127.0.0.1:7860/health` on the host; the model container may be restarting |
| Login works but the dashboard redirects to `/login` | The cookie is `Secure` only over HTTPS; use the public HTTPS origin, not the container port |
| GitHub panels are empty | The GitHub API may be rate-limited (60/h without `GITHUB_TOKEN`); the pages fall back to static facts |
| Accounts disappeared after a redeploy | The `/data` volume was not mounted; check `docker inspect qriosera-platform` |

## Environment

See [`deploy/.env.example`](.env.example). The important values:

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Canonical origin in metadata, docs snippets and OpenAPI |
| `QRIOSERA_UPSTREAM_URL` | Loopback URL of the model container (`http://127.0.0.1:7860`) |
| `DEMO_RATE_SALT` | Salt for hashed demo-client identifiers |
| `GITHUB_TOKEN` | Optional; raises the GitHub API budget for `/model` and `/api/repo` |
| `QRIOSERA_DATA_DIR` | SQLite directory (`/data` in the container) |

`TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` remain supported if you ever move the database off
the host; when set they take precedence over the local file.
