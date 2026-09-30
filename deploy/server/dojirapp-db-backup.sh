#!/bin/bash
# Weekly encrypted Dojirapp database backup, emailed through Resend.
# Passphrase: /root/.db-backup-passphrase (root-only). The owner keeps a copy; without it backups cannot be restored.
set -euo pipefail
umask 077

COMPOSE_DIR=/opt/dozai
OUT_DIR=/root/backups
PASS_FILE=/root/.db-backup-passphrase
MAIL_TO=${BACKUP_MAIL_TO:-ra.guti.el@gmail.com}
KEEP_DAYS=60

cd "$COMPOSE_DIR"
envget() { { grep -E "^$1=" .env || true; } | head -1 | cut -d= -f2-; }
RESEND_API_KEY=$(envget RESEND_API_KEY)
MAIL_FROM=$(envget MAIL_FROM); MAIL_FROM=${MAIL_FROM:-Dojirapp <no-reply@dojirapp.cl>}
stamp=$(date +%Y-%m-%d)

send_mail() { # subject, text, [attachment path]
  SUBJECT="$1" TEXT="$2" ATTACH="${3:-}" FROM="$MAIL_FROM" TO="$MAIL_TO" KEY="$RESEND_API_KEY" python3 - <<'PY'
import base64, json, os, urllib.request
payload = {"from": os.environ["FROM"], "to": [os.environ["TO"]], "subject": os.environ["SUBJECT"], "text": os.environ["TEXT"]}
path = os.environ.get("ATTACH")
if path:
    payload["attachments"] = [{"filename": os.path.basename(path), "content": base64.b64encode(open(path, "rb").read()).decode()}]
req = urllib.request.Request("https://api.resend.com/emails", data=json.dumps(payload).encode(),
    headers={"Authorization": "Bearer " + os.environ["KEY"], "Content-Type": "application/json", "User-Agent": "dojirapp-backup"})
urllib.request.urlopen(req, timeout=60).read()
PY
}

tmp=""
fail() {
  local msg="$1"
  [ -n "$tmp" ] && rm -f "$tmp"
  logger -t dojirapp-db-backup "FAILED: $msg"
  send_mail "FALLÓ el respaldo semanal de Dojirapp ($stamp)" "El respaldo semanal de la base de datos falló en el servidor.

Error: $msg

Revisa el servidor: journalctl -t dojirapp-db-backup" || true
  exit 1
}
trap 'fail "error inesperado en la línea $LINENO"' ERR

[ -s "$PASS_FILE" ] || fail "no existe la frase de cifrado ($PASS_FILE)"
[ -n "$RESEND_API_KEY" ] || { logger -t dojirapp-db-backup "FAILED: RESEND_API_KEY missing"; exit 1; }

mkdir -p "$OUT_DIR"
tmp=$(mktemp "$OUT_DIR/.dump-XXXXXX.sql.gz")
docker compose exec -T postgres pg_dump -U "$(envget POSTGRES_USER)" "$(envget POSTGRES_DB)" | gzip -9 > "$tmp"
tables=$(zcat "$tmp" | grep -c '^COPY ' || true)
[ "$tables" -ge 10 ] || fail "el volcado parece incompleto ($tables tablas)"

file="$OUT_DIR/dojirapp-$stamp.sql.gz.gpg"
gpg --batch --yes --quiet --symmetric --cipher-algo AES256 --passphrase-file "$PASS_FILE" -o "$file" "$tmp"
rm -f "$tmp"; tmp=""
find "$OUT_DIR" -name 'dojirapp-*.sql.gz.gpg' -mtime +$KEEP_DAYS -delete

size=$(du -h "$file" | cut -f1)
reboot_note="No hay reinicio pendiente."
dnf needs-restarting -r >/dev/null 2>&1 || reboot_note="ATENCIÓN: hay actualizaciones de seguridad instaladas que requieren reiniciar el servidor."

send_mail "Respaldo semanal de Dojirapp ($stamp)" "Respaldo semanal de la base de datos de Dojirapp.

Archivo adjunto: $(basename "$file") ($size, $tables tablas), cifrado con AES-256 usando la frase de respaldos.
En el servidor se guardan también los últimos $KEEP_DAYS días en $OUT_DIR.
Servidor: $reboot_note

Cómo restaurar (necesitas la frase):
1. gpg -o respaldo.sql.gz -d $(basename "$file")
2. gunzip respaldo.sql.gz
3. Cargarlo en una base vacía: psql -U <usuario> -d <base> -f respaldo.sql

No reenvíes este correo." "$file"

logger -t dojirapp-db-backup "OK: $(basename "$file") $size $tables tables emailed to $MAIL_TO"
