#!/usr/bin/env bash
# Replaces the COMPLETAR_USUARIO / COMPLETAR_REPO placeholders (README badges,
# docs and .env.example) with your real GitHub user and repository name.
# Usage: ./scripts/configurar-repo.sh <github_user> <repo_name>
set -euo pipefail
USUARIO="${1:?Uso: $0 <usuario_github> <nombre_repo>}"
REPO="${2:?Uso: $0 <usuario_github> <nombre_repo>}"
FILES=$(grep -rlE 'COMPLETAR_USUARIO|COMPLETAR_REPO' --include='*.md' --include='*.example' --include='*.yml' . | grep -v node_modules || true)
# Docker image references must be lowercase (ghcr.io rejects uppercase)
IMG_USUARIO=$(printf '%s' "$USUARIO" | tr '[:upper:]' '[:lower:]')
IMG_REPO=$(printf '%s' "$REPO" | tr '[:upper:]' '[:lower:]')
for f in $FILES; do
  sed -i.bak -e "s#ghcr.io/COMPLETAR_USUARIO/COMPLETAR_REPO#ghcr.io/${IMG_USUARIO}/${IMG_REPO}#g"     -e "s/COMPLETAR_USUARIO/${USUARIO}/g" -e "s/COMPLETAR_REPO/${REPO}/g" "$f" && rm -f "$f.bak"
  echo "actualizado: $f"
done
echo "Listo. Revisa con: git diff"
