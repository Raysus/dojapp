#!/usr/bin/env bash
# Called through SSH after uploading into an isolated staging directory.
set -euo pipefail
stage=$1
release=$2
api_hash=$3
web_hash=$4
compose_dir=${5:-/opt/dozai}
[[ "$(dirname -- "$stage")" == "$compose_dir/.dojirapp-incoming" && "$(basename -- "$stage")" =~ ^stage\.[a-zA-Z0-9]+$ ]] || { echo 'Invalid staging directory' >&2; exit 1; }
[[ -d "$stage" && ! -L "$stage" ]] || exit 1
trap 'rm -rf -- "$stage"' EXIT

source_hash() {
  tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner \
    --exclude=node_modules --exclude=dist --exclude=.git --exclude=android --exclude=ios \
    --exclude=coverage --exclude='*.log' --exclude=.env -C "$1" -cf - . | sha256sum | cut -d' ' -f1
}
[[ "$(source_hash "$stage/backend")" == "$api_hash" && "$(source_hash "$stage/frontend")" == "$web_hash" ]] || { echo 'Upload does not match source fingerprints' >&2; exit 1; }

# Academic permissions are a single release unit with their API, migration and UI.
# Reject an incomplete snapshot before touching the active source or containers.
for required in backend/src/authorization/scoped-access.controller.ts backend/src/authorization/scoped-access.service.ts backend/prisma/migrations/20261107120000_scoped_access/migration.sql frontend/src/pages/AcademicAccessPage.tsx; do
  [[ -s "$stage/$required" ]] || { echo "Incomplete academic access release: $required is missing" >&2; exit 1; }
done

cd "$compose_dir"
echo '→ waiting for deployment lock'
exec 9> .dojirapp-deploy.lock
flock -w 1800 9 || { echo 'Another deployment still holds the lock' >&2; exit 1; }
services=()
running() { [[ -n "$(docker compose ps --status running -q "$1")" ]]; }
if [[ "$(head -1 .dojirapp-api-deploy 2>/dev/null || true)" != "$api_hash" ]] || ! running dojirapp-api; then services+=(dojirapp-api); fi
if [[ "$(head -1 .dojirapp-web-deploy 2>/dev/null || true)" != "$web_hash" ]] || ! running dojirapp-web; then services+=(dojirapp-web); fi
health() {
  curl -fsS -k -m 10 --resolve dojirapp.cl:443:127.0.0.1 https://dojirapp.cl/api/health >/dev/null &&
    curl -fsS -k -m 10 --resolve dojirapp.cl:443:127.0.0.1 https://dojirapp.cl/ -o /dev/null
}
if [[ ${#services[@]} == 0 ]]; then
  if health; then echo "OK: identical version $release already running; no build or restart"; exit 0; fi
  services=(dojirapp-api dojirapp-web)
fi

# Refuse API activation before the required private scanner is ready.
# Keep the active sources and containers untouched when provisioning is missing.
if [[ " ${services[*]} " == *" dojirapp-api "* ]]; then
  scanner_status=$(docker compose ps --all --format '{{.Health}}' malware-scanner </dev/null)
  [[ "$scanner_status" == healthy ]] || { echo 'Required malware scanner is not healthy; provision it before API deployment' >&2; exit 1; }
fi

# Preserve the published Android shell if CI cannot store/download its artifact.
# Never consume the SSH script's stdin while invoking Docker.
mobile_cache=.dojirapp-mobile-cache
mkdir -p "$mobile_cache"
if running dojirapp-web; then
  if docker compose cp dojirapp-web:/usr/share/nginx/html/descargas/dojirapp.apk "$mobile_cache/dojirapp.apk.next" </dev/null >/dev/null 2>&1 && [[ -s "$mobile_cache/dojirapp.apk.next" ]]; then
    mv "$mobile_cache/dojirapp.apk.next" "$mobile_cache/dojirapp.apk"
  fi
  rm -f "$mobile_cache/dojirapp.apk.next"
fi

# The active source tree is touched only while holding the same lock as build and restart.
mkdir -p dojirapp/backend dojirapp/frontend
for part in backend frontend; do
  rsync -a --delete --exclude=.env --exclude='*.log' "$stage/$part/" "dojirapp/$part/"
done
if [[ ! -s dojirapp/frontend/public/descargas/dojirapp.apk && -s "$mobile_cache/dojirapp.apk" ]]; then
  mkdir -p dojirapp/frontend/public/descargas
  cp "$mobile_cache/dojirapp.apk" dojirapp/frontend/public/descargas/dojirapp.apk
  echo '→ keeping the previously published APK; no new Android artifact supplied'
fi
echo "→ building ${services[*]} ($release)"
docker compose build "${services[@]}" </dev/null
docker compose up -d "${services[@]}" </dev/null
if [[ " ${services[*]} " == *" dojirapp-web "* && -s dojirapp/frontend/public/descargas/dojirapp.apk ]]; then
  # A fresh URL avoids a cached CDN 404 from an earlier deployment without the APK.
  docker compose exec -T --interactive=false dojirapp-web sed -i "s|\"/descargas/dojirapp.apk\"|\"/descargas/dojirapp.apk?release=$release\"|" /usr/share/nginx/html/mobile-release.json </dev/null
fi
echo '→ waiting for API and web readiness'
ready=false
for ((attempt=0; attempt<36; attempt++)); do
  if health; then ready=true; break; fi
  sleep 5
done
[[ "$ready" == true ]] || { echo 'API or web did not become ready' >&2; exit 1; }
actual_release=$(docker compose exec -T --interactive=false dojirapp-api cat RELEASE </dev/null)
[[ "$actual_release" == "$release" ]] || { echo 'Running API does not match requested release' >&2; exit 1; }
for service in "${services[@]}"; do
  if [[ "$service" == dojirapp-api ]]; then marker=.dojirapp-api-deploy; fingerprint=$api_hash; else marker=.dojirapp-web-deploy; fingerprint=$web_hash; fi
  printf '%s\n%s\n' "$fingerprint" "$release" > "$marker.tmp"
  mv "$marker.tmp" "$marker"
done
if [[ -s dojirapp/frontend/public/descargas/dojirapp.apk ]]; then
  cp dojirapp/frontend/public/descargas/dojirapp.apk "$mobile_cache/dojirapp.apk.next"
  mv "$mobile_cache/dojirapp.apk.next" "$mobile_cache/dojirapp.apk"
fi
docker compose ps dojirapp-api dojirapp-web
echo "OK: $release"
