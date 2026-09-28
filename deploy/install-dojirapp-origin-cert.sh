#!/usr/bin/env bash
# Install Cloudflare Origin CA certs for dojirapp.cl on the VPS.
# Usage (on the server, or via ssh):
#   ./install-dojirapp-origin-cert.sh /path/to/cert.pem /path/to/key.pem
set -euo pipefail

CRT_SRC="${1:-}"
KEY_SRC="${2:-}"
DEST_DIR="${DEST_DIR:-/opt/dozai/caddy-certs}"

if [[ -z "$CRT_SRC" || -z "$KEY_SRC" ]]; then
  echo "Uso: $0 origin-cert.pem private-key.pem"
  exit 1
fi
if [[ ! -f "$CRT_SRC" || ! -f "$KEY_SRC" ]]; then
  echo "No encuentro los archivos"
  exit 1
fi

mkdir -p "$DEST_DIR"
cp -a "$DEST_DIR/dojirapp.crt" "$DEST_DIR/dojirapp.crt.bak.$(date +%s)" 2>/dev/null || true
cp -a "$DEST_DIR/dojirapp.key" "$DEST_DIR/dojirapp.key.bak.$(date +%s)" 2>/dev/null || true

install -m 644 "$CRT_SRC" "$DEST_DIR/dojirapp.crt"
install -m 640 "$KEY_SRC" "$DEST_DIR/dojirapp.key"

openssl x509 -in "$DEST_DIR/dojirapp.crt" -noout -issuer -subject -dates -ext subjectAltName

cd /opt/dozai
docker compose exec -T caddy caddy validate --config /etc/caddy/Caddyfile
docker compose restart caddy
sleep 2
echo "OK — en Cloudflare pon SSL/TLS mode: Full (strict)"
