#!/usr/bin/env bash
# Local watchdog for QrioSera Platform + QrioSera-1. Runs every 2 minutes via systemd.
# Exits non-zero when any probe fails and logs state changes to the journal.
#
# Optional /opt/qriosera-platform/monitor.env (mode 600):
#   ALERT_WEBHOOK_URL="https://..."   JSON POST on every state transition
#   PING_URL="https://hc-ping.com/..." dead-man's-switch ping (/fail appended on failure)
set -uo pipefail

ENV_FILE="${QRIOSERA_MONITOR_ENV:-/opt/qriosera-platform/monitor.env}"
if [ -r "$ENV_FILE" ]; then
  # shellcheck disable=SC1090
  . "$ENV_FILE"
fi

PUBLIC_ORIGIN="${QRIOSERA_MONITOR_ORIGIN:-https://qriosera.duckdns.org}"
STATE_DIR="${QRIOSERA_MONITOR_STATE_DIR:-/var/lib/qriosera-health}"
STATE_FILE="$STATE_DIR/state"
install -d -m 700 "$STATE_DIR" 2>/dev/null || mkdir -p "$STATE_DIR"

failures=()

probe() {
  local name="$1" url="$2" pattern="$3" body
  if body="$(curl -fsS -m 15 --retry 1 --retry-delay 2 "$url" 2>/dev/null)" && printf '%s' "$body" | grep -q "$pattern"; then
    return 0
  fi
  failures+=("$name")
  return 1
}

probe platform-local "http://127.0.0.1:3000/api/health" '"ok":true' || true
probe model-local "http://127.0.0.1:7860/health" '"status":"ok"' || true
probe platform-public "$PUBLIC_ORIGIN/api/health" '"ok":true' || true
probe model-public "$PUBLIC_ORIGIN/health" '"status":"ok"' || true

prev="$(cat "$STATE_FILE" 2>/dev/null || echo unknown)"
now="up"
if [ "${#failures[@]}" -gt 0 ]; then
  now="down:$(IFS=,; echo "${failures[*]}")"
fi

if [ "$now" != "$prev" ]; then
  msg="state $prev -> $now"
  logger -t qriosera-health "$msg"
  echo "$msg"
  if [ -n "${ALERT_WEBHOOK_URL:-}" ]; then
    safe_prev="${prev//\"/}"
    curl -fsS -m 10 -H 'content-type: application/json' \
      -d "{\"service\":\"qriosera\",\"from\":\"${safe_prev}\",\"to\":\"${now}\",\"checked_at\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\"}" \
      "$ALERT_WEBHOOK_URL" >/dev/null 2>&1 || true
  fi
fi
printf '%s' "$now" > "$STATE_FILE"

if [ -n "${PING_URL:-}" ]; then
  if [ "$now" = "up" ]; then
    curl -fsS -m 10 "$PING_URL" >/dev/null 2>&1 || true
  else
    curl -fsS -m 10 "${PING_URL%/}/fail" >/dev/null 2>&1 || true
  fi
fi

if [ "$now" != "up" ]; then
  echo "health check failed: ${failures[*]}" >&2
  exit 1
fi
