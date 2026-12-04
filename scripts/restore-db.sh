#!/usr/bin/env bash
# Restores a SQLite backup into the Docker volume (stops the app during the copy).
# Works on Linux, macOS and Git Bash on Windows (uses docker cp, no host bind mounts).
# Usage: ./scripts/restore-db.sh backups/tareas-YYYYMMDD-HHMMSS.db
set -euo pipefail
# Git Bash on Windows rewrites args like /data/x into C:/Program Files/Git/data/x.
# Disable that conversion (no effect on Linux/macOS).
export MSYS_NO_PATHCONV=1
FILE="${1:?Indica el archivo de backup}"
[ -f "$FILE" ] || { echo "No existe $FILE"; exit 1; }
VOLUME="tareas-devops_app-data"

docker compose stop app
# Always start the app again, even if a step fails.
trap 'docker compose start app > /dev/null' EXIT

# Remove WAL/SHM files of the old database so SQLite does not mix them with the backup.
docker run --rm -v "$VOLUME:/data" alpine rm -f /data/tareas.db-wal /data/tareas.db-shm
docker cp "$FILE" tareas-app:/app/data/tareas.db
docker run --rm -v "$VOLUME:/data" alpine chown 1000:1000 /data/tareas.db
echo "Restauración completada desde $FILE (la app se reinicia)"
