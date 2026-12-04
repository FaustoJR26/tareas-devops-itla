# Guía de instalación

Esta guía explica cómo instalar y ejecutar **Tareas DevOps** en una computadora local, con Node.js o con Docker, y cómo resolver los problemas más comunes.

## 1. Requisitos

| Software | Versión mínima | Para qué | Verificar con |
|---|---|---|---|
| Git | 2.40+ | Clonar el repositorio | `git --version` |
| Node.js | **22 LTS** (o 24) | Ejecutar la app y las pruebas sin Docker | `node -v` |
| npm | 10+ (viene con Node) | Instalar dependencias | `npm -v` |
| Docker Desktop / Docker Engine | 24+ con Compose v2 | Stack completo (app + monitoreo) | `docker --version` · `docker compose version` |

Hardware recomendado para el stack completo: 4 GB de RAM libres y ~3 GB de disco para las imágenes.

> Windows: se recomienda **Git Bash** (viene con Git) o WSL2 para ejecutar los scripts `.sh`. Docker Desktop debe estar **abierto** antes de usar `docker`.

## 2. Obtener el código
```bash
git clone https://github.com/COMPLETAR_USUARIO/COMPLETAR_REPO.git
cd COMPLETAR_REPO
```

## 3. Instalación local (sin Docker)
```bash
npm ci            # instala exactamente las versiones de package-lock.json
npm start         # inicia en http://localhost:3000
```
- La base de datos se crea automáticamente en `./data/tareas.db` (carpeta ignorada por Git).
- Modo desarrollo con recarga automática: `npm run dev`.
- Verificación rápida:
  ```bash
  curl http://localhost:3000/health
  # {"estado":"ok","baseDeDatos":"ok","version":"1.0.0","uptimeSegundos":3}
  ```

> `better-sqlite3` es un módulo nativo. En Windows, macOS y Linux x64/arm64 con Node 22/24 se descarga un binario precompilado; si tu plataforma no lo tiene, `npm ci` intentará compilarlo y necesitarás Python 3 y un compilador C++ (ver *Solución de problemas*).

## 4. Instalación con Docker

### 4.1 Solo la aplicación
```bash
docker build -t tareas-devops-itla:local .
docker run -d --name tareas -p 3000:3000 -v tareas-data:/app/data tareas-devops-itla:local
docker ps        # la columna STATUS debe llegar a "(healthy)"
```

### 4.2 Stack completo (app + Prometheus + Grafana + Loki + Alloy)
```bash
cp .env.example .env              # opcional: ajustar puertos/contraseñas
docker compose up -d --build
docker compose ps                 # todos "Up"; la app "(healthy)"
./scripts/smoke-test.sh           # verificación automática
```

| Servicio | URL |
|---|---|
| App | http://localhost:3000 |
| Prometheus | http://localhost:9090 |
| Grafana | http://localhost:3001 (admin / admin por defecto) |
| Loki | http://localhost:3100/ready |
| Alloy | http://localhost:12345 |

### 4.3 Usar la imagen publicada por el pipeline
```bash
docker pull ghcr.io/COMPLETAR_USUARIO/COMPLETAR_REPO:latest
APP_IMAGE=ghcr.io/COMPLETAR_USUARIO/COMPLETAR_REPO:latest docker compose up -d --no-build
```

### 4.4 Detener
```bash
docker compose down        # detiene y conserva los datos (volúmenes)
docker compose down -v     # ⚠ borra también los volúmenes (BD, métricas, logs)
```

## 5. Variables de entorno

| Variable | Valor por defecto | Descripción |
|---|---|---|
| `PORT` | `3000` | Puerto HTTP de la app |
| `NODE_ENV` | `development` (`production` en Docker) | Entorno |
| `DB_PATH` | `./data/tareas.db` (`/app/data/tareas.db` en Docker) | Ruta del archivo SQLite |
| `LOG_LEVEL` | `info` (`silent` en pruebas) | `trace`, `debug`, `info`, `warn`, `error`, `silent` |
| `ENABLE_CHAOS` | `false` | `true` habilita `/api/debug/error` y `/api/debug/lento` (**solo demo de alertas**) |
| `APP_VERSION` | versión de `package.json` | Se muestra en `/health` y en la métrica `app_info` (el pipeline usa el SHA) |
| `APP_PORT` | `3000` | Puerto publicado por docker compose |
| `APP_IMAGE` | `tareas-devops-itla:local` | Imagen de la app que usa docker compose |
| `GRAFANA_ADMIN_USER` / `GRAFANA_ADMIN_PASSWORD` | `admin` / `admin` | Credenciales de Grafana |
| `GRAFANA_ANONYMOUS` | `false` | `true` permite ver Grafana sin login (solo lectura; útil para pantallas o capturas) |

Las variables se leen del entorno o de un archivo `.env` en la raíz (Compose lo carga automáticamente). **Nunca** subas `.env` al repositorio: ya está en `.gitignore`; usa `.env.example` como referencia.

## 6. Ejecutar las pruebas
```bash
npm run lint
npm run test:unit
npm run test:integration
npm test                 # todo + cobertura (abre coverage/index.html)
```

## 7. Solución de problemas

| Síntoma | Causa probable | Solución |
|---|---|---|
| `failed to connect to the docker API ... dockerDesktopLinuxEngine` | Docker Desktop no está abierto | Abrir Docker Desktop y esperar a que diga *Engine running* |
| `Error: listen EADDRINUSE :::3000` | Otro proceso usa el puerto | Cambiar `PORT`/`APP_PORT` o cerrar el proceso (`netstat -ano \| findstr :3000` en Windows, `lsof -i :3000` en Linux/macOS) |
| `npm ci` falla con *gyp* / *prebuild-install* al instalar `better-sqlite3` | No hay binario precompilado para tu Node/plataforma | Usar Node 22 o 24 LTS; o instalar Python 3 + herramientas de compilación (Windows: “Desktop development with C++” de Visual Studio Build Tools; Debian/Ubuntu: `sudo apt install python3 make g++`) |
| `npm ci` dice que falta `package-lock.json` | El lockfile no se subió | El lockfile **debe** estar versionado (la plantilla original lo ignoraba; ya se corrigió) |
| `SqliteError: attempt to write a readonly database` | El archivo de BD quedó con dueño `root` (p. ej. tras copiarlo a mano) | Usar `./scripts/restore-db.sh`, que ajusta el dueño al usuario `node` (uid 1000) |
| La app queda `unhealthy` | La BD no responde o la app no arrancó | `docker compose logs app`; revisar `/health` |
| Grafana no muestra datos | Prometheus aún no scrapea o rango de tiempo incorrecto | Revisar http://localhost:9090/targets (debe estar `UP`) y elegir “Last 15 minutes” |
| No aparecen logs en Grafana/Loki | Alloy no puede leer el socket de Docker | Verificar que `/var/run/docker.sock` esté montado; en Docker Desktop activar *Allow the default Docker socket to be used* |
| Los scripts `.sh` fallan con `\r: command not found` | Finales de línea CRLF de Windows | El repo fuerza LF con `.gitattributes`; volver a clonar o ejecutar `git add --renormalize .` |
| En Git Bash los comandos `docker run -v ...:/data` usan rutas raras como `C:/Program Files/Git/data` | Conversión automática de rutas de MSYS | Anteponer `MSYS_NO_PATHCONV=1` (los scripts del repo ya lo hacen) |
| `docker compose` dice `unknown flag` | Se usa el antiguo `docker-compose` v1 | Usar `docker compose` (v2, con espacio) |
