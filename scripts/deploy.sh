#!/usr/bin/env bash
# Deploy do Luditeca na VPS. Chamado pelo GitHub Actions via SSH (chave com
# command= forçado em authorized_keys) ou à mão: sudo /opt/luditeca-vps/scripts/deploy.sh
#
# 1. Atualiza o código para origin/main (só fast-forward).
# 2. Constrói as imagens com o site antigo ainda no ar.
# 3. Troca os containers api/web e recarrega o nginx.
# 4. Verifica a saúde; se falhar, volta ao commit anterior.
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/luditeca-vps}"
BRANCH="${BRANCH:-main}"
HEALTH_BASE="${HEALTH_BASE:-http://127.0.0.1:8080}"
LOCK_FILE="/tmp/luditeca-deploy.lock"

log() { echo "[deploy $(date -u +%H:%M:%S)] $*"; }

exec 9>"$LOCK_FILE"
if ! flock -n 9; then
  log "Outro deploy está a correr. Abortado."
  exit 1
fi

cd "$APP_DIR"
PREV="$(git rev-parse HEAD)"

log "A atualizar código ($BRANCH)…"
git fetch --quiet origin "$BRANCH"
if ! git merge --ff-only --quiet "origin/$BRANCH"; then
  log "ERRO: o repositório da VPS divergiu de origin/$BRANCH (alterações locais?). Nada foi alterado."
  exit 1
fi
NEW="$(git rev-parse HEAD)"
if [ "$PREV" = "$NEW" ] && [ "${FORCE:-0}" != "1" ]; then
  log "Já está em $NEW. Nada a fazer."
  exit 0
fi
log "$PREV -> $NEW"

release() {
  log "A construir imagens…"
  docker compose build api web
  log "A trocar containers…"
  docker compose up -d --remove-orphans api web
  docker compose up -d nginx
  # Recarrega o nginx: aplica nginx.conf novo e reresolve api/web.
  docker compose exec -T nginx nginx -t
  docker compose exec -T nginx nginx -s reload
}

healthy() {
  for _ in $(seq 1 45); do
    if curl -fsS -o /dev/null "$HEALTH_BASE/api/health" &&
       curl -fsS -o /dev/null "$HEALTH_BASE/login"; then
      return 0
    fi
    sleep 2
  done
  return 1
}

release
if healthy; then
  log "OK: $NEW no ar."
  docker image prune -f >/dev/null 2>&1 || true
  exit 0
fi

log "ERRO: health check falhou. A reverter para $PREV…"
docker compose logs --tail=60 api web || true
git reset --hard --quiet "$PREV"
release
if healthy; then
  log "Revertido para $PREV. O deploy de $NEW falhou."
else
  log "ATENÇÃO: o rollback também não ficou saudável. Intervenção manual necessária."
fi
exit 1
