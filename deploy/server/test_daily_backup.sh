#!/bin/bash
set -euo pipefail
umask 077
source_dir=$(cd "$(dirname "$0")" && pwd)
fixture=$(mktemp -d)
trap 'rm -rf -- "$fixture"' EXIT
export FIXTURE_BACKUP="$fixture"
mkdir "$fixture/local" "$fixture/cloud"
touch "$fixture/phrase" "$fixture/token"
printf 'fixture' > "$fixture/phrase"
printf 'fixture' > "$fixture/token"

cat > "$fixture/common.sh" <<'MOCK'
OUT_DIR="$FIXTURE_BACKUP/local"
PASS_FILE="$FIXTURE_BACKUP/phrase"
TOKEN_FILE="$FIXTURE_BACKUP/token"
OFFSITE_URL=https://backup.example.invalid
RESEND_API_KEY=''
stamp=2026-11-08
logger() { :; }
offsite_check_route() { :; }
docker() { return 99; }
gpg() { cat -- "${@: -1}"; }
offsite() {
  local output='' upload='' url
  while [ "$#" -gt 1 ]; do
    case "$1" in
      -o) output=$2; shift 2 ;;
      --data-binary) upload=${2#@}; shift 2 ;;
      -w|-X|-H) shift 2 ;;
      -f) shift ;;
      *) return 99 ;;
    esac
  done
  url=$1
  if [ "$url" = "$OFFSITE_URL/backups" ]; then
    python3 - "$FIXTURE_BACKUP/cloud" > "$output" <<'PY'
import json, sys
from pathlib import Path
print(json.dumps([{'name': p.name} for p in Path(sys.argv[1]).iterdir()]))
PY
  elif [ -n "$upload" ]; then
    local file="$FIXTURE_BACKUP/cloud/${url##*/}"
    if [ -e "$file" ]; then
      printf '409'
    else
      cp "$upload" "$file"
      printf '201'
    fi
  else
    cp "$FIXTURE_BACKUP/cloud/${url##*/}" "$output"
  fi
}
MOCK

sed -e "s@/usr/local/lib/dojirapp-backup-common.sh@$fixture/common.sh@" \
  -e "s@/run/lock/dojirapp-db-backup.lock@$fixture/backup.lock@" \
  "$source_dir/dojirapp-db-backup.sh" > "$fixture/backup.sh"

today=dojirapp-2026-11-08.sql.gz.gpg
yesterday=dojirapp-2026-11-07.sql.gz.gpg
expired=dojirapp-2026-09-01.sql.gz.gpg
for day in "$today" "$yesterday" "$expired"; do
  printf 'COPY test%s\n' {1..12} | gzip > "$fixture/local/$day"
done
bash "$fixture/backup.sh" --retry | grep -Fx 'Reintentos: 2 verificados, 0 fallidos'
cmp "$fixture/local/$today" "$fixture/cloud/$today"
cmp "$fixture/local/$yesterday" "$fixture/cloud/$yesterday"
test ! -e "$fixture/cloud/$expired"
BACKUP_NO_MAIL=1 bash "$fixture/backup.sh"
printf 'different' > "$fixture/cloud/$today"
if BACKUP_NO_MAIL=1 bash "$fixture/backup.sh"; then
  printf 'Un conflicto con distinto contenido se aceptó como exitoso\n' >&2
  exit 1
fi
test "$(cat "$fixture/cloud/$today")" = different
gzip -t "$fixture/local/$today"
