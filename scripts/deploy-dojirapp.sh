#!/usr/bin/env bash
# Sync Dojirapp to the VPS and rebuild API + web.
# Local: ~/.ssh/oracle_santiago
# CI: ssh-agent with DEPLOY_SSH_KEY
set -euo pipefail

HOST="${DEPLOY_HOST:-192.141.169.43}"
USER="${DEPLOY_USER:-root}"
REMOTE="${USER}@${HOST}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
KNOWN_HOSTS="${DEPLOY_KNOWN_HOSTS_FILE:-$ROOT/deploy/known_hosts}"

ssh_opts=(-o StrictHostKeyChecking=yes)
if [[ -f "$KNOWN_HOSTS" ]]; then
  ssh_opts+=(-o UserKnownHostsFile="$KNOWN_HOSTS")
fi
if [[ -z "${SSH_AUTH_SOCK:-}" && -f "${HOME}/.ssh/oracle_santiago" ]]; then
  ssh_opts+=(-i "${HOME}/.ssh/oracle_santiago" -o IdentitiesOnly=yes)
fi

ssh_cmd() { ssh "${ssh_opts[@]}" "$@"; }
rsync_ssh() { printf 'ssh'; for opt in "${ssh_opts[@]}"; do printf ' %q' "$opt"; done; }

excludes=(
  --exclude node_modules
  --exclude dist
  --exclude .git
  --exclude android
  --exclude ios
  --exclude coverage
  --exclude '*.log'
  --exclude .env
)

release="$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || date -u +%Y%m%d%H%M)"
printf '%s\n' "$release" > "$ROOT/backend/RELEASE"
printf '%s\n' "$release" > "$ROOT/frontend/RELEASE"

echo "→ ${REMOTE}: backend"
rsync -az --delete "${excludes[@]}" -e "$(rsync_ssh)" \
  "$ROOT/backend/" "$REMOTE:/opt/dozai/dojirapp/backend/"

echo "→ ${REMOTE}: frontend"
rsync -az --delete "${excludes[@]}" -e "$(rsync_ssh)" \
  "$ROOT/frontend/" "$REMOTE:/opt/dozai/dojirapp/frontend/"

echo "→ rebuild dojirapp-api + dojirapp-web"
ssh_cmd "$REMOTE" 'set -euo pipefail
cd /opt/dozai
docker compose build dojirapp-api dojirapp-web
docker compose up -d dojirapp-api dojirapp-web
sleep 8
docker compose ps dojirapp-api dojirapp-web
'

# Cloudflare answers 403 to CI runner IPs, so probe Caddy on the VPS itself.
echo "→ health"
ssh_cmd "$REMOTE" 'for i in 1 2 3 4 5 6; do
  if curl -fsS -k -m 10 --resolve dojirapp.cl:443:127.0.0.1 https://dojirapp.cl/api/health; then
    exit 0
  fi
  sleep 5
done
exit 1'
echo
echo "OK"
