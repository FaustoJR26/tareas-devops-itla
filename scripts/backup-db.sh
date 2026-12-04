#!/usr/bin/env bash
# Online backup of the SQLite database stored in the Docker volume.
# Uses SQLite's backup API (better-sqlite3 .backup) so it is consistent while the app runs.
# Usage: ./scripts/backup-db.sh [destination_folder]
set -euo pipefail
# Git Bash on Windows rewrites args like /data/x into C:/Program Files/Git/data/x.
# Disable that conversion (no effect on Linux/macOS).
export MSYS_NO_PATHCONV=1
DEST="${1:-./backups}"
STAMP=$(date +%Y%m%d-%H%M%S)
mkdir -p "$DEST"
docker exec tareas-app node -e "
  const Database = require('better-sqlite3');
  const db = new Database(process.env.DB_PATH, { readonly: true });
  db.backup('/tmp/backup.db').then(() => { db.close(); console.log('backup ok'); })
    .catch((e) => { console.error(e); process.exit(1); });
"
docker cp tareas-app:/tmp/backup.db "$DEST/tareas-$STAMP.db"
docker exec tareas-app rm -f /tmp/backup.db
echo "Backup guardado en $DEST/tareas-$STAMP.db"
