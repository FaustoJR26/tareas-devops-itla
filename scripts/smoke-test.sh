#!/usr/bin/env bash
# Post-deployment smoke test. Fails (exit 1) if the deployed stack is not healthy.
# Usage: ./scripts/smoke-test.sh [app_url] [prometheus_url]
set -euo pipefail
APP_URL="${1:-http://localhost:3000}"
PROM_URL="${2:-http://localhost:9090}"
fail() { echo "❌ $*"; exit 1; }
ok()   { echo "✅ $*"; }

echo "Esperando a que $APP_URL/health responda..."
for i in $(seq 1 30); do
  if curl -fsS "$APP_URL/health" > /dev/null 2>&1; then break; fi
  [ "$i" -eq 30 ] && fail "La app no respondió /health a tiempo"
  sleep 2
done
HEALTH=$(curl -fsS "$APP_URL/health")
echo "$HEALTH" | grep -q '"estado":"ok"' || fail "/health no está ok: $HEALTH"
ok "/health -> $HEALTH"

CREATED=$(curl -fsS -X POST -H 'Content-Type: application/json' -d '{"titulo":"smoke-test"}' "$APP_URL/api/tareas")
ID=$(echo "$CREATED" | sed -E 's/.*"id":([0-9]+).*/\1/')
[ -n "$ID" ] || fail "POST /api/tareas no devolvió id"
ok "POST /api/tareas creó la tarea $ID"
curl -fsS "$APP_URL/api/tareas/$ID" | grep -q 'smoke-test' || fail "GET /api/tareas/$ID"
ok "GET /api/tareas/$ID"
curl -fsS -X PATCH -H 'Content-Type: application/json' -d '{"completada":true}' "$APP_URL/api/tareas/$ID" | grep -q '"completada":true' || fail "PATCH"
ok "PATCH /api/tareas/$ID"
CODE=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE "$APP_URL/api/tareas/$ID")
[ "$CODE" = "204" ] || fail "DELETE devolvió $CODE"
ok "DELETE /api/tareas/$ID"

METRICS=$(curl -fsS "$APP_URL/metrics")
echo "$METRICS" | grep -q '^http_requests_total' || fail "/metrics sin http_requests_total"
echo "$METRICS" | grep -q '^process_resident_memory_bytes' || fail "/metrics sin memoria"
ok "/metrics expone métricas Prometheus"

if curl -fsS "$PROM_URL/-/ready" > /dev/null 2>&1; then
  for i in $(seq 1 20); do
    if curl -fsS "$PROM_URL/api/v1/targets" | grep -q '"health":"up"'; then ok "Prometheus scrapea la app (target up)"; break; fi
    [ "$i" -eq 20 ] && fail "Prometheus no logró scrapear la app"
    sleep 3
  done
  RULES=$(curl -fsS "$PROM_URL/api/v1/rules" | grep -o '"type":"alerting"' | wc -l)
  [ "$RULES" -ge 3 ] || fail "Se esperaban >= 3 reglas de alerta, hay $RULES"
  ok "Prometheus cargó $RULES reglas de alerta"
else
  echo "ℹ️  Prometheus no disponible en $PROM_URL; se omite esa verificación"
fi
echo "🎉 Smoke test superado"
