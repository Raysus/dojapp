#!/usr/bin/env bash
# Hermetic deployment checks: real flock/rsync, fake Docker and HTTP, no remote connection.
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
node --test "$repo/scripts/test-deploy-workflow.mjs"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir -p "$work/bin" "$work/server/.dojirapp-incoming" "$work/server/dojirapp/backend"
printf 'keep-private\n' > "$work/server/dojirapp/backend/.env"
export DEPLOY_TEST_LOG="$work/commands" DEPLOY_TEST_RELEASE=testrelease
cat > "$work/bin/docker" <<'STUB'
#!/usr/bin/env bash
set -e
shift
case "$1" in
  ps) if [[ "$*" == *'{{.Health}}'* ]]; then echo "${DEPLOY_TEST_SCANNER:-healthy}"; elif [[ "$*" == *' -q '* ]]; then echo container-id; fi ;;
  exec) echo "$DEPLOY_TEST_RELEASE" ;;
  build) echo "$*" >> "$DEPLOY_TEST_LOG"; /bin/sleep 0.2 ;;
  up) echo "$*" >> "$DEPLOY_TEST_LOG" ;;
esac
STUB
cat > "$work/bin/curl" <<'STUB'
#!/usr/bin/env bash
[[ "${DEPLOY_TEST_DOWN:-0}" == 0 ]]
STUB
cat > "$work/bin/sleep" <<'STUB'
#!/usr/bin/env bash
exit 0
STUB
chmod +x "$work/bin/"*
export PATH="$work/bin:$PATH"
source_hash() {
  tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner --exclude=node_modules --exclude=dist --exclude=.git --exclude=android --exclude=ios --exclude=coverage --exclude='*.log' --exclude=.env -C "$1" -cf - . | sha256sum | cut -d' ' -f1
}
make_stage() {
  stage=$(mktemp -d "$work/server/.dojirapp-incoming/stage.XXXXXXXX")
  mkdir -p "$stage/backend" "$stage/frontend"
  echo testrelease > "$stage/backend/RELEASE"
  echo app > "$stage/backend/app.js"
  echo web > "$stage/frontend/index.html"
  mkdir -p "$stage/backend/src/authorization" "$stage/backend/prisma/migrations/20261107120000_scoped_access" "$stage/frontend/src/pages"
  echo controller > "$stage/backend/src/authorization/scoped-access.controller.ts"
  echo service > "$stage/backend/src/authorization/scoped-access.service.ts"
  echo migration > "$stage/backend/prisma/migrations/20261107120000_scoped_access/migration.sql"
  echo page > "$stage/frontend/src/pages/AcademicAccessPage.tsx"
}
run_stage() { bash "$repo/scripts/deploy-dojirapp-remote.sh" "$1" testrelease "$2" "$3" "$work/server"; }
make_stage; first=$stage; api_hash=$(source_hash "$stage/backend"); web_hash=$(source_hash "$stage/frontend")
make_stage; second=$stage
run_stage "$first" "$api_hash" "$web_hash" > "$work/first.log" & first_pid=$!
run_stage "$second" "$api_hash" "$web_hash" > "$work/second.log" & second_pid=$!
wait "$first_pid"; wait "$second_pid"
[[ $(grep -c '^build' "$DEPLOY_TEST_LOG") == 1 ]]
[[ $(cat "$work/server/dojirapp/backend/.env") == keep-private ]]
echo 'OK concurrent identical deployments build and restart once; private environment preserved'
make_stage; echo apk-update > "$stage/frontend/index.html"; web_hash=$(source_hash "$stage/frontend")
run_stage "$stage" "$api_hash" "$web_hash" > "$work/web.log"
[[ $(tail -2 "$DEPLOY_TEST_LOG" | head -1) == 'build dojirapp-web' ]]
[[ $(tail -1 "$DEPLOY_TEST_LOG") == 'up -d dojirapp-web' ]]
echo 'OK a web artifact update leaves the API running'
make_stage
if run_stage "$stage" bad bad > "$work/bad.log" 2>&1; then exit 1; fi
[[ $(grep -c '^build' "$DEPLOY_TEST_LOG") == 2 ]]
echo 'OK mismatched upload rejected before activation'
make_stage
rm "$stage/frontend/src/pages/AcademicAccessPage.tsx"
incomplete_api_hash=$(source_hash "$stage/backend"); incomplete_web_hash=$(source_hash "$stage/frontend")
if run_stage "$stage" "$incomplete_api_hash" "$incomplete_web_hash" > "$work/incomplete.log" 2>&1; then exit 1; fi
[[ $(grep -c '^build' "$DEPLOY_TEST_LOG") == 2 ]]
echo 'OK missing academic UI rejected before source changes, build or activation'
make_stage; echo changed > "$stage/backend/app.js"; api_hash=$(source_hash "$stage/backend"); web_hash=$(source_hash "$stage/frontend")
old_marker=$(head -1 "$work/server/.dojirapp-api-deploy")
if DEPLOY_TEST_SCANNER=unhealthy run_stage "$stage" "$api_hash" "$web_hash" > "$work/scanner.log" 2>&1; then exit 1; fi
[[ $(grep -c '^build' "$DEPLOY_TEST_LOG") == 2 ]]
[[ $(head -1 "$work/server/.dojirapp-api-deploy") == "$old_marker" ]]
echo 'OK scanner unavailable rejects API activation before changing active sources'
make_stage; echo changed > "$stage/backend/app.js"; api_hash=$(source_hash "$stage/backend"); web_hash=$(source_hash "$stage/frontend")
if DEPLOY_TEST_DOWN=1 run_stage "$stage" "$api_hash" "$web_hash" > "$work/down.log" 2>&1; then exit 1; fi
[[ $(head -1 "$work/server/.dojirapp-api-deploy") == "$old_marker" ]]
echo 'OK failed readiness never marks a deployment successful'
