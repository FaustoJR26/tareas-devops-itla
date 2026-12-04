# syntax=docker/dockerfile:1
# ---------- Stage 1: install production dependencies (native build tools available) ----------
FROM node:22-alpine AS deps
WORKDIR /app
# Toolchain only in this stage, in case better-sqlite3 has no prebuilt binary for the platform.
RUN apk add --no-cache python3 make g++
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts=false \
 && npm cache clean --force

# ---------- Stage 2: final runtime image (small, non-root) ----------
FROM node:22-alpine AS runtime
LABEL org.opencontainers.image.title="tareas-devops-itla" \
      org.opencontainers.image.description="API de tareas - Práctica Final DevOps ITLA" \
      org.opencontainers.image.licenses="MIT"
ENV NODE_ENV=production \
    PORT=3000 \
    DB_PATH=/app/data/tareas.db \
    LOG_LEVEL=info
WORKDIR /app
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node src ./src
COPY --chown=node:node public ./public
# Patch Alpine packages and drop the package managers bundled with the base image:
# the app runs with plain `node`, and the npm shipped in node:22-alpine carries
# CRITICAL/HIGH CVEs (cross-spawn, tar...) that Trivy blocks.
# Then create the data folder for SQLite, mounted as a Docker volume.
RUN apk upgrade --no-cache \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
           /opt/yarn* /usr/local/bin/yarn /usr/local/bin/yarnpkg \
 && mkdir -p /app/data && chown node:node /app/data
VOLUME ["/app/data"]
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1
ARG APP_VERSION=dev
ENV APP_VERSION=${APP_VERSION}
CMD ["node", "src/server.js"]
