#!/bin/sh
set -eu

if [ "$#" -lt 1 ]; then
  echo "Usage: $0 <path-to-backup.sql.gz>"
  exit 1
fi

BACKUP_FILE="$1"

if [ ! -f "$BACKUP_FILE" ]; then
  echo "Error: backup file not found: $BACKUP_FILE"
  exit 1
fi

echo "[restore] Verifying gzip integrity of ${BACKUP_FILE}..."
gzip -t "$BACKUP_FILE"

echo "[restore] Restoring database ${PGDATABASE:-wpcsc_quiz} from ${BACKUP_FILE}..."
gunzip -c "$BACKUP_FILE" | psql --set ON_ERROR_STOP=1
echo "[restore] Restore completed successfully."
