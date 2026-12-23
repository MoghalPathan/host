#!/usr/bin/env bash
# Online, verified SQLite backup of the platform database.
# Installed to /opt/qriosera-platform/bin/backup-db.sh and run daily by qriosera-backup.timer.
set -euo pipefail

DB="${QRIOSERA_DB:-/opt/qriosera-platform/data/qriosera.db}"
OUT_DIR="${QRIOSERA_BACKUP_DIR:-/opt/qriosera-platform/backups}"
KEEP_DAYS="${QRIOSERA_BACKUP_KEEP_DAYS:-14}"

umask 077
install -d -m 700 "$OUT_DIR"

if [ ! -f "$DB" ]; then
  echo "backup failed: database not found at $DB" >&2
  exit 1
fi

ts="$(date -u +%Y%m%dT%H%M%SZ)"
work="$OUT_DIR/.qriosera-$ts.db"
final="$OUT_DIR/qriosera-$ts.db.gz"
trap 'rm -f "$work" "$final.tmp"' EXIT

# .backup uses SQLite's online backup API, so it is safe while the platform is writing.
sqlite3 "$DB" ".timeout 5000" ".backup '$work'"

result="$(sqlite3 "$work" 'PRAGMA integrity_check;')"
if [ "$result" != "ok" ]; then
  echo "backup failed: integrity_check returned: $result" >&2
  exit 1
fi
tables="$(sqlite3 "$work" "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%';")"

gzip -9 -c "$work" > "$final.tmp"
mv "$final.tmp" "$final"
chmod 600 "$final"
rm -f "$work"

# Keep two weeks of daily copies by default.
find "$OUT_DIR" -maxdepth 1 -type f -name 'qriosera-*.db.gz' -mtime "+$KEEP_DAYS" -delete

echo "backup ok: $final ($(stat -c %s "$final") bytes, $tables tables)"
