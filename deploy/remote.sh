#!/usr/bin/env bash
# Host-side half of a platform deploy. Runs on the model host after deploy.ps1 or the Deploy
# workflow has uploaded:
#   /tmp/qriosera-platform.tar.gz          gzipped `docker save` image
#   /tmp/qriosera-platform-compose.yml
#   /tmp/qriosera-platform.env.example
#
# Optional DEPLOY_TAG (e.g. DEPLOY_TAG=v0.3.2 bash /tmp/qriosera-platform-remote.sh) also tags
# the newly loaded image as qriosera-platform:$DEPLOY_TAG for audit and version rollback.
#
# Idempotent: creates /opt/qriosera-platform on first deploy, preserves an existing .env and
# never touches the QrioSera-1 model container.
set -euo pipefail

DEPLOY_TAG="${DEPLOY_TAG:-}"
if [ -n "$DEPLOY_TAG" ] && ! [[ "$DEPLOY_TAG" =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$ ]]; then
  echo "invalid DEPLOY_TAG: $DEPLOY_TAG" >&2
  exit 1
fi

sudo install -d -o ubuntu -g ubuntu /opt/qriosera-platform
# The container runs as uid 1001 (nextjs); SQLite needs to own its directory.
sudo install -d -o 1001 -g 1001 -m 750 /opt/qriosera-platform/data
sudo mv /tmp/qriosera-platform-compose.yml /opt/qriosera-platform/docker-compose.yml
if [ ! -f /opt/qriosera-platform/.env ]; then
  sudo mv /tmp/qriosera-platform.env.example /opt/qriosera-platform/.env
  sudo sed -i "s/replace-with-32-random-bytes-hex/$(openssl rand -hex 32)/" /opt/qriosera-platform/.env
  sudo chmod 600 /opt/qriosera-platform/.env
  echo "created /opt/qriosera-platform/.env - review it"
else
  sudo rm -f /tmp/qriosera-platform.env.example
fi

# Keep the image that is currently serving traffic so rollback can start it again.
# docker load below replaces the :latest tag with the new image.
if sudo docker image inspect qriosera-platform:latest >/dev/null 2>&1; then
  sudo docker tag qriosera-platform:latest qriosera-platform:previous
  echo "tagged current image as qriosera-platform:previous"
fi

gunzip -c /tmp/qriosera-platform.tar.gz | sudo docker load
sudo rm -f /tmp/qriosera-platform.tar.gz
if [ -n "$DEPLOY_TAG" ]; then
  sudo docker tag qriosera-platform:latest "qriosera-platform:$DEPLOY_TAG"
  echo "tagged new image as qriosera-platform:$DEPLOY_TAG"
fi
cd /opt/qriosera-platform
sudo docker compose up -d
sudo docker image prune -f >/dev/null
echo "--- container"
sudo docker ps --filter name=qriosera-platform --format "{{.Status}}"
