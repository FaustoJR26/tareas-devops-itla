# Manual de operaciones (runbook)

Guía para operar **Tareas DevOps** en el día a día: desplegar, revertir, observar, responder a alertas y respaldar la base de datos.

> Convenciones: `IMAGEN=ghcr.io/COMPLETAR_USUARIO/COMPLETAR_REPO`. Los comandos se ejecutan desde la raíz del repositorio (Linux, macOS, WSL o Git Bash).

## 1. Despliegue

### 1.1 Despliegue automático (camino normal)
1. Crear rama `feature/...` desde `develop`, hacer commits convencionales y abrir un PR hacia `develop`.
2. El pipeline corre lint, pruebas, seguridad y build. Con todo en verde se hace *merge*.
3. Abrir un PR de `develop` a `main`. Al hacer *merge*, el pipeline:
   - publica `IMAGEN:latest` e `IMAGEN:<sha-del-commit>` en ghcr.io;
   - despliega el stack con esa imagen y ejecuta el smoke test;
   - (opcional) dispara el deploy hook de Render si existe el secreto `RENDER_DEPLOY_HOOK_URL`.
4. Verificar en *Actions* que el job **7. Despliegue automatizado + smoke test** esté en verde.

### 1.2 Despliegue manual en un servidor con Docker
```bash
git pull origin main
docker login ghcr.io            # solo si el paquete es privado
APP_IMAGE=IMAGEN:<sha> docker compose up -d --no-build
./scripts/smoke-test.sh
```
`docker compose up` recrea solo los servicios cuya configuración o imagen cambió; los datos viven en volúmenes y **no se pierden**.

### 1.3 Verificación posterior (siempre)
- `curl http://localhost:3000/health` → `"estado":"ok"` y `"version"` = SHA desplegado.
- Grafana → dashboard *Tareas API — DevOps ITLA*: estado **ARRIBA**, % errores ≈ 0, p95 < 0,25 s.
- Prometheus → *Alerts*: ninguna en *firing*.

## 2. Rollback

Cada imagen se publica con el **SHA del commit**, así que volver atrás es cambiar el tag.

### Opción A — Rollback inmediato (minutos)
```bash
# 1. Identificar el último SHA bueno (Actions → ejecución verde anterior, o):
git log --oneline -n 10 main
# 2. Desplegar esa imagen
APP_IMAGE=IMAGEN:<sha_bueno> docker compose up -d --no-build app
# 3. Verificar
./scripts/smoke-test.sh
docker inspect -f '{{.Config.Image}}' tareas-app
```

### Opción B — Rollback por Git (deja rastro en el historial)
```bash
git checkout main && git pull
git revert <sha_malo>              # crea un commit que deshace el cambio
git push origin main               # el pipeline vuelve a probar, publicar y desplegar
```

### Opción C — Render (si se usa)
En el panel de Render: *Events* → elegir un deploy anterior → **Rollback**.

> Si el cambio defectuoso modificó la base de datos, restaurar además el último backup (sección 5).

## 3. Logs

Los logs son **JSON estructurado** (pino) y se centralizan en Loki mediante Grafana Alloy.

| Dónde | Cómo |
|---|---|
| Grafana (recomendado) | Dashboard → fila *Logs centralizados*, o *Explore* → datasource **Loki** |
| Terminal | `docker compose logs -f app` |
| Solo errores en terminal | `docker compose logs app --no-log-prefix \| grep '"level":"error"'` |

Consultas LogQL útiles:

| Objetivo | Consulta |
|---|---|
| Todos los logs de la API | `{service="app"} \| json` |
| Errores y advertencias | `{service="app", level=~"error\|warn"} \| json` |
| Peticiones lentas (> 500 ms) | `{service="app"} \| json \| durationMs > 500` |
| Errores 5xx | `{service="app"} \| json \| statusCode >= 500` |
| Seguir una petición | `{service="app"} \| json \| requestId="<id>"` (el id viene en la cabecera `x-request-id`) |
| Errores por minuto | `sum(count_over_time({service="app", level="error"}[1m]))` |

Campos de cada línea: `time`, `level`, `service`, `version`, `requestId`, `method`, `route`, `path`, `statusCode`, `durationMs`, `msg`. Los errores 500 incluyen además `err.type`, `err.message` y `err.stack` (solo en el log, nunca en la respuesta al cliente).

## 4. Métricas

`GET /metrics` (formato Prometheus) — scrapeado cada 15 s.

| Métrica | Tipo | Significado |
|---|---|---|
| `http_requests_total{method,route,status_code}` | counter | Peticiones por ruta |
| `http_request_duration_seconds{...}` | histogram | Latencia (permite p50/p95/p99) |
| `http_errors_total{method,route,status_code,class}` | counter | Respuestas 4xx/5xx |
| `process_resident_memory_bytes`, `nodejs_heap_size_used_bytes` | gauge | Uso de memoria |
| `nodejs_eventloop_lag_p99_seconds` | gauge | Bloqueo del event loop |
| `tareas_total{estado}` | gauge | Tareas pendientes / completadas |
| `app_info{version}` | gauge | Versión desplegada |
| `up{job="tareas-api"}` | (Prometheus) | 1 si el scrape funciona |

Consultas PromQL útiles (Prometheus → *Query* o Grafana → *Explore*):
```promql
sum by (route) (rate(http_requests_total[5m]))                                   # tráfico por ruta
histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket[5m])))  # p95
sum(rate(http_requests_total{status_code=~"5.."}[5m])) / sum(rate(http_requests_total[5m]))  # tasa de error
```

## 5. Alertas: qué hacer

Reglas versionadas en `monitoring/prometheus/alerts.yml`. Se ven en http://localhost:9090/alerts y en el panel *Alertas activas* del dashboard. Estados: **inactive** → **pending** (la condición se cumple pero aún no pasó el `for`) → **firing**.

### Alerta AppCaida
- **Condición:** `up{job="tareas-api"} == 0` durante 1 min. **Severidad:** critical.
- **Impacto:** la aplicación no responde; los usuarios no pueden usarla.
- **Diagnóstico:**
  1. `docker compose ps` → ¿el contenedor `tareas-app` está `Exited` o `unhealthy`?
  2. `docker compose logs --tail=100 app` → buscar el error de arranque (puerto ocupado, BD de solo lectura, variable inválida).
  3. `curl -i http://localhost:3000/health` → ¿`503`? La BD no responde (revisar volumen/permisos).
- **Mitigación:** `docker compose up -d app` (reinicio). Si empezó tras un despliegue → **rollback** (sección 2). Si es la BD → restaurar backup (sección 6).
- **Cierre:** la alerta vuelve a *inactive* al siguiente scrape exitoso.

### Alerta TasaErroresAlta
- **Condición:** más del 5 % de respuestas son 5xx (ventana de 5 min) durante 1 min. **Severidad:** warning.
- **Diagnóstico:**
  1. Grafana → panel *Errores por ruta y código*: ¿qué ruta falla?
  2. Loki: `{service="app", level="error"} | json` → leer `err.message` y `err.stack`.
  3. ¿Coincide con un despliegue reciente? Comparar `app_info{version}` con la hora de inicio.
- **Mitigación:** si viene de un despliegue → rollback; si es la BD (p. ej. `readonly database`, disco lleno) → corregir permisos/espacio; si es tráfico de prueba (`/api/debug/error`) → desactivar `ENABLE_CHAOS`.

### Alerta LatenciaAlta
- **Condición:** p95 > 0,5 s durante 2 min. **Severidad:** warning.
- **Diagnóstico:**
  1. Grafana → *Latencia p50/p95/p99* y *Peticiones por ruta*: ¿qué ruta es lenta?, ¿subió el tráfico?
  2. *Event loop lag*: si es alto, hay trabajo síncrono bloqueando Node.
  3. Loki: `{service="app"} | json | durationMs > 500`.
  4. `docker stats tareas-app` → CPU/memoria del contenedor.
- **Mitigación:** limitar el tráfico abusivo, revisar consultas SQLite (índices), asignar más CPU/memoria o revertir el último cambio.
- **Nota:** la regla usa una ventana de 5 min, por lo que puede seguir en *firing* unos minutos después de resolverse la causa.

### Alerta MemoriaAlta
- **Condición:** memoria residente > 256 MiB durante 5 min. **Severidad:** warning.
- **Diagnóstico:** panel *Uso de memoria*: ¿crece sin parar (fuga) o es un pico por carga?
- **Mitigación:** reinicio controlado (`docker compose restart app`) como medida temporal; investigar la fuga con el heap; fijar un límite de memoria en Compose (`mem_limit`) para proteger al host.

### Probar las alertas (simulacro)
```bash
ENABLE_CHAOS=true docker compose up -d app
./scripts/generar-trafico.sh errores 180     # TasaErroresAlta → firing en ~1-2 min
./scripts/generar-trafico.sh lento 240       # LatenciaAlta → firing en ~2-3 min
docker compose stop app                      # AppCaida → firing en ~1,5 min
docker compose up -d app                     # recuperar (sin ENABLE_CHAOS)
```

## 6. Backup y restauración de la base de datos

La BD es un archivo SQLite en el volumen Docker `tareas-devops_app-data` (`/app/data/tareas.db`).

### Backup (en caliente, sin detener la app)
```bash
./scripts/backup-db.sh ./backups
# -> backups/tareas-AAAAMMDD-HHMMSS.db
```
Usa la API de backup de SQLite (`db.backup()`), que produce una copia **consistente** aunque haya escrituras en curso (no basta con copiar el archivo, porque con WAL los últimos cambios pueden estar en `tareas.db-wal`).

Recomendación: programarlo a diario (cron en Linux / Programador de tareas en Windows), guardar 7 copias diarias + 4 semanales y mantener una copia **fuera del servidor**.

### Restauración
```bash
./scripts/restore-db.sh backups/tareas-AAAAMMDD-HHMMSS.db
./scripts/smoke-test.sh
```
El script detiene la app, borra los archivos WAL/SHM viejos, copia el backup, ajusta el dueño al usuario `node` (uid 1000) y vuelve a arrancar la app (incluso si un paso falla).

### Backup del volumen completo (alternativa)
```bash
docker run --rm -v tareas-devops_app-data:/data -v "$PWD:/backup" alpine \
  tar czf /backup/app-data-$(date +%F).tgz -C /data .
```

## 7. Checklist operativo

### Antes de desplegar
- [ ] PR revisado y aprobado; pipeline en verde (lint, pruebas, cobertura ≥ 80 %, npm audit, CodeQL, Trivy).
- [ ] Commits con formato convencional y `README`/`docs` actualizados si cambia el comportamiento.
- [ ] Backup reciente de la BD (`./scripts/backup-db.sh`).
- [ ] Se conoce el SHA actual (para rollback): `docker inspect -f '{{.Config.Image}}' tareas-app`.

### Después de desplegar
- [ ] Job *deploy* en verde y smoke test superado.
- [ ] `/health` muestra la nueva versión (SHA).
- [ ] Dashboard: estado ARRIBA, errores ≈ 0 %, p95 normal durante 10-15 min.
- [ ] Sin alertas en *firing*.

### Diario
- [ ] Revisar el dashboard y las alertas.
- [ ] Revisar logs de error en Loki.
- [ ] Verificar que el backup diario se generó.

### Semanal
- [ ] Revisar y fusionar los PR de Dependabot (pipeline en verde).
- [ ] Revisar *Security → Code scanning* (CodeQL) y el artifact de Trivy.
- [ ] Probar una restauración de backup en un entorno de prueba.
- [ ] Revisar espacio en disco de los volúmenes (`docker system df -v`).

### Ante un incidente
- [ ] Identificar la alerta y seguir su sección en este manual.
- [ ] Comunicar al equipo (qué pasa, impacto, quién lo atiende).
- [ ] Mitigar primero (rollback/reinicio), investigar después.
- [ ] Documentar causa raíz y acciones en `docs/lecciones-aprendidas.md`.
