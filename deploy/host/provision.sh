#!/usr/bin/env bash
# Idempotent host setup for qriosera.duckdns.org: swap, database backups, local health
# watchdog, SSH hardening, fail2ban and UFW. Run as root from an extracted deploy bundle:
#
#   sudo bash deploy/host/provision.sh
#
# Expects deploy/systemd/*.service and *.timer one level above this script.
set -euo pipefail

if [ "${EUID:-$(id -u)}" -ne 0 ]; then
  echo "run as root (sudo bash $0)" >&2
  exit 1
fi

ASSET_ROOT="${ASSET_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
COMPOSE_DIR="/opt/qriosera-platform"

echo "==> packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq --no-install-recommends \
  sqlite3 fail2ban python3-systemd ufw ca-certificates curl gzip >/dev/null

echo "==> swap"
if ! swapon --show=NAME --noheadings | grep -qx '/swapfile'; then
  if [ ! -f /swapfile ]; then
    fallocate -l 1G /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=1024 status=none
  fi
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
fi
grep -qE '^/swapfile[[:space:]]' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
printf 'vm.swappiness=20\n' > /etc/sysctl.d/99-qriosera-swap.conf
sysctl -q vm.swappiness=20

echo "==> backup and health scripts"
install -d -m 755 "$COMPOSE_DIR/bin"
install -m 755 "$ASSET_ROOT/host/backup-db.sh" "$COMPOSE_DIR/bin/backup-db.sh"
install -m 755 "$ASSET_ROOT/host/health-watch.sh" "$COMPOSE_DIR/bin/health-watch.sh"
install -d -m 700 "$COMPOSE_DIR/backups"
for unit in "$ASSET_ROOT"/systemd/*.service "$ASSET_ROOT"/systemd/*.timer; do
  install -m 644 "$unit" /etc/systemd/system/
done
systemctl daemon-reload
systemctl enable --now qriosera-backup.timer qriosera-health.timer

echo "==> SSH hardening"
install -d -m 755 /etc/ssh/sshd_config.d
cat > /etc/ssh/sshd_config.d/10-qriosera-hardening.conf <<'EOF'
# Managed by deploy/host/provision.sh (QrioSera Platform).
# Loaded before 60-cloudimg-settings.conf, so these settings win.
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitEmptyPasswords no
PubkeyAuthentication yes
MaxAuthTries 3
X11Forwarding no
ClientAliveInterval 300
ClientAliveCountMax 2
EOF
chmod 644 /etc/ssh/sshd_config.d/10-qriosera-hardening.conf
sshd -t
systemctl reload ssh 2>/dev/null || systemctl reload sshd

echo "==> fail2ban"
cat > /etc/fail2ban/jail.d/sshd.local <<'EOF'
[sshd]
enabled = true
backend = systemd
maxretry = 5
findtime = 10m
bantime = 1h
EOF
systemctl enable fail2ban >/dev/null 2>&1 || true
systemctl restart fail2ban
for _ in 1 2 3 4 5; do
  fail2ban-client status sshd >/dev/null 2>&1 && break
  sleep 1
done
fail2ban-client status sshd >/dev/null

echo "==> UFW"
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw allow 22/tcp comment 'SSH' >/dev/null
ufw allow 80/tcp comment 'HTTP' >/dev/null
ufw allow 443/tcp comment 'HTTPS' >/dev/null
ufw allow 443/udp comment 'HTTPS HTTP/3' >/dev/null
ufw --force enable >/dev/null

echo "==> smoke"
systemctl start qriosera-backup.service
systemctl start qriosera-health.service

echo "provision complete:"
echo "  swap:   $(free -m | awk '/^Swap:/ {print $2 " MB"}')"
echo "  ufw:    $(ufw status | head -1)"
echo "  timers: backup=$(systemctl is-active qriosera-backup.timer) health=$(systemctl is-active qriosera-health.timer)"
echo "  backup: $(ls -1t "$COMPOSE_DIR"/backups/qriosera-*.db.gz | head -1)"
echo "  sshd:   $(sshd -T | grep -E '^(permitrootlogin|passwordauthentication|maxauthtries) ' | tr '\n' ' ')"
