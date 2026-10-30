#!/usr/bin/env bash
set -euo pipefail
qa_root="$(cd -- "$(dirname -- "$0")/.." && pwd)"
qa_container="dojirapp-browser-qa-${RANDOM}-$$"
qa_created=0
cleanup() { if [[ "$qa_created" == 1 ]]; then docker rm --force "$qa_container" >/dev/null 2>&1 || true; fi; }
trap cleanup EXIT INT TERM
docker run --detach --rm --name "$qa_container" --publish 127.0.0.1::5432 \
  --env POSTGRES_USER=quality --env POSTGRES_PASSWORD=quality-local-only \
  --env POSTGRES_DB=dojirapp_browser_qa postgres:16-alpine >/dev/null
qa_created=1
for qa_attempt in {1..30}; do
  if docker exec "$qa_container" pg_isready -U quality >/dev/null 2>&1; then break; fi
  sleep 1
done
qa_endpoint="$(docker port "$qa_container" 5432/tcp)"
qa_port="${qa_endpoint##*:}"
BROWSER_DATABASE_URL="postgresql://quality:quality-local-only@127.0.0.1:${qa_port}/dojirapp_browser_qa" \
  npm --prefix "$qa_root/frontend" run test:e2e:real -- "$@"
