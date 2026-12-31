#!/bin/sh
set -eu

BACKUP_DIR="${BACKUP_DIR:-/backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%d_%H%M%S)"
FILENAME="${BACKUP_DIR}/wpcsc_quiz_${TIMESTAMP}.sql.gz"

mkdir -p "$BACKUP_DIR"

echo "[backup] Starting pg_dump to ${FILENAME}"
pg_dump --format=plain --no-owner --no-acl | gzip -9 > "${FILENAME}.tmp"
mv "${FILENAME}.tmp" "${FILENAME}"

# Verify archive integrity
gzip -t "${FILENAME}"
echo "[backup] Verified ${FILENAME} ($(du -h "${FILENAME}" | cut -f1))"

# Remove backups older than retention window
find "$BACKUP_DIR" -name "wpcsc_quiz_*.sql.gz" -type f -mtime +"${RETENTION_DAYS}" -delete
echo "[backup] Cleaned backups older than ${RETENTION_DAYS} days"
