#!/bin/bash
# Daily encrypted Dojirapp database backup: kept on the server, uploaded to the off-site store
# (Cloudflare Worker + KV, write-once, 90 days) and emailed on Sundays.
# The owner keeps a copy of the passphrase; without it backups cannot be restored.
# Cron: 30 3 * * * /usr/local/sbin/dojirapp-db-backup.sh
set -euo pipefail
umask 077
. /usr/local/lib/dojirapp-backup-common.sh

KEEP_DAYS=60

tmp=""
fail() {
  local msg="$1"
  [ -n "$tmp" ] && rm -f "$tmp"
  logger -t dojirapp-db-backup "FAILED: $msg"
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
tmp=$(mktemp "$OUT_DIR/.dump-XXXXXX.sql.gz")
docker compose exec -T postgres pg_dump -U "$(envget POSTGRES_USER)" "$(envget POSTGRES_DB)" </dev/null | gzip -9 > "$tmp"
tables=$(zcat "$tmp" | grep -c '^COPY ' || true)
[ "$tables" -ge 10 ] || fail "el volcado parece incompleto ($tables tablas)"

file="$OUT_DIR/dojirapp-$stamp.sql.gz.gpg"
gpg --batch --yes --quiet --symmetric --cipher-algo AES256 --passphrase-file "$PASS_FILE" -o "$file" "$tmp"
rm -f "$tmp"; tmp=""
find "$OUT_DIR" -name 'dojirapp-*.sql.gz.gpg' -mtime +$KEEP_DAYS -delete

status=$(offsite -o /dev/null -w '%{http_code}' -X PUT -H 'Content-Type: application/octet-stream' \
  --data-binary @"$file" "$OFFSITE_URL/backups/$(basename "$file")") \
  || fail "no se pudo conectar con la copia externa (curl código $?)"
case "$status" in
  201) offsite_note="Copia externa: subida." ;;
  409) offsite_note="Copia externa: ya existía la de hoy." ;;
  *) fail "no se pudo subir la copia externa (HTTP $status)" ;;
esac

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
