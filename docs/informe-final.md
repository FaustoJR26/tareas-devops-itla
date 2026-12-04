<div class="portada">
<div class="inst">ITLA — Instituto Tecnológico de las Américas</div>
<div class="materia">Electiva 1</div>
<div class="titulo">Práctica Final:<br/>Diseño e Implementación de Pipeline DevOps</div>
<div class="subtitulo">Aplicación “Tareas DevOps”: CI/CD con GitHub Actions, Docker y monitoreo con Prometheus, Grafana y Loki</div>
<table class="datos">
<tr><th>Profesor</th><td>Michael Grullon</td></tr>
<tr><th>Integrantes</th><td>Fausto Jr. Silverio — 2025-1192<br/>Adael Pineda — 2025-1127<br/>Kelvin Garcia Vargas — 2024-1606<br/>Florianni Eckeila Moreno Castillo — 2025-2014</td></tr>
<tr><th>Repositorio</th><td>https://github.com/COMPLETAR_USUARIO/COMPLETAR_REPO</td></tr>
<tr><th>Fecha de entrega</th><td>Sábado 5 de diciembre de 2026</td></tr>
</table>
</div>

<!-- TOC -->

# 1. Introducción

## 1.1 Problema
En muchos equipos pequeños el ciclo “programar → probar → desplegar” es manual: las pruebas se ejecutan cuando alguien se acuerda, las imágenes se construyen en la laptop de un desarrollador, los despliegues se hacen copiando archivos y nadie se entera de una caída hasta que un usuario se queja. Esto produce errores en producción, despliegues lentos y riesgosos, y falta de visibilidad.

## 1.2 Objetivo general
Diseñar e implementar un **pipeline DevOps completo, automatizado y gratuito** para una aplicación web, que cubra integración continua, pruebas, análisis de seguridad, contenedores, publicación de imágenes, despliegue automatizado y monitoreo con métricas, logs centralizados y alertas.

## 1.3 Objetivos específicos
1. Extender la plantilla del curso a una API REST CRUD con persistencia en SQLite y frontend.
2. Automatizar en GitHub Actions: lint → pruebas unitarias → integración → seguridad → build → push a ghcr.io → despliegue.
3. Alcanzar una cobertura de pruebas ≥ 80 % y bloquear el pipeline si baja.
4. Empaquetar la app en una imagen Docker multi-stage, no root y con HEALTHCHECK.
5. Levantar con Docker Compose la app junto a Prometheus, Grafana, Loki y un colector de logs.
6. Definir alertas versionadas y documentar cómo responder a cada una.

## 1.4 Alcance y restricciones
- Todo debía ser **gratuito**: repositorio público en GitHub, GitHub Actions, GitHub Container Registry. Sin Azure ni Azure DevOps.
- Aplicación de una sola instancia (SQLite es suficiente para ese escenario).

# 2. Arquitectura

```mermaid
flowchart TB
    U[Usuario] -->|HTTP :3000| APP
    subgraph Docker Compose
        APP[tareas-app<br/>Node.js 22 + Express]
        DB[(SQLite<br/>volumen app-data)]
        PROM[Prometheus :9090<br/>reglas de alerta]
        LOKI[Loki :3100]
        ALLOY[Grafana Alloy]
        GRAF[Grafana :3001]
        APP --- DB
        PROM -->|scrape /metrics| APP
        ALLOY -->|stdout JSON| APP
        ALLOY --> LOKI
        GRAF --> PROM
        GRAF --> LOKI
    end
    subgraph GitHub
        GH[Repositorio] --> GA[GitHub Actions] -->|latest + SHA| GHCR[(ghcr.io)]
    end
    GHCR -->|docker pull| APP
```

| Componente | Tecnología | Rol |
|---|---|---|
| Aplicación | Node.js 22, Express 4 | API REST + frontend estático + `/health` + `/metrics` |
| Base de datos | SQLite (`better-sqlite3`) en volumen Docker | Persistencia de tareas |
| CI/CD | GitHub Actions | Automatización de calidad, seguridad, build y despliegue |
| Registro de imágenes | GitHub Container Registry | Almacena las imágenes con tag `latest` y SHA |
| Métricas y alertas | prom-client + Prometheus 3.16 | Recolección cada 15 s y evaluación de 4 reglas |
| Logs | pino → Grafana Alloy 1.22 → Loki 3.7 | Logs JSON centralizados y consultables |
| Visualización | Grafana 12.4 | Dashboard y datasources provisionados como código |

**Justificación de SQLite (frente a MongoDB):** no requiere un servidor adicional, la base es un solo archivo fácil de respaldar dentro de un volumen, las consultas son transaccionales y, para una aplicación de una instancia, el rendimiento es más que suficiente. MongoDB añadiría otro contenedor, más memoria y autenticación sin aportar ventajas a este caso.

# 3. Aplicación web

## 3.1 Funcionalidades
- CRUD de tareas: crear, listar (con filtro `?completada=`), ver, reemplazar (PUT), actualizar parcialmente (PATCH) y eliminar.
- Validación de entradas (título obligatorio de hasta 120 caracteres, descripción de hasta 1000, `completada` booleano, ids enteros positivos) con mensajes en español.
- Manejo centralizado de errores: los 500 nunca exponen detalles internos al cliente; el detalle queda en el log.
- `/health` verifica también la base de datos (devuelve 503 si no responde).
- Seguridad: `helmet` (Content-Security-Policy y otras cabeceras), límite de 100 KB en el cuerpo JSON, sin cabecera `X-Powered-By`.
- Endpoints de demostración (`/api/debug/error` y `/api/debug/lento`) **desactivados por defecto**; solo se activan con `ENABLE_CHAOS=true` para el simulacro de alertas.

## 3.2 API REST

| Método | Ruta | Respuestas |
|---|---|---|
| GET | `/health` | 200 / 503 |
| GET | `/metrics` | 200 (formato Prometheus) |
| GET | `/api/tareas` | 200 / 400 |
| GET | `/api/tareas/:id` | 200 / 400 / 404 |
| POST | `/api/tareas` | 201 / 400 |
| PUT | `/api/tareas/:id` | 200 / 400 / 404 |
| PATCH | `/api/tareas/:id` | 200 / 400 / 404 |
| DELETE | `/api/tareas/:id` | 204 / 400 / 404 |

## 3.3 Diseño del código
La app se crea con una función fábrica `createApp({ db, logger, metrics })` (**inyección de dependencias**). Así las pruebas usan una base SQLite temporal, un logger en memoria y un registro de métricas propio, y `server.js` usa los reales. Capas: rutas → validación → repositorio (SQL con sentencias preparadas, lo que previene inyección SQL) → SQLite.

**Evidencia — frontend servido por Express:**

![Frontend de la aplicación](evidencias/01-app-frontend.png)

# 4. Repositorio Git

- Estructura limpia: `src/`, `public/`, `tests/unit`, `tests/integration`, `monitoring/`, `scripts/`, `docs/`, `.github/`.
- Archivos de gobierno: `.gitignore`, `.dockerignore`, `.gitattributes` (fuerza LF para los scripts), `.editorconfig`, `.env.example`, `LICENSE` (MIT), plantilla de Pull Request, plantilla de issues y `dependabot.yml`.
- Ramas: `main` (producción: publica y despliega) y `develop` (integración: CI completo sin publicar). Las funcionalidades se desarrollan en `feature/*` y entran por Pull Request.
- Commits con **Conventional Commits** (`feat:`, `fix:`, `test:`, `ci:`, `docs:`, `chore:`). El historial entregado se construyó con este formato; ver `git log --oneline`.

# 5. Pipeline CI/CD

```mermaid
flowchart TB
    A[push / PR] --> L[1 Lint] --> UT[2 Unitarias] --> IT[3 Integración<br/>cobertura ≥80%]
    IT --> SA[4a npm audit]
    IT --> CQ[4b CodeQL]
    SA --> DB[5 Build Docker<br/>+ Trivy]
    CQ --> DB
    DB -->|solo main| P[6 Push ghcr.io]
    P --> D[7 Deploy + smoke test]
```

| # | Job | Qué hace | Falla si… |
|---|---|---|---|
| 1 | lint | `npm ci` (con caché) + ESLint con reglas de seguridad | hay un error o una advertencia |
| 2 | unit-tests | Jest, proyecto `unit`; publica JUnit | falla una prueba |
| 3 | integration-tests | Supertest + SQLite real; cobertura global; artifact `coverage-report` | falla una prueba o la cobertura < 80 % |
| 4a | security-audit | `npm audit` de producción; audit completo informativo; reporte ESLint | vulnerabilidad high/critical en producción |
| 4b | codeql | Análisis SAST `security-and-quality` → pestaña *Security* | error del análisis |
| 5 | docker-build | Buildx con caché GHA; prueba HEALTHCHECK y usuario no root; Trivy | imagen no *healthy*, corre como root o CVE CRITICAL corregible |
| 6 | docker-push | Solo en push a `main`: publica `latest` y SHA con `GITHUB_TOKEN` | error de login/push |
| 7 | deploy | `docker pull` de la imagen por SHA, `docker compose up`, smoke test, deploy hook opcional de Render | el smoke test falla |

**Buenas prácticas aplicadas:** caché de npm y de capas Docker, `permissions: contents: read` global y permisos elevados solo en los jobs que los necesitan (`packages: write`, `security-events: write`), secretos únicamente vía GitHub Secrets (`GITHUB_TOKEN` y el opcional `RENDER_DEPLOY_HOOK_URL`), `concurrency` para cancelar ejecuciones obsoletas, `timeout-minutes` en cada job y badges de estado en el README.

**Decisión de despliegue:** se eligió un entorno efímero en el runner que levanta el **mismo** `docker-compose.yml` con la imagen recién publicada y ejecuta un smoke test. Es gratuito, no depende de cuentas externas ni de planes gratuitos cambiantes y valida exactamente lo que se usa en local y en la demo. El despliegue público en Render queda como paso opcional activado por secreto (su disco gratuito es efímero, por lo que SQLite perdería los datos). La explicación completa está en `docs/pipeline.md`.

**Validación:** el workflow se validó con `actionlint` 1.7.12 (incluye shellcheck): **0 errores**.

# 6. Pruebas automatizadas

| Tipo | Herramienta | Archivos | Qué cubren |
|---|---|---|---|
| Unitarias | Jest 30 | `tests/unit/*.test.js` (6 suites) | validación, configuración, métricas, logger, repositorio (SQLite en memoria), manejador de errores |
| Integración | Jest + Supertest | `tests/integration/*.test.js` (2 suites) | CRUD completo contra un archivo SQLite real, filtros, validaciones, 404/400/500, JSON mal formado, cabeceras de seguridad, `/health` con BD caída, `/metrics`, logs JSON y endpoints de demo |
| Estático | ESLint 9 + plugin de seguridad | todo el repo | errores, malas prácticas y patrones inseguros |
| Seguridad | npm audit, CodeQL, Trivy | dependencias, código e imagen | CVEs conocidos y vulnerabilidades en el código |

**Resultado local (4 de diciembre de 2026):** 8 suites, **54 pruebas en verde**, `npm run lint` sin errores ni advertencias.

| Métrica de cobertura | Resultado | Umbral |
|---|---|---|
| Sentencias | 100 % (216/216) | 80 % |
| Ramas | 98,14 % (159/162) | 80 % |
| Funciones | 97,43 % (38/39) | 80 % |
| Líneas | 100 % (196/196) | 80 % |

**Evidencia — reporte de cobertura de Jest:**

![Reporte de cobertura](evidencias/06-cobertura-jest.png)

# 7. Contenedores Docker

- **Dockerfile multi-stage:** la etapa `deps` instala solo dependencias de producción con `npm ci --omit=dev` (con herramientas de compilación por si `better-sqlite3` no tuviera binario precompilado); la etapa `runtime` parte de `node:22-alpine` limpio y copia únicamente `node_modules`, `src`, `public` y `package.json`. Las herramientas de compilación no llegan a la imagen final.
- **Usuario no root** (`USER node`, uid 1000), verificado en el pipeline con `id -u`.
- **HEALTHCHECK** cada 15 s contra `/health`; Docker Compose espera a que la app esté *healthy* antes de arrancar Prometheus.
- **Volumen** `app-data` montado en `/app/data` para SQLite.
- **Apagado ordenado:** la app atiende `SIGTERM`, deja de aceptar conexiones y cierra la BD.
- `docker-compose.yml` levanta 5 servicios en una red propia: `app`, `prometheus`, `grafana`, `loki` y `alloy`, con versiones fijadas (no `latest`).

**Verificaciones realizadas:**

| Prueba | Resultado |
|---|---|
| `docker build` | OK |
| `docker compose up -d --build` | 5 contenedores *Up*, app *healthy* |
| Usuario del proceso | `node` |
| Persistencia: recrear el contenedor de la app con una imagen nueva | las 359 tareas existentes se conservaron |
| Simulación del job *deploy* (`APP_IMAGE=... docker compose up -d --no-build` + smoke test) | smoke test superado |
| Rollback a otra imagen etiquetada | contenedor con la imagen anterior y smoke test superado |
| Backup en caliente y restauración | estado restaurado; escrituras OK después de corregir el script (ver lección 11) |

# 8. Monitoreo

## 8.1 Métricas
Con `prom-client` la app expone: `http_requests_total` (por método, ruta y código), `http_request_duration_seconds` (histograma de latencia), `http_errors_total` (4xx/5xx), métricas de proceso (memoria residente, heap, *event loop lag*), `tareas_total` y `app_info{version}`. Las rutas se etiquetan con su **patrón** (`/api/tareas/:id`) para mantener baja la cardinalidad.

**Evidencia — extracto real de `curl http://localhost:3000/metrics` (stack en Docker, 4-dic-2026):**

```
process_resident_memory_bytes 84459520
nodejs_eventloop_lag_p99_seconds 0.010354687
nodejs_heap_size_used_bytes 12500592
http_requests_total{method="GET",route="/api/tareas",status_code="200"} 2
http_requests_total{method="POST",route="/api/tareas",status_code="201"} 4
http_requests_total{method="GET",route="/api/tareas",status_code="304"} 1
http_request_duration_seconds_bucket{le="0.005",method="GET",route="/api/tareas",status_code="200"} 2
http_request_duration_seconds_count{method="GET",route="/api/tareas",status_code="200"} 2
http_request_duration_seconds_bucket{le="0.005",method="GET",route="/api/tareas",status_code="304"} 1
http_request_duration_seconds_count{method="GET",route="/api/tareas",status_code="304"} 1
http_errors_total{method="GET",route="unmatched",status_code="404",class="4xx"} 1
tareas_total{estado="completada"} 2
tareas_total{estado="pendiente"} 2
app_info{version="local"} 1
```

## 8.2 Logs centralizados
`pino` escribe una línea JSON por petición (`requestId`, método, ruta, código, duración en ms, nivel). Grafana Alloy descubre los contenedores con la etiqueta `logging=alloy`, lee su salida por la API de Docker, extrae `level` como etiqueta y los envía a Loki. Se eligió **Alloy en lugar de Promtail** porque Promtail llegó a fin de vida y Alloy es su reemplazo oficial.

## 8.3 Dashboard provisionado
`monitoring/grafana/dashboards/tareas-dashboard.json` se carga automáticamente al iniciar Grafana, junto con los datasources de Prometheus y Loki. Contiene 17 elementos: estado, req/s, % errores 5xx, latencia p95, memoria, alertas activas, peticiones por ruta, latencia p50/p95/p99, errores por ruta, memoria, tareas, *event loop lag* y dos paneles de logs.

**Evidencia — dashboard durante el simulacro de alertas (tráfico con errores y latencia):**

![Dashboard de Grafana](evidencias/02-grafana-dashboard.png)

## 8.4 Alertas
Reglas en `monitoring/prometheus/alerts.yml`, validadas con `promtool check config` (“SUCCESS: 4 rules found”):

| Alerta | Expresión (resumen) | `for` | Probada |
|---|---|---|---|
| AppCaida | `up{job="tareas-api"} == 0` | 1 m | Sí: *firing* ~90 s después de `docker compose stop app` |
| TasaErroresAlta | 5xx / total > 5 % (5 m) | 1 m | Sí: *firing* con 49 % de errores simulados |
| LatenciaAlta | p95 > 0,5 s (5 m) | 2 m | Sí: *firing* con p95 de 1,6–2,4 s |
| MemoriaAlta | RSS > 256 MiB | 5 m | Regla cargada (uso real ≈ 90 MiB, no se forzó) |

**Evidencia — alertas en Prometheus (AppCaida y LatenciaAlta en *firing*):**

![Alertas en Prometheus](evidencias/03-prometheus-alertas.png)

**Evidencia — Grafana con la app detenida:**

![App caída en Grafana](evidencias/05-grafana-app-caida.png)

**Evidencia — targets de Prometheus:**

![Targets de Prometheus](evidencias/04-prometheus-targets.png)

# 9. Despliegue y operaciones

- **Despliegue:** automático al hacer merge a `main` (job 7) o manual con `APP_IMAGE=<imagen:sha> docker compose up -d --no-build`.
- **Rollback:** redesplegar el tag SHA anterior (minutos) o `git revert` + push (deja rastro y pasa por todo el pipeline).
- **Backup:** `scripts/backup-db.sh` usa la API de backup de SQLite (consistente en caliente); `scripts/restore-db.sh` restaura y corrige permisos.
- **Runbook por alerta** y checklist operativo (antes y después de desplegar, diario, semanal, incidentes) en `docs/manual-operaciones.md`.

# 10. Lecciones aprendidas (resumen)

1. Versionar el `package-lock.json` (la plantilla lo ignoraba) es requisito para builds reproducibles y para la caché.
2. Mantener el runtime con soporte: migramos de Node 20 (fin de vida) a Node 22 LTS.
3. Elegir herramientas vigentes: Grafana Alloy en lugar de Promtail; CodeQL v4 en lugar de v3.
4. Las acciones de terceros son código que corre con tus secretos: el ataque a `trivy-action` de marzo 2026 nos llevó a fijar una versión no afectada y a usar permisos mínimos.
5. Los logs estructurados aceleran el diagnóstico: encontramos en minutos un bug real del script de restauración (BD de solo lectura en Git Bash) y una etiqueta de ruta incorrecta en errores.
6. Para probar una alerta hay que entender su fórmula: el primer simulacro de latencia no alcanzaba el p95.

El detalle de los 15 problemas encontrados está en `docs/lecciones-aprendidas.md`.

# 11. Conclusiones

Se construyó un pipeline DevOps completo y gratuito que, ante cada cambio, verifica calidad (ESLint), funcionamiento (54 pruebas, cobertura ~98–100 %), seguridad (npm audit, CodeQL, Trivy, reglas de ESLint), construye una imagen Docker segura (multi-stage, no root, HEALTHCHECK), la publica con trazabilidad por SHA y la despliega con verificación automática. La operación queda cubierta con métricas, logs centralizados, un dashboard versionado y alertas probadas en un simulacro real, además de procedimientos de rollback y backup verificados.

El principal aprendizaje fue que DevOps no es solo automatizar: es poder **detectar, entender y revertir** problemas rápidamente. Las herramientas de observabilidad nos ayudaron a encontrar errores propios durante la construcción, que es justamente lo que harían en producción.

**Trabajo futuro:** Alertmanager con notificaciones (correo o Discord), pruebas *end-to-end* y de carga en el pipeline, fijar acciones por SHA y un entorno de despliegue persistente con URL pública.

# Anexo A. Evidencias del pipeline en GitHub

Las siguientes capturas solo se pueden tomar después de subir el repositorio a GitHub (ver `CHECKLIST-ENTREGA.md`). Insertarlas aquí antes de exportar la versión final del informe:

- [COMPLETAR] Captura de *Actions* con la ejecución en verde en `main` (los 8 jobs).
- [COMPLETAR] Captura del artifact `coverage-report` descargable.
- [COMPLETAR] Captura del paquete en *Packages* (ghcr.io) con los tags `latest` y SHA.
- [COMPLETAR] Captura del *Job Summary* del despliegue (imagen desplegada y smoke test).

# Anexo B. Cómo reproducir

```bash
git clone https://github.com/COMPLETAR_USUARIO/COMPLETAR_REPO.git && cd COMPLETAR_REPO
npm ci && npm run lint && npm test
docker compose up -d --build && ./scripts/smoke-test.sh
# App http://localhost:3000 · Prometheus http://localhost:9090 · Grafana http://localhost:3001
```
