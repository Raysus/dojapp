#!/usr/bin/env bash
# Stage source separately, then serialize activation with CI and manual deployments.
set -euo pipefail
HOST="${DEPLOY_HOST:-192.141.169.43}"
DEPLOY_ACCOUNT="${DEPLOY_USER:-root}"
REMOTE="${DEPLOY_ACCOUNT}@${HOST}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
KNOWN_HOSTS="${DEPLOY_KNOWN_HOSTS_FILE:-$ROOT/deploy/known_hosts}"
ssh_opts=(-o StrictHostKeyChecking=yes -o ServerAliveInterval=30 -o ServerAliveCountMax=6)
if [[ -f "$KNOWN_HOSTS" ]]; then ssh_opts+=(-o UserKnownHostsFile="$KNOWN_HOSTS"); fi
if [[ -z "${SSH_AUTH_SOCK:-}" && -f "${HOME}/.ssh/oracle_santiago" ]]; then ssh_opts+=(-i "${HOME}/.ssh/oracle_santiago" -o IdentitiesOnly=yes); fi
ssh_cmd() { ssh "${ssh_opts[@]}" "$@"; }
rsync_ssh() { printf 'ssh'; for opt in "${ssh_opts[@]}"; do printf ' %q' "$opt"; done; }
excludes=(--exclude node_modules --exclude dist --exclude .git --exclude android --exclude ios --exclude coverage --exclude '*.log' --exclude .env)
source_hash() {
  tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner \
    --exclude=node_modules --exclude=dist --exclude=.git --exclude=android --exclude=ios \
    --exclude=coverage --exclude='*.log' --exclude=.env -C "$1" -cf - . | sha256sum | cut -d' ' -f1
}
release=$(git -C "$ROOT" rev-parse --short HEAD)
printf '%s\n' "$release" > "$ROOT/backend/RELEASE"
printf '%s\n' "$release" > "$ROOT/frontend/RELEASE"
api_hash=$(source_hash "$ROOT/backend")
web_hash=$(source_hash "$ROOT/frontend")
stage=$(ssh_cmd "$REMOTE" 'mkdir -p /opt/dozai/.dojirapp-incoming; mktemp -d /opt/dozai/.dojirapp-incoming/stage.XXXXXXXX')
[[ "$stage" =~ ^/opt/dozai/\.dojirapp-incoming/stage\.[a-zA-Z0-9]+$ ]] || { echo 'Unexpected staging path' >&2; exit 1; }
cleanup() { ssh_cmd "$REMOTE" "rm -rf -- '$stage'" >/dev/null 2>&1 || true; }
trap cleanup EXIT
echo "→ uploading isolated release $release"
for part in backend frontend; do
  rsync -az --delete "${excludes[@]}" -e "$(rsync_ssh)" "$ROOT/$part/" "$REMOTE:$stage/$part/"
done
ssh_cmd "$REMOTE" bash -s -- "$stage" "$release" "$api_hash" "$web_hash" < "$ROOT/scripts/deploy-dojirapp-remote.sh"
