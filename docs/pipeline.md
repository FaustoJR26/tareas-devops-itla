# Pipeline CI/CD — explicación detallada

Archivo: [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) · Plataforma: **GitHub Actions** (gratis en repositorios públicos).

## 1. Disparadores

| Evento | Ramas | Qué se ejecuta |
|---|---|---|
| `push` | `main` | Todo el pipeline, incluido push a ghcr.io y despliegue |
| `push` | `develop` | CI completo (lint → build Docker + Trivy), **sin** publicar ni desplegar |
| `pull_request` | hacia `main` o `develop` | CI completo, **sin** publicar ni desplegar |
| `workflow_dispatch` | cualquiera | Ejecución manual desde la pestaña *Actions* |

`concurrency` cancela ejecuciones viejas de la misma rama/PR para no gastar minutos en commits ya superados.

## 2. Diagrama del flujo

```mermaid
flowchart TD
    E([push / pull_request / manual]) --> L

    L["1 · lint<br/>npm ci + ESLint (0 warnings)"] --> U
    U["2 · unit-tests<br/>Jest proyecto unit + JUnit"] --> I
    I["3 · integration-tests<br/>Supertest + SQLite real<br/>cobertura global ≥ 80 % → artifact"] --> SA & CQ
    SA["4a · security-audit<br/>npm audit (prod: falla con high)<br/>reporte ESLint JSON"] --> DB
    CQ["4b · codeql<br/>SAST security-and-quality<br/>→ pestaña Security"] --> DB
    DB["5 · docker-build<br/>Buildx + caché GHA<br/>prueba HEALTHCHECK y no root<br/>Trivy (bloquea CRITICAL)"] --> C{¿push a main?}
    C -- no --> F([fin: CI en verde])
    C -- sí --> P["6 · docker-push<br/>ghcr.io: latest + SHA"]
    P --> D["7 · deploy (environment production)<br/>docker pull imagen:SHA<br/>docker compose up<br/>smoke-test.sh<br/>deploy hook Render (opcional)"]
    D --> OK([fin: desplegado y verificado])
```

## 3. Job por job

### 1 · `lint` — análisis estático
- `actions/checkout@v6` + `actions/setup-node@v6` con **`cache: npm`** (la caché se indexa por el hash de `package-lock.json`).
- `npm ci`: instalación reproducible exactamente según el lockfile.
- `npm run lint` = `eslint . --max-warnings 0`. Usa `@eslint/js` *recommended* + **`eslint-plugin-security`** (detecta `eval`, regex inseguras, rutas de archivo dinámicas, inyección de objetos, etc.). Cualquier advertencia rompe el build.

### 2 · `unit-tests` — pruebas unitarias
- `npm run test:unit` ejecuta el proyecto Jest `unit` (validaciones, configuración, métricas, logger, repositorio con SQLite en memoria, manejador de errores).
- Publica `reports/junit.xml` como artifact `junit-unit`.

### 3 · `integration-tests` — integración + cobertura
- `npm run test:integration`: Supertest levanta la app Express completa contra **un archivo SQLite real en una carpeta temporal** y prueba el CRUD, validaciones, códigos HTTP, `/health` (incluido el `503` con la BD caída), `/metrics`, cabeceras de seguridad y logs JSON.
- `npm run test:ci`: corre toda la suite con cobertura y aplica el **umbral global de 80 %** (`coverageThreshold` en `jest.config.js`). Si la cobertura baja, el job falla.
- Escribe el resumen de cobertura en el *Job Summary* y sube el artifact **`coverage-report`** (HTML, lcov, cobertura XML y JUnit) con retención de 14 días.

### 4a · `security-audit` — dependencias
- `npm run audit:prod` = `npm audit --omit=dev --audit-level=high`: **falla** si una dependencia de producción tiene una vulnerabilidad high/critical.
- `npm audit` completo es **informativo** (emite un *warning* en la UI): las vulnerabilidades de herramientas de desarrollo (Jest) no llegan a la imagen.
- Exporta el reporte de ESLint en JSON como artifact.

### 4b · `codeql` — SAST
- `github/codeql-action@v4` (la v3 queda obsoleta en diciembre 2026) con el conjunto `security-and-quality`.
- Necesita `security-events: write` para publicar los hallazgos en *Security → Code scanning*. Es gratis en repositorios públicos.
- Corre en paralelo con 4a: ambos dependen de las pruebas, y el build espera a los dos.

### 5 · `docker-build` — imagen + escaneo
- `docker/setup-buildx-action@v3` + `docker/build-push-action@v6` con `load: true` (no publica) y **caché de capas `type=gha`**.
- Arranca el contenedor y comprueba que el **HEALTHCHECK** llegue a `healthy` y que el proceso **no corra como root** (`id -u != 0`).
- **Trivy** escanea la imagen: un primer paso genera el reporte HIGH+CRITICAL (artifact `trivy-report`) y un segundo paso **bloquea el pipeline si hay vulnerabilidades CRITICAL con parche disponible** (`ignore-unfixed: true`).
- Se usa `aquasecurity/trivy-action@v0.35.0` con Trivy `v0.69.3`: son las versiones que **no** fueron afectadas por el ataque a la cadena de suministro de marzo 2026 (advisory GHSA-69fq-xp46-6x23). Recomendación de mejora: fijar la acción por SHA de commit.

### 6 · `docker-push` — publicación en ghcr.io (solo `main`)
- Condición: `github.ref == 'refs/heads/main' && github.event_name == 'push'`. Los PR (incluidos los de forks) nunca publican.
- Permisos: `packages: write`. Autenticación con el **`GITHUB_TOKEN` efímero**; no hace falta crear ningún PAT.
- El nombre de la imagen se pasa a minúsculas (`${GITHUB_REPOSITORY,,}`) porque ghcr.io no acepta mayúsculas.
- `docker/metadata-action@v5` genera dos tags: **`latest`** y el **SHA completo del commit** (trazabilidad: cada imagen apunta al commit exacto). La reconstrucción es casi instantánea gracias a la caché GHA.

### 7 · `deploy` — despliegue automatizado + verificación
- `environment: production`: aparece en *Deployments* del repositorio y permite añadir reglas de aprobación si se desea.
- Descarga **la imagen exacta recién publicada** (`ghcr.io/<usuario>/<repo>:<SHA>`) y levanta **todo el stack** (`app + Prometheus + Grafana + Loki + Alloy`) con `docker compose up -d --no-build`.
- Ejecuta `scripts/smoke-test.sh`: espera `/health`, hace un CRUD completo, verifica `/metrics`, que Prometheus tenga el *target* `up` y que haya cargado ≥ 3 reglas de alerta.
- Si existe el secreto **`RENDER_DEPLOY_HOOK_URL`**, llama al deploy hook de Render (despliegue público opcional). Si no existe, el paso se omite sin fallar.
- Si algo falla, imprime los logs de todos los contenedores. Siempre termina con `docker compose down -v`.

## 4. Decisiones técnicas

| Decisión | Alternativas | Por qué |
|---|---|---|
| **GitHub Actions** | Azure DevOps, GitLab CI, Jenkins | Gratis en repos públicos, integrado con ghcr.io y CodeQL, sin servidores que mantener. El enunciado excluye Azure. |
| **Despliegue = entorno efímero con `docker compose` + smoke test** (y deploy hook opcional) | Render / Railway / Fly.io como destino obligatorio | Es la opción **gratuita y 100 % reproducible**: no requiere tarjeta ni cuentas externas, no se “duerme” y valida la misma imagen y el mismo `docker-compose.yml` que se usan en local y en la demo. Los planes gratuitos de PaaS cambian con frecuencia y su disco es efímero (SQLite perdería los datos). Por eso el deploy a Render queda como **paso opcional** activado por secreto. |
| **Cadena secuencial con seguridad en paralelo** | Todo en un solo job | Cada etapa da *feedback* claro en la UI (se ve exactamente qué falló) y respeta el orden pedido; 4a y 4b en paralelo ahorran tiempo. |
| **Reconstruir en `docker-push`** en vez de pasar la imagen entre jobs | `docker save` + artifact | Con la caché `type=gha` la reconstrucción tarda segundos y evita subir/bajar cientos de MB como artifact. |
| **Tag por SHA además de `latest`** | Solo `latest` | Permite **rollback** inmediato a cualquier commit anterior (ver manual de operaciones). |
| **`permissions` mínimos** | Permisos por defecto | Si una acción de terceros se ve comprometida, el token no puede escribir en el repo ni en paquetes salvo en el job que lo necesita. |
| **ESLint con `--max-warnings 0`** | Permitir warnings | Las advertencias de seguridad se revisan y justifican explícitamente en el código (`eslint-disable` con comentario). |
| **Node 22 LTS** | Node 20 (plantilla) | Node 20 llegó a fin de vida (abril 2026); `better-sqlite3` 13 requiere Node ≥ 22. |
| **Umbral de cobertura en Jest** | Revisar el número a mano | El pipeline se pone en rojo automáticamente si la cobertura baja de 80 %. |

## 5. Secretos y variables

| Nombre | Tipo | Obligatorio | Uso |
|---|---|---|---|
| `GITHUB_TOKEN` | automático | sí (lo crea GitHub) | Login en ghcr.io, CodeQL |
| `RENDER_DEPLOY_HOOK_URL` | *Repository secret* | no | Deploy hook de Render |

Ningún secreto se escribe en el código ni en el YAML. Se configuran en *Settings → Secrets and variables → Actions*.

## 6. Artifacts generados

| Artifact | Job | Contenido |
|---|---|---|
| `junit-unit` | unit-tests | Resultados JUnit de las pruebas unitarias |
| `coverage-report` | integration-tests | `coverage/` (HTML, lcov, cobertura) + `reports/junit.xml` |
| `eslint-report` | security-audit | Hallazgos de ESLint en JSON |
| `trivy-report` | docker-build | Vulnerabilidades HIGH/CRITICAL de la imagen |

## 7. Cómo validar el workflow localmente
```bash
# actionlint (incluye shellcheck de los bloques run:)
docker run --rm -v "$PWD:/repo" -w /repo rhysd/actionlint:latest .github/workflows/ci.yml
```
Resultado al cierre del proyecto: **sin errores**.
