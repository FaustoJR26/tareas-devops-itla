# Lecciones aprendidas

Problemas **reales** que aparecieron mientras construimos y probamos el proyecto (diciembre 2026), cómo los detectamos y cómo los resolvimos. Están ordenados por el momento en que surgieron.

## Resumen

| # | Problema | Área | Cómo se detectó | Solución |
|---|---|---|---|---|
| 1 | La plantilla ignoraba `package-lock.json` | Git / CI | Revisión del `.gitignore` antes de usar `npm ci` | Versionar el lockfile |
| 2 | Node 20 fuera de soporte y `better-sqlite3` 13 exige Node ≥ 22 | Runtime | `npm view better-sqlite3 engines` | Migrar a Node 22 LTS |
| 3 | Promtail llegó a fin de vida | Logs | Docker Hub: sin versiones nuevas desde mayo 2026 | Usar Grafana Alloy |
| 4 | Ataque a la cadena de suministro de `trivy-action` (marzo 2026) | Seguridad CI | Investigación antes de elegir versiones | Fijar `v0.35.0` + Trivy `v0.69.3` |
| 5 | CodeQL Action v3 queda obsoleta en dic. 2026 | Seguridad CI | Changelog de GitHub | Usar `codeql-action@v4` |
| 6 | El CSP de `helmet` bloqueaba el JavaScript *inline* del frontend | Frontend | Al agregar `helmet` | Mover JS/CSS a archivos externos |
| 7 | Métricas duplicadas al crear varias apps en las pruebas | Pruebas | Diseño de pruebas | Un `Registry` de prom-client por instancia |
| 8 | Advertencias de `eslint-plugin-security` | SAST | `npm run lint` | Refactor o excepción justificada; `--max-warnings 0` |
| 9 | Etiqueta `route` incorrecta en errores (`/` en vez de `/api/tareas`) | Métricas | Lectura de logs en Loki | Guardar la ruta base al entrar al router + prueba |
| 10 | La alerta de latencia no se disparaba en el simulacro | Alertas | Consulta PromQL del p95 | Ajustar el generador de tráfico |
| 11 | La restauración dejaba la BD de solo lectura → errores 500 | Operaciones | Smoke manual tras restaurar | `MSYS_NO_PATHCONV=1`, `docker cp` y `trap` |
| 12 | Vulnerabilidades *moderate* en dependencias de desarrollo | Seguridad | `npm audit` | Política: falla solo en producción con high/critical |
| 13 | Capturas de Grafana salían vacías | Evidencias | Revisión de la imagen | Navegador automatizado que espera a los paneles |
| 14 | Las alertas siguen en *firing* un rato después de la causa | Alertas | Simulacro de `AppCaida` | Documentarlo en el runbook |
| 15 | `actionlint` reportó una variable sin usar (SC2034) | CI | `actionlint` con shellcheck | Renombrar a `_` |
| 16 | Los scripts `.sh` se versionaban sin permiso de ejecución | Git / CI | `git ls-files -s` mostraba modo `100644` | `git update-index --chmod=+x` y `bash ./script.sh` en el workflow |

## Detalle

### 1. El lockfile no estaba versionado
- **Desafío:** el `.gitignore` de la plantilla incluía `package-lock.json`. Sin lockfile, `npm ci` falla, cada ejecución del pipeline puede instalar versiones distintas y la caché de `setup-node` (que usa el hash del lockfile como clave) no funciona.
- **Solución:** quitarlo del `.gitignore`, versionarlo y usar `npm ci` en el pipeline y en el `Dockerfile`.
- **Lección:** la reproducibilidad empieza en el lockfile; “en mi máquina funciona” suele ser una diferencia de versiones.

### 2. Versión de Node.js
- **Desafío:** la plantilla usaba `node:20-alpine`, pero Node 20 llegó a fin de vida en abril 2026 (sin parches de seguridad). Además, la última versión de `better-sqlite3` declara `engines: node >= 22`.
- **Solución:** Node 22 LTS en el `Dockerfile` y en el pipeline; `engines` actualizado en `package.json`.
- **Lección:** revisar el calendario de soporte de los runtimes forma parte del mantenimiento; una imagen base sin soporte acumula CVEs.

### 3. Promtail en fin de vida → Grafana Alloy
- **Desafío:** el enunciado sugería Loki + Promtail, pero Promtail fue reemplazado por **Grafana Alloy** y ya no recibe nuevas versiones (la última imagen es de mayo 2026).
- **Solución:** Alloy con descubrimiento de contenedores Docker (solo los que tienen la etiqueta `logging=alloy`), *parsing* del JSON y promoción de `level` a etiqueta de Loki. Se verificó que los logs llegan y se pueden filtrar por nivel y por `statusCode`.
- **Lección:** elegir herramientas con soporte activo, aunque el material del curso mencione otras; justificar el cambio.

### 4. Ataque a la cadena de suministro de Trivy
- **Desafío:** en marzo 2026, 76 de 77 tags de `aquasecurity/trivy-action` fueron reescritos para apuntar a código malicioso que robaba secretos de los runners (GHSA-69fq-xp46-6x23 / CVE-2026-33634). Solo `v0.35.0` quedó intacta (protegida por *immutable releases*). También hubo binarios de Trivy maliciosos (v0.69.4–0.69.6).
- **Solución:** fijar `trivy-action@v0.35.0` y el binario `v0.69.3`; el job de Trivy no tiene acceso a secretos ni permisos de escritura (`permissions: contents: read`). No ejecutamos Trivy localmente para no descargar binarios de procedencia dudosa.
- **Lección:** una acción de terceros es código que corre con tus secretos. Usar permisos mínimos y, idealmente, fijar las acciones por SHA de commit.

### 5. CodeQL v3 obsoleta
- **Desafío:** GitHub anunció que CodeQL Action v3 deja de recibir actualizaciones en diciembre 2026.
- **Solución:** `github/codeql-action/init@v4` y `analyze@v4`. Igualmente se usaron las versiones mayores vigentes de `checkout`, `setup-node` y `upload-artifact` (v6).

### 6. CSP de `helmet` vs. JavaScript *inline*
- **Desafío:** el `index.html` de la plantilla tenía el JavaScript dentro de una etiqueta `<script>` y usaba `onclick`. Al añadir `helmet` (Content-Security-Policy `script-src 'self'`), el navegador bloquearía ese código.
- **Solución:** separar `public/app.js` y `public/styles.css`, usar `addEventListener` y `textContent` (también evita XSS al no usar `innerHTML` con datos del usuario).
- **Lección:** activar cabeceras de seguridad obliga a mejorar el código del frontend.

### 7. Registro global de prom-client en las pruebas
- **Desafío:** prom-client registra las métricas en un registro global; crear una app nueva en cada prueba lanzaría *“metric has already been registered”* y las cuentas se mezclarían entre pruebas.
- **Solución:** `createMetrics()` crea un `Registry` propio por instancia y se inyecta en `createApp()`. Lo mismo con la BD y el logger (inyección de dependencias), lo que permite pruebas aisladas con SQLite real en una carpeta temporal.

### 8. Advertencias de seguridad de ESLint
- **Desafío:** `eslint-plugin-security` marcó tres advertencias: `fs.mkdirSync` con ruta variable, `logger[level](...)` y `router[method](...)` (posible inyección de objetos).
- **Solución:** refactorizar dos de ellas (selección explícita de la función de log y handlers `put`/`patch` explícitos) y justificar con comentario la tercera (la ruta viene de configuración, no del usuario). El lint usa `--max-warnings 0` para que ninguna advertencia nueva pase desapercibida.

### 9. Etiqueta `route` incorrecta en los errores
- **Desafío:** al revisar los logs en Loki tras un error 500, la ruta aparecía como `/` en lugar de `/api/tareas`. Express restablece `req.baseUrl` cuando un error sale del router, y la métrica se calcula al final de la respuesta.
- **Solución:** un middleware guarda `req.routeBase` al entrar al router y `routeLabel()` lo usa. Se añadió una prueba de integración que cierra la BD, provoca un 500 y verifica la etiqueta. También se evitó la barra final (`/api/tareas/`).
- **Lección:** usar siempre el **patrón** de la ruta (no la URL real) para no disparar la cardinalidad de Prometheus, y probar los caminos de error, no solo los felices.

### 10. La alerta de latencia no se disparaba
- **Desafío:** en el primer simulacro, el generador hacía 1 petición lenta (1,5 s) por cada ~6 rápidas: el **p95** quedó en 5 ms y `LatenciaAlta` nunca pasó a *pending*.
- **Solución:** en modo `lento`, el script lanza 5 peticiones lentas en paralelo por cada una rápida. El p95 subió a ~1,6–2,4 s y la alerta pasó a *firing* tras los 2 minutos del `for`.
- **Lección:** los percentiles ignoran a la minoría lenta por diseño; para probar una alerta hay que entender la fórmula que la evalúa.

### 11. Restauración de la BD rompía las escrituras (bug real)
- **Desafío:** después de restaurar un backup, `POST` y `DELETE` devolvían **500**. En Loki: `SqliteError: attempt to write a readonly database`. El archivo quedó con dueño `root`: en **Git Bash para Windows**, MSYS convierte argumentos como `/data/tareas.db` en `C:/Program Files/Git/data/tareas.db`, así que el `chown` del script nunca se aplicó. Además, con `set -e` la app quedaba detenida si un paso fallaba.
- **Solución:** `export MSYS_NO_PATHCONV=1` en los scripts, copiar con `docker cp` (sin *bind mounts* de rutas del host) y un `trap ... EXIT` que siempre vuelve a arrancar la app. Se volvió a probar: backup → nueva tarea → restore → POST `201`.
- **Lección:** los scripts de operaciones también se prueban, en todas las plataformas del equipo. Los logs estructurados permitieron encontrar la causa en minutos.

### 12. Vulnerabilidades en dependencias de desarrollo
- **Desafío:** `npm audit` reportó vulnerabilidades *moderate* en `glob`, usado por la cadena de Jest. La corrección automática proponía bajar Jest a otra versión mayor.
- **Solución:** política explícita: el pipeline **falla** con vulnerabilidades high/critical en dependencias de **producción** (`npm audit --omit=dev --audit-level=high`) y reporta como advertencia las de desarrollo, que no llegan a la imagen Docker (`npm ci --omit=dev`). Dependabot propondrá la actualización cuando exista.

### 13. Evidencias de Grafana vacías
- **Desafío:** la captura con `msedge --headless --screenshot` mostraba el dashboard sin paneles: Grafana carga los paneles de forma diferida y la captura se toma antes.
- **Solución:** `puppeteer-core` con el Edge instalado: navegar, desplazarse por la página para forzar la carga y esperar unos segundos. Para permitir capturas sin login se añadió `GRAFANA_ANONYMOUS` (solo lectura, **desactivado** por defecto).

### 14. Las alertas tardan en apagarse
- **Desafío:** con la app detenida, `LatenciaAlta` siguió en *firing*: la regla usa `rate(...[5m])`, y los datos de los últimos 5 minutos seguían siendo lentos.
- **Solución:** documentar en el runbook que las alertas basadas en ventanas se resuelven solas unos minutos después de la causa.

### 15. `actionlint` + shellcheck
- **Desafío:** `actionlint` (con shellcheck integrado) reportó `SC2034: i appears unused` en un bucle de espera del workflow.
- **Solución:** usar `_` como variable del bucle. Resultado final de `actionlint`: sin errores.
- **Lección:** validar el YAML localmente evita gastar ejecuciones del pipeline en errores de sintaxis.

### 16. Scripts sin permiso de ejecución
- **Desafío:** en Windows, Git no registra el bit de ejecución (`core.filemode=false`), así que los scripts quedaron con modo `100644`. En el runner Linux, `./scripts/smoke-test.sh` habría fallado con *Permission denied* en el job de despliegue, y solo lo habríamos descubierto con el pipeline en rojo.
- **Solución:** `git update-index --chmod=+x scripts/*.sh` (modo `100755`) y, como defensa adicional, invocar el script con `bash ./scripts/smoke-test.sh` en el workflow.
- **Lección:** revisar cómo queda el repositorio “visto desde Linux” (`git ls-files -s`) cuando el equipo trabaja en Windows.

### 17. Trivy bloqueó la primera ejecución en GitHub
- **Desafío:** en la primera ejecución real del pipeline, el job **5. Build** falló en el paso de Trivy. Encontró una vulnerabilidad **CRITICAL** (`cross-spawn`) y varias HIGH (`tar`, `pacote`, `brace-expansion`…). Ninguna era de nuestro código ni de nuestras dependencias: todas venían del **npm que trae la imagen base `node:22-alpine`**, más algunas HIGH de paquetes Alpine (busybox, openssl) con versión corregida disponible.
- **Solución:** en la etapa final del Dockerfile, `apk upgrade --no-cache` y eliminar npm, npx, corepack y yarn, porque el contenedor arranca con `node src/server.js` y nunca usa npm. Lo verificamos localmente con la misma versión de Trivy (v0.69.3): 0 vulnerabilidades CRITICAL/HIGH corregibles. El smoke test, el usuario no root y el backup siguieron funcionando.
- **Lección:** el control de seguridad funcionó como debía: impidió publicar una imagen vulnerable. Además, la imagen base también es código de terceros: hay que quitarle todo lo que la aplicación no necesita en ejecución.

## Qué haríamos diferente
- Fijar todas las acciones de terceros por **SHA de commit** desde el principio.
- Agregar **Alertmanager** para enviar las alertas a correo/Discord en lugar de solo verlas en Prometheus/Grafana.
- Escribir pruebas *end-to-end* del frontend (Playwright) y pruebas de carga (k6) dentro del pipeline.
- Desplegar en un entorno persistente (VPS o PaaS con disco) para tener una URL pública permanente.
