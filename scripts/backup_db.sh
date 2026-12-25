#!/usr/bin/env bash
# Backup PAHMA PostGIS database (or local SQLite dev DB) with timestamp.
set -euo pipefail

BACKUP_DIR="$(cd "$(dirname "$0")/.." && pwd)/backups"
mkdir -p "$BACKUP_DIR"
TS="$(date -u +%Y%m%dT%H%M%SZ)"

if [[ -n "${DATABASE_URL:-}" && "${DATABASE_URL}" == postgres* ]]; then
  echo "Backing up PostgreSQL/PostGIS database..."
  pg_dump "$DATABASE_URL" | gzip > "$BACKUP_DIR/pahma_postgis_${TS}.sql.gz"
  echo "Saved: $BACKUP_DIR/pahma_postgis_${TS}.sql.gz"
elif [[ -f "$(cd "$(dirname "$0")/.." && pwd)/services/api/pahma.db" ]]; then
  cp "$(cd "$(dirname "$0")/.." && pwd)/services/api/pahma.db" "$BACKUP_DIR/pahma_sqlite_${TS}.db"
  echo "Saved: $BACKUP_DIR/pahma_sqlite_${TS}.db"
else
  echo "No database found to back up."
  exit 1
fi
