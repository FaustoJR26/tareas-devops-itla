#!/usr/bin/env bash
# Generates traffic to demo the dashboard and alerts.
# Usage: ./scripts/generar-trafico.sh [normal|errores|lento] [segundos] [url]
# "errores" and "lento" require ENABLE_CHAOS=true in the app.
set -euo pipefail
MODO="${1:-normal}"
DURACION="${2:-120}"
URL="${3:-http://localhost:3000}"
FIN=$(( $(date +%s) + DURACION ))
echo "Generando tráfico '$MODO' contra $URL durante ${DURACION}s..."
while [ "$(date +%s)" -lt "$FIN" ]; do
  case "$MODO" in
    lento)
      # Mostly slow requests so that p95 latency goes above 0.5 s.
      for _ in 1 2 3 4 5; do curl -s -o /dev/null "$URL/api/debug/lento?ms=1500" & done
      curl -s -o /dev/null "$URL/api/tareas" || true
      wait
      ;;
    errores)
      curl -s -o /dev/null "$URL/api/tareas" || true
      for _ in 1 2 3; do curl -s -o /dev/null "$URL/api/debug/error" || true; done
      sleep 0.3
      ;;
    *)
      curl -s -o /dev/null "$URL/api/tareas" || true
      curl -s -o /dev/null -X POST -H 'Content-Type: application/json' -d '{"titulo":"carga"}' "$URL/api/tareas" || true
      sleep 0.3
      ;;
  esac
done
echo "Listo."
