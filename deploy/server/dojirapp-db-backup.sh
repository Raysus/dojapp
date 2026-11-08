#!/bin/bash
# Daily encrypted Dojirapp database backup: kept on the server, uploaded to the off-site store
# (Cloudflare Worker + KV, write-once, 90 days) and emailed on Sundays.
# The owner keeps a copy of the passphrase; without it backups cannot be restored.
# Cron: 30 3 * * * /usr/local/sbin/dojirapp-db-backup.sh
set -euo pipefail
umask 077
. /usr/local/lib/dojirapp-backup-common.sh

KEEP_DAYS=60
mode=${1:-daily}
case "$mode" in
  daily) journal_tag=dojirapp-db-backup ;;
  --retry) journal_tag=dojirapp-backup-retry; BACKUP_NO_MAIL=1 ;;
  *) printf 'Uso: %s [--retry]\n' "$0" >&2; exit 2 ;;
esac

work=""
trap 'if [ -n "$work" ]; then rm -rf -- "$work"; fi' EXIT
fail() {
  local msg="$1"
  logger -t "$journal_tag" "FAILED: $msg"
  if [ "${BACKUP_NO_MAIL:-0}" != 1 ] && [ -n "$RESEND_API_KEY" ]; then
    send_mail "FALLÓ el respaldo diario de Dojirapp ($stamp)" "El respaldo diario de la base de datos falló en el servidor.

Error: $msg

Revisa el servidor: journalctl -t dojirapp-db-backup" || true
  fi
  exit 1
}
trap 'fail "error inesperado en la línea $LINENO"' ERR

[ -s "$PASS_FILE" ] || fail "no existe la frase de cifrado ($PASS_FILE)"
[ -s "$TOKEN_FILE" ] || fail "no existe el token de la copia externa ($TOKEN_FILE)"
if [ "${BACKUP_NO_MAIL:-0}" != 1 ] && [ -z "$RESEND_API_KEY" ]; then
  logger -t dojirapp-db-backup "MAIL: RESEND_API_KEY missing"
fi

mkdir -p "$OUT_DIR"
exec 9>/run/lock/dojirapp-db-backup.lock
if [ "$mode" = --retry ]; then
  flock -n 9 || exit 0
else
  flock -w 900 9 || fail 'no se pudo obtener el bloqueo del respaldo'
fi
work=$(mktemp -d "$OUT_DIR/.backup-XXXXXX")

store_snapshot() {
  local source="$1" name status
  name=$(basename "$source")
  local url="$OFFSITE_URL/backups/$name"
  if status=$(offsite -o /dev/null -w '%{http_code}' -X PUT -H 'Content-Type: application/octet-stream' --data-binary @"$source" "$url"); then
    case "$status" in
      201) offsite_note='Copia externa: subida.'; return 0 ;;
      409)
        if offsite -f -o "$work/remote.gpg" "$url" && cmp -s "$source" "$work/remote.gpg"; then
          offsite_note='Copia externa: original cotejado.'
          return 0
        fi
        offsite_note='La copia existente no pudo cotejarse con el archivo local.' ;;
      *) offsite_note="No se pudo subir la copia externa (HTTP $status)." ;;
    esac
  else
    offsite_note="No se pudo conectar con la copia externa (curl código $?)."
  fi
  return 1
}

offsite_check_route
if [ "$mode" = --retry ]; then
  offsite -f -o "$work/external.json" "$OFFSITE_URL/backups" || fail 'no se pudo listar el almacén externo'
  python3 - "$work/external.json" "$OUT_DIR" "$stamp" "$KEEP_DAYS" > "$work/pending" <<'PY'
import datetime as dt
import json
from pathlib import Path
import re
import sys

listing, directory, stamp, retention = sys.argv[1:]
external = json.loads(Path(listing).read_text())
if not isinstance(external, list) or any(not isinstance(entry, dict) or not isinstance(entry.get('name'), str) for entry in external):
    raise ValueError('Inventario externo inválido')
names = {entry['name'] for entry in external}
today = dt.date.fromisoformat(stamp)
pending = []
for path in sorted(Path(directory).glob('dojirapp-*.sql.gz.gpg'), reverse=True):
    match = re.fullmatch(r'dojirapp-(\d{4}-\d{2}-\d{2})\.sql\.gz\.gpg', path.name)
    if not match or path.name in names or not path.is_file() or path.is_symlink():
        continue
    try:
        age = (today - dt.date.fromisoformat(match[1])).days
    except ValueError:
        continue
    if 0 <= age <= int(retention):
        pending.append(path.name)
for name in pending[:10]:
    print(name)
PY
  verified=0
  failed=0
  while IFS= read -r name; do
    file="$OUT_DIR/$name"
    if ! gpg --batch --quiet --decrypt --passphrase-file "$PASS_FILE" "$file" 2>/dev/null | gzip -t; then
      logger -t "$journal_tag" "FAILED: $name no superó la integridad local"
      failed=$((failed+1))
      continue
    fi
    if store_snapshot "$file"; then
      verified=$((verified+1))
      logger -t "$journal_tag" "OK: $name $offsite_note"
      if [ "$name" = "dojirapp-$stamp.sql.gz.gpg" ]; then
        logger -t dojirapp-db-backup "OK: $name recuperado por reintento. $offsite_note"
      fi
    else
      logger -t "$journal_tag" "FAILED: $name $offsite_note"
      failed=$((failed+1))
    fi
  done < "$work/pending"
  printf 'Reintentos: %d verificados, %d fallidos\n' "$verified" "$failed"
  [ "$failed" -eq 0 ] || exit 1
  exit 0
fi

file="$OUT_DIR/dojirapp-$stamp.sql.gz.gpg"
if [ -e "$file" ]; then
  tables=$(gpg --batch --quiet --decrypt --passphrase-file "$PASS_FILE" "$file" 2>/dev/null | gzip -dc | awk '/^COPY / {count++} END {print count+0}') \
    || fail 'la copia local del día no superó la integridad'
else
  docker compose exec -T postgres pg_dump -U "$(envget POSTGRES_USER)" "$(envget POSTGRES_DB)" </dev/null | gzip -9 > "$work/dump.sql.gz"
  tables=$(gzip -dc "$work/dump.sql.gz" | awk '/^COPY / {count++} END {print count+0}')
  [ "$tables" -ge 10 ] || fail "el volcado parece incompleto ($tables tablas)"
  gpg --batch --quiet --symmetric --cipher-algo AES256 --passphrase-file "$PASS_FILE" -o "$work/snapshot.gpg" "$work/dump.sql.gz"
  mv "$work/snapshot.gpg" "$file"
  rm -f "$work/dump.sql.gz"
fi
[ "$tables" -ge 10 ] || fail "el respaldo parece incompleto ($tables tablas)"
store_snapshot "$file" || fail "$offsite_note"
find "$OUT_DIR" -maxdepth 1 -name 'dojirapp-*.sql.gz.gpg' -mtime +$KEEP_DAYS -delete

size=$(du -h "$file" | cut -f1)
logger -t dojirapp-db-backup "OK: $(basename "$file") $size $tables tables. $offsite_note"
[ "${BACKUP_NO_MAIL:-0}" != 1 ] && [ -n "$RESEND_API_KEY" ] || exit 0
[ "$(date +%u)" = 7 ] || [ "${BACKUP_FORCE_MAIL:-}" = 1 ] || exit 0

reboot_note="No hay reinicio pendiente."
dnf needs-restarting -r >/dev/null 2>&1 || reboot_note="ATENCIÓN: hay actualizaciones de seguridad instaladas que requieren reiniciar el servidor."

if send_mail "Respaldo semanal de Dojirapp ($stamp)" "Respaldo de la base de datos de Dojirapp.

Archivo adjunto: $(basename "$file") ($size, $tables tablas), cifrado con AES-256 usando la frase de respaldos.
Se respalda todos los días: queda copia en el servidor ($KEEP_DAYS días) y fuera de él, en Cloudflare (90 días). Este correo llega solo los domingos.
$offsite_note
Servidor: $reboot_note

Cómo restaurar (necesitas la frase):
1. gpg -o respaldo.sql.gz -d $(basename "$file")
2. gunzip respaldo.sql.gz
3. Cargarlo en una base vacía: psql -U <usuario> -d <base> -f respaldo.sql

No reenvíes este correo." "$file"; then
  logger -t dojirapp-db-backup 'MAIL: weekly copy sent'
else
  logger -t dojirapp-db-backup 'MAIL: weekly notification failed; encrypted backup already stored'
fi
