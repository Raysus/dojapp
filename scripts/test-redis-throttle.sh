#!/usr/bin/env bash
set -euo pipefail
qa_root="$(cd -- "$(dirname -- "$0")/.." && pwd)"
qa_container="dojirapp-redis-qa-${RANDOM}-$$"
qa_created=0
cleanup() { if [[ "$qa_created" == 1 ]]; then docker rm --force "$qa_container" >/dev/null 2>&1 || true; fi; }
trap cleanup EXIT INT TERM
docker run --detach --rm --name "$qa_container" --publish 127.0.0.1::6379 redis:7-alpine >/dev/null
qa_created=1
for qa_attempt in {1..30}; do
  if docker exec "$qa_container" redis-cli ping >/dev/null 2>&1; then break; fi
  sleep 1
done
qa_endpoint="$(docker port "$qa_container" 6379/tcp)"
qa_port="${qa_endpoint##*:}"
cd "$qa_root/backend"
QA_REDIS_URL="redis://127.0.0.1:${qa_port}" node node_modules/tsx/dist/cli.mjs scripts/qa-redis-throttle.ts
