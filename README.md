# Tareas DevOps — Práctica Final (Electiva 1, ITLA)

[![CI/CD](https://github.com/COMPLETAR_USUARIO/COMPLETAR_REPO/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/COMPLETAR_USUARIO/COMPLETAR_REPO/actions/workflows/ci.yml)
[![CI develop](https://github.com/COMPLETAR_USUARIO/COMPLETAR_REPO/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/COMPLETAR_USUARIO/COMPLETAR_REPO/actions/workflows/ci.yml?query=branch%3Adevelop)
![Node.js 22](https://img.shields.io/badge/node-22_LTS-339933?logo=node.js)
![Cobertura](https://img.shields.io/badge/cobertura-%E2%89%A580%25-brightgreen)
![Docker](https://img.shields.io/badge/docker-multi--stage-2496ED?logo=docker)
![Licencia MIT](https://img.shields.io/badge/licencia-MIT-blue)

Aplicación web de **gestión de tareas** (API REST + frontend) usada como caso de estudio para diseñar e implementar un **pipeline DevOps completo y gratuito**: integración continua, pruebas automatizadas, análisis de seguridad, contenedores, publicación en GitHub Container Registry, despliegue automatizado y monitoreo con métricas, logs centralizados y alertas.

| | |
|---|---|
| **Institución** | ITLA — Instituto Tecnológico de las Américas |
| **Materia** | Electiva 1 |
| **Profesor** | Michael Grullon |
| **Integrantes** | Fausto Jr. Silverio (2025-1192) · Adael Pineda (2025-1127) · Kelvin Garcia Vargas (2024-1606) · Florianni Eckeila Moreno Castillo (2025-2014) |
| **Repositorio** | `https://github.com/COMPLETAR_USUARIO/COMPLETAR_REPO` |
| **Imagen Docker** | `ghcr.io/COMPLETAR_USUARIO/COMPLETAR_REPO:latest` |

---

## Tabla de contenido
1. [Funcionalidades](#funcionalidades)
2. [Arquitectura](#arquitectura)
3. [Tecnologías](#tecnologías)
4. [Estructura del proyecto](#estructura-del-proyecto)
5. [Cómo ejecutar](#cómo-ejecutar)
6. [Cómo probar](#cómo-probar)
7. [API REST](#api-rest)
8. [Pipeline CI/CD](#pipeline-cicd)
9. [Monitoreo](#monitoreo)
10. [Documentación](#documentación)
11. [Flujo de trabajo Git](#flujo-de-trabajo-git)

---

## Funcionalidades
- **CRUD completo de tareas** (crear, listar, filtrar, ver, editar, completar, eliminar) con validación de entradas.
- **Persistencia en SQLite** (archivo en un volumen Docker → los datos sobreviven a reinicios y redeploys).
- **Frontend** HTML + CSS + JavaScript (sin frameworks) servido por Express.
- **`/health`**: liveness + readiness (verifica que la base de datos responda; devuelve `503` si no).
- **`/metrics`**: métricas Prometheus (peticiones por ruta, latencia, errores, memoria, tareas).
- **Logs estructurados JSON** con `pino`, centralizados en **Loki** y consultables en **Grafana**.
- **Alertas** versionadas en Prometheus: app caída, tasa de errores alta, latencia alta y memoria alta.
- **Seguridad**: cabeceras con `helmet` (CSP), usuario no root en el contenedor, ESLint con reglas de seguridad, CodeQL, `npm audit` y Trivy.

## Arquitectura

```mermaid
flowchart LR
    U[Usuario / Navegador] -->|HTTP :3000| APP

    subgraph Docker Compose
        APP[tareas-app<br/>Node.js 22 + Express<br/>usuario no root]
        DB[(SQLite<br/>volumen app-data)]
        PROM[Prometheus<br/>:9090<br/>reglas de alerta]
        LOKI[Loki<br/>:3100]
        ALLOY[Grafana Alloy<br/>colector de logs]
        GRAF[Grafana<br/>:3001<br/>dashboard provisionado]

        APP --- DB
        PROM -->|scrape /metrics cada 15 s| APP
        ALLOY -->|lee stdout JSON vía Docker API| APP
        ALLOY -->|push| LOKI
        GRAF -->|PromQL| PROM
        GRAF -->|LogQL| LOKI
    end

    subgraph GitHub
        GH[Repositorio] --> GA[GitHub Actions]
        GA -->|push latest + SHA| GHCR[(ghcr.io)]
    end
    GHCR -->|docker pull| APP
```

**Flujo del pipeline:**

```mermaid
flowchart LR
    A[push / PR] --> L[1. Lint<br/>ESLint] --> UT[2. Pruebas<br/>unitarias] --> IT[3. Integración<br/>+ cobertura ≥80%]
    IT --> SA[4a. npm audit]
    IT --> CQ[4b. CodeQL]
    SA --> DB[5. Build Docker<br/>+ Trivy]
    CQ --> DB
    DB -->|solo main| P[6. Push ghcr.io<br/>latest + SHA]
    P --> D[7. Deploy compose<br/>+ smoke test]
```

Detalle de cada job en [docs/pipeline.md](docs/pipeline.md).

## Tecnologías

| Área | Herramienta | Motivo |
|---|---|---|
| Runtime | Node.js 22 LTS | LTS con soporte hasta 2027; la plantilla usaba Node 20, que llegó a fin de vida en abril 2026 |
| Backend | Express 4 | Ligero y conocido por el equipo |
| Base de datos | SQLite (`better-sqlite3`) | Sin servidor extra, archivo único fácil de respaldar; suficiente para una app de una instancia |
| Frontend | HTML/CSS/JS | Sin build step |
| Pruebas | Jest 30 + Supertest | Unitarias e integración contra la API y una BD SQLite real |
| Calidad / SAST | ESLint 9 + `eslint-plugin-security`, CodeQL | Gratis en repos públicos |
| Dependencias / imagen | `npm audit`, Trivy | Detectan CVEs conocidos |
| Contenedores | Docker multi-stage, Docker Compose | Imagen pequeña y no root; stack reproducible |
| CI/CD | GitHub Actions | Gratis en repos públicos |
| Registro | GitHub Container Registry (ghcr.io) | Gratis, integrado con `GITHUB_TOKEN` |
| Métricas / alertas | prom-client + Prometheus 3 | Estándar de la industria |
| Logs | pino → Grafana Alloy → Loki | Alloy es el sucesor oficial de Promtail (Promtail llegó a EOL) |
| Visualización | Grafana 12 | Dashboard y datasources provisionados como código |

## Estructura del proyecto

```
.
├── .github/
│   ├── workflows/ci.yml            # Pipeline CI/CD
│   ├── pull_request_template.md    # Plantilla de PR
│   ├── ISSUE_TEMPLATE/             # Plantilla de reporte de errores
│   └── dependabot.yml              # Actualizaciones automáticas de dependencias
├── src/
│   ├── app.js                      # Fábrica de la app Express (inyección de dependencias)
│   ├── server.js                   # Punto de entrada + apagado ordenado (SIGTERM)
│   ├── config.js                   # Variables de entorno
│   ├── db.js                       # Conexión SQLite + migraciones
│   ├── logger.js                   # Logger JSON (pino)
│   ├── metrics.js                  # Métricas Prometheus (prom-client)
│   ├── validation.js               # Validaciones puras
│   ├── repositories/tareasRepository.js
│   ├── routes/tareas.js            # Endpoints CRUD
│   └── middleware/                 # Observabilidad (logs + métricas) y manejo de errores
├── public/                         # Frontend (index.html, styles.css, app.js)
├── tests/
│   ├── unit/                       # Pruebas unitarias
│   └── integration/                # Supertest + SQLite real
├── monitoring/
│   ├── prometheus/                 # prometheus.yml + alerts.yml
│   ├── grafana/                    # datasources, proveedor y dashboard JSON
│   ├── loki/loki-config.yml
│   └── alloy/config.alloy          # Recolección de logs Docker → Loki
├── scripts/                        # smoke-test, tráfico de demo, backup/restore, configurar-repo
├── docs/                           # Guías, manual de operaciones, pipeline, lecciones
├── Dockerfile                      # Multi-stage, no root, HEALTHCHECK
├── docker-compose.yml              # app + Prometheus + Grafana + Loki + Alloy
├── eslint.config.js · jest.config.js
├── .env.example · .gitignore · .dockerignore · .editorconfig · .gitattributes
└── LICENSE
```

## Cómo ejecutar

> Requisitos: Git, Node.js 22+ y Docker Desktop (o Docker Engine + Compose v2). Detalles y solución de problemas en [docs/guia-instalacion.md](docs/guia-instalacion.md).

### Opción A — Stack completo con Docker (recomendado)
```bash
git clone https://github.com/COMPLETAR_USUARIO/COMPLETAR_REPO.git
cd COMPLETAR_REPO
docker compose up -d --build
```

| Servicio | URL | Credenciales |
|---|---|---|
| App (frontend + API) | http://localhost:3000 | — |
| Prometheus | http://localhost:9090 (alertas en `/alerts`) | — |
| Grafana | http://localhost:3001 | `admin` / `admin` (cámbiala en `.env`) |
| Loki (API) | http://localhost:3100/ready | — |
| Alloy (UI) | http://localhost:12345 | — |

Para la demo de alertas: `ENABLE_CHAOS=true docker compose up -d` (activa `/api/debug/error` y `/api/debug/lento`).

### Opción B — Solo la app con Node.js
```bash
npm ci
npm start          # http://localhost:3000  (BD en ./data/tareas.db)
```

### Opción C — Usar la imagen publicada en ghcr.io
```bash
docker run -d -p 3000:3000 -v tareas-data:/app/data ghcr.io/COMPLETAR_USUARIO/COMPLETAR_REPO:latest
```

## Cómo probar

```bash
npm run lint              # ESLint (0 errores y 0 advertencias permitidas)
npm run test:unit         # pruebas unitarias
npm run test:integration  # pruebas de integración (API + SQLite real)
npm test                  # todo + reporte de cobertura (umbral global 80 %)
npm run audit:prod        # npm audit de dependencias de producción
./scripts/smoke-test.sh   # verificación del stack desplegado (requiere docker compose up)
```

El reporte HTML de cobertura queda en `coverage/index.html` y el JUnit en `reports/junit.xml`. En el pipeline ambos se publican como artifact `coverage-report`.

Resultado local al cierre del proyecto: **54 pruebas en verde**, cobertura **100 % líneas / 98 % ramas**.

## API REST

| Método | Ruta | Descripción | Respuestas |
|---|---|---|---|
| GET | `/health` | Estado de la app y de la BD | 200 / 503 |
| GET | `/metrics` | Métricas en formato Prometheus | 200 |
| GET | `/api/tareas` | Lista tareas (`?completada=true\|false`) | 200 / 400 |
| GET | `/api/tareas/:id` | Obtiene una tarea | 200 / 400 / 404 |
| POST | `/api/tareas` | Crea `{ titulo, descripcion?, completada? }` | 201 / 400 |
| PUT | `/api/tareas/:id` | Reemplaza los campos editables | 200 / 400 / 404 |
| PATCH | `/api/tareas/:id` | Actualiza solo los campos enviados | 200 / 400 / 404 |
| DELETE | `/api/tareas/:id` | Elimina una tarea | 204 / 400 / 404 |

Ejemplo:
```bash
curl -X POST http://localhost:3000/api/tareas -H "Content-Type: application/json" \
     -d '{"titulo":"Configurar pipeline","descripcion":"GitHub Actions"}'
```

## Pipeline CI/CD
- Se ejecuta en **push** y **pull request** sobre `main` y `develop` (y manualmente con *workflow_dispatch*).
- Orden: **lint → unitarias → integración → seguridad (npm audit + CodeQL) → build Docker + Trivy → push a ghcr.io (solo `main`) → despliegue + smoke test**.
- Caché de dependencias npm (`setup-node`) y de capas Docker (`type=gha`).
- `permissions: contents: read` por defecto; cada job pide solo lo que necesita (`packages: write`, `security-events: write`).
- Sin secretos en el código: se usa `GITHUB_TOKEN` y, opcionalmente, el secreto `RENDER_DEPLOY_HOOK_URL`.

Explicación job por job y decisiones técnicas: [docs/pipeline.md](docs/pipeline.md).

## Monitoreo
- **Dashboard** “Tareas API — DevOps ITLA” (carpeta *DevOps ITLA* en Grafana): estado, req/s, % de errores, latencia p50/p95/p99, memoria, tareas, *event loop lag*, alertas activas y logs.
- **Logs** en Grafana → *Explore* → Loki: `{service="app"} | json | statusCode >= 400`.
- **Alertas** (`monitoring/prometheus/alerts.yml`):

| Alerta | Condición | Severidad |
|---|---|---|
| `AppCaida` | `up == 0` durante 1 min | critical |
| `TasaErroresAlta` | > 5 % de respuestas 5xx (ventana 5 min) durante 1 min | warning |
| `LatenciaAlta` | p95 > 0,5 s durante 2 min | warning |
| `MemoriaAlta` | RSS > 256 MiB durante 5 min | warning |

Qué hacer ante cada alerta: [docs/manual-operaciones.md](docs/manual-operaciones.md).

## Documentación
- [Guía de instalación](docs/guia-instalacion.md)
- [Pipeline CI/CD](docs/pipeline.md)
- [Manual de operaciones](docs/manual-operaciones.md)
- [Lecciones aprendidas](docs/lecciones-aprendidas.md)

## Flujo de trabajo Git
- `main`: código en producción; cada push publica la imagen y despliega.
- `develop`: integración; ejecuta todo el CI sin publicar.
- Ramas de trabajo `feature/*`, `fix/*` → PR hacia `develop` → PR de `develop` a `main`.
- Commits con [Conventional Commits](https://www.conventionalcommits.org/es/): `feat:`, `fix:`, `docs:`, `ci:`, `test:`, `chore:`, `refactor:`.

## Licencia
[MIT](LICENSE) © 2026 Fausto Jr. Silverio, Adael Pineda, Kelvin Garcia Vargas y Florianni Eckeila Moreno Castillo.
