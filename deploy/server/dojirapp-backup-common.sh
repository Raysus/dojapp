# Shared by dojirapp-db-backup.sh and dojirapp-restore-test.sh. Install at /usr/local/lib/.
# Secrets stay in root-only files: /root/.db-backup-passphrase, /root/.backup-upload-token.
COMPOSE_DIR=/opt/dozai
OUT_DIR=/root/backups
PASS_FILE=/root/.db-backup-passphrase
TOKEN_FILE=/root/.backup-upload-token
OFFSITE_HOST=dojirapp-backups.dojirapp.workers.dev
OFFSITE_URL=${BACKUP_OFFSITE_URL:-https://$OFFSITE_HOST}
MAIL_TO=${BACKUP_MAIL_TO:-ra.guti.el@gmail.com}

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

offsite_connect=()
offsite_route_checked=0

# Probe before a transfer. The alternate Cloudflare edge changes only the TCP
# destination. curl still validates TLS for the Worker and sends its original Host.
offsite_check_route() {
  if [[ "$offsite_route_checked" = 1 || "$OFFSITE_URL" != "https://$OFFSITE_HOST" ]]; then
    return 0
  fi
  if ! curl -s --head --connect-timeout 5 --max-time 8 -o /dev/null "$OFFSITE_URL/backups"; then
    offsite_connect=(--connect-to "$OFFSITE_HOST:443:workers.dev:443")
  fi
  offsite_route_checked=1
}

# curl against the off-site store; the token goes through a temp file so it never shows in `ps`.
offsite() {
  local hdr token rc=0
  offsite_check_route
  token=$(tr -d '\n' < "$TOKEN_FILE") || return
  [ -n "$token" ] || return 1
  hdr=$(mktemp) || return
  if printf 'Authorization: Bearer %s\n' "$token" > "$hdr"; then
    curl -sS --connect-timeout 10 --retry 3 --retry-delay 10 -m 300 \
      "${offsite_connect[@]}" -H @"$hdr" "$@" || rc=$?
  else
    rc=$?
  fi
  rm -f "$hdr"
  return $rc
}
