#!/usr/bin/env bash
# Nightly backup: MySQL dump + .env + connector DB, gzipped, kept 14 days.
# Install: cp deploy/backup.sh /usr/local/bin/salahslot-backup && chmod 700 /usr/local/bin/salahslot-backup
#          echo '17 3 * * * root /usr/local/bin/salahslot-backup' > /etc/cron.d/salahslot-backup
# Off-server copy (recommended): set RCLONE_REMOTE (e.g. "gdrive:salahslot-backups") after `rclone config`.
set -euo pipefail
DIR=/var/backups/salahslot
APP=/var/www/html/salahslot
STAMP=$(date +%F_%H%M)
mkdir -p "$DIR" && chmod 700 "$DIR"

get() { grep -E "^$1=" "$APP/api/.env" | head -1 | cut -d= -f2- | sed 's/^"//;s/"$//'; }
DB=$(get DB_DATABASE); USER=$(get DB_USERNAME); PASS=$(get DB_PASSWORD); HOST=$(get DB_HOST)

MYSQL_PWD="$PASS" mysqldump -h "${HOST:-127.0.0.1}" -u "$USER" --single-transaction --quick --routines "$DB" | gzip > "$DIR/db_$STAMP.sql.gz"
tar -czf "$DIR/files_$STAMP.tar.gz" -C / "${APP#/}/api/.env" var/lib/salahslot-mcp 2>/dev/null || true
chmod 600 "$DIR"/*_"$STAMP".*

find "$DIR" -type f -mtime +14 -delete
if [[ -n "${RCLONE_REMOTE:-}" ]] && command -v rclone >/dev/null; then
  rclone copy "$DIR" "$RCLONE_REMOTE" --max-age 25h
fi
echo "Backup done: $DIR (*_$STAMP*)"
