#!/bin/bash
# Monthly restore test: downloads the newest off-site backup, decrypts it, loads it into a
# throwaway Postgres container with no network and compares the main tables with production.
# Cron: 30 4 1 * * /usr/local/sbin/dojirapp-restore-test.sh
set -euo pipefail
umask 077
. /usr/local/lib/dojirapp-backup-common.sh

# Serialize scheduled and manual exercises. No production database is written.
exec 9>/run/lock/dojirapp-restore-test.lock
flock -n 9 || { echo 'Otra comprobación de restauración está en curso'; exit 1; }
notify() { if [ "${RESTORE_TEST_NO_MAIL:-0}" != 1 ]; then send_mail "$@"; fi; }
CONTAINER=dojirapp-restore-test-$$
TABLES=(User Dojo DojoMembership Attendance StudentContent LedgerEntry GuardianLink StudentFamilyReport FeeCheckout)

work=$(mktemp -d /root/.restore-test-XXXXXX)
cleanup() { docker rm -f "$CONTAINER" >/dev/null 2>&1 || true; rm -rf "$work"; }
trap cleanup EXIT

fail() {
  python3 /usr/local/sbin/dojirapp_backup_status.py sql-restore FAILED || true
  logger -t dojirapp-restore-test "FAILED: $1"
  notify "FALLÓ la prueba de restauración de Dojirapp ($stamp)" "La prueba mensual de restauración del respaldo falló.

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
python3 - "$latest" <<'CHECK'
import datetime, re, sys
m = re.fullmatch(r'dojirapp-(\d{4}-\d{2}-\d{2})\.sql\.gz\.gpg', sys.argv[1])
if not m or not 0 <= (datetime.date.today() - datetime.date.fromisoformat(m[1])).days <= 2:
    raise SystemExit('El respaldo externo no es reciente o su nombre no es válido')
CHECK

offsite -f -o "$work/backup.gpg" "$OFFSITE_URL/backups/$latest" || fail "no se pudo descargar $latest"
gpg --batch --quiet --decrypt --passphrase-file "$PASS_FILE" -o "$work/backup.sql.gz" "$work/backup.gpg" \
  || fail "no se pudo descifrar $latest con la frase actual"

image=$(docker inspect --format '{{.Config.Image}}' "$(docker compose ps -q postgres)")
docker run -d --rm --name "$CONTAINER" --network none --memory 512m \
  -e POSTGRES_PASSWORD=restore-test -e POSTGRES_DB=restore "$image" >/dev/null
for _ in $(seq 1 45); do
  docker exec "$CONTAINER" pg_isready -q -h 127.0.0.1 -U postgres -d restore && break
  sleep 2
done
docker exec "$CONTAINER" pg_isready -q -h 127.0.0.1 -U postgres -d restore || fail "el Postgres de prueba no arrancó"

if [ "$(envget POSTGRES_USER)" != postgres ]; then
  docker exec "$CONTAINER" psql -q -U postgres -d restore -c "CREATE ROLE \"$(envget POSTGRES_USER)\"" >/dev/null
fi
if ! zcat "$work/backup.sql.gz" | docker exec -i "$CONTAINER" psql -q -v ON_ERROR_STOP=1 -U postgres -d restore \
  >/dev/null 2>&1; then
  fail "la carga del respaldo en PostgreSQL aislado dio error"
fi

restored() { docker exec "$CONTAINER" psql -U postgres -d restore -tAc "SELECT count(*) FROM \"$1\""; }
live() { docker compose exec -T postgres psql -U "$(envget POSTGRES_USER)" -d "$(envget POSTGRES_DB)" -tAc "SELECT count(*) FROM \"$1\"" </dev/null; }

report=""
for table in "${TABLES[@]}"; do
  report+="- $table: $(restored "$table") en el respaldo, $(live "$table") hoy"$'\n'
done
[ "$(restored User)" -gt 0 ] || fail "el respaldo restaurado no tiene usuarios"

python3 /usr/local/sbin/dojirapp_backup_status.py sql-restore SUCCESS
logger -t dojirapp-restore-test "OK: $latest restored"
notify "Prueba de restauración de Dojirapp: OK ($stamp)" "El respaldo más reciente de la copia externa se descargó, descifró y cargó sin errores en una base de prueba.

Respaldo: $latest (subido $uploaded)

Filas por tabla:
$report
Es normal que hoy haya algunas filas más que en el respaldo." || logger -t dojirapp-restore-test 'MAIL: restore notification failed; restoration already verified'

printf 'OK: %s restaurado en contenedor aislado; %s tablas comprobadas\n' "$latest" "${#TABLES[@]}"
