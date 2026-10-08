#!/bin/bash
# Monthly restore test: downloads the newest off-site backup, decrypts it, loads it into a
# throwaway Postgres container with no network and compares the main tables with production.
# Cron: 30 4 1 * * /usr/local/sbin/dojirapp-restore-test.sh
set -euo pipefail
umask 077
. /usr/local/lib/dojirapp-backup-common.sh

CONTAINER=dojirapp-restore-test
TABLES=(User Dojo DojoMembership Attendance StudentContent LedgerEntry)

work=$(mktemp -d /root/.restore-test-XXXXXX)
cleanup() { docker rm -f "$CONTAINER" >/dev/null 2>&1 || true; rm -rf "$work"; }
trap cleanup EXIT

fail() {
  logger -t dojirapp-restore-test "FAILED: $1"
  send_mail "FALLÓ la prueba de restauración de Dojirapp ($stamp)" "La prueba mensual de restauración del respaldo falló.

Error: $1

Revisa el servidor: journalctl -t dojirapp-restore-test" || true
  exit 1
}
trap 'fail "error inesperado en la línea $LINENO"' ERR

offsite -f -o "$work/list.json" "$OFFSITE_URL/backups" || fail "no se pudo listar la copia externa"
read -r latest uploaded < <(python3 -c '
import json, sys
b = json.load(open(sys.argv[1]))
print(b[-1]["name"], b[-1].get("uploadedAt", "?")) if b else print("", "")
' "$work/list.json")
[ -n "$latest" ] || fail "la copia externa está vacía"

offsite -f -o "$work/backup.gpg" "$OFFSITE_URL/backups/$latest" || fail "no se pudo descargar $latest"
gpg --batch --quiet --decrypt --passphrase-file "$PASS_FILE" -o "$work/backup.sql.gz" "$work/backup.gpg" \
  || fail "no se pudo descifrar $latest con la frase actual"

image=$(docker compose images -q postgres 2>/dev/null | head -1 || true)
docker run -d --rm --name "$CONTAINER" --network none --memory 512m \
  -e POSTGRES_PASSWORD=restore-test -e POSTGRES_DB=restore "${image:-postgres:16-alpine}" >/dev/null
for _ in $(seq 1 45); do
  docker exec "$CONTAINER" pg_isready -q -h 127.0.0.1 -U postgres -d restore && break
  sleep 2
done
docker exec "$CONTAINER" pg_isready -q -h 127.0.0.1 -U postgres -d restore || fail "el Postgres de prueba no arrancó"

docker exec "$CONTAINER" psql -q -U postgres -d restore -c "CREATE ROLE \"$(envget POSTGRES_USER)\"" >/dev/null
if ! zcat "$work/backup.sql.gz" | docker exec -i "$CONTAINER" psql -q -v ON_ERROR_STOP=1 -U postgres -d restore \
  >/dev/null 2>"$work/psql.err"; then
  fail "la carga del respaldo dio error: $(head -c 600 "$work/psql.err")"
fi

restored() { docker exec "$CONTAINER" psql -U postgres -d restore -tAc "SELECT count(*) FROM \"$1\""; }
live() { docker compose exec -T postgres psql -U "$(envget POSTGRES_USER)" -d "$(envget POSTGRES_DB)" -tAc "SELECT count(*) FROM \"$1\""; }

report=""
for table in "${TABLES[@]}"; do
  report+="- $table: $(restored "$table") en el respaldo, $(live "$table") hoy"$'\n'
done
[ "$(restored User)" -gt 0 ] || fail "el respaldo restaurado no tiene usuarios"

send_mail "Prueba de restauración de Dojirapp: OK ($stamp)" "El respaldo más reciente de la copia externa se descargó, descifró y cargó sin errores en una base de prueba.

Respaldo: $latest (subido $uploaded)

Filas por tabla:
$report
Es normal que hoy haya algunas filas más que en el respaldo."

logger -t dojirapp-restore-test "OK: $latest restored"
