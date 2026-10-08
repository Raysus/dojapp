# Shared by dojirapp-db-backup.sh and dojirapp-restore-test.sh. Install at /usr/local/lib/.
# Secrets stay in root-only files: /root/.db-backup-passphrase, /root/.backup-upload-token.
COMPOSE_DIR=/opt/dozai
OUT_DIR=/root/backups
PASS_FILE=/root/.db-backup-passphrase
TOKEN_FILE=/root/.backup-upload-token
OFFSITE_URL=${BACKUP_OFFSITE_URL:-https://dojirapp-backups.dojirapp.workers.dev}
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

# curl against the off-site store; the token goes through a temp file so it never shows in `ps`.
offsite() {
  local hdr rc=0
  hdr=$(mktemp)
  printf 'Authorization: Bearer %s\n' "$(tr -d '\n' < "$TOKEN_FILE")" > "$hdr"
  curl -sS --retry 3 --retry-delay 10 -m 300 -H @"$hdr" "$@" || rc=$?
  rm -f "$hdr"
  return $rc
}
