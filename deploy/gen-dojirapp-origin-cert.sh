#!/usr/bin/env bash
# Origin TLS for dojirapp.cl behind Cloudflare.
# Prefer a Cloudflare Origin CA cert (Full strict). This script creates a
# self-signed fallback that works with Cloudflare SSL mode "Full" (not strict).
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)/caddy-certs"
mkdir -p "$DIR"
CRT="$DIR/dojirapp.crt"
KEY="$DIR/dojirapp.key"

if [[ -f "$CRT" && -f "$KEY" ]]; then
  echo "Already exists: $CRT"
  exit 0
fi

openssl req -x509 -newkey rsa:2048 -sha256 -nodes -days 825 \
  -keyout "$KEY" \
  -out "$CRT" \
  -subj "/CN=dojirapp.cl/O=Dojirapp" \
  -addext "subjectAltName=DNS:dojirapp.cl,DNS:www.dojirapp.cl,DNS:mantenedor.dojirapp.cl"

chmod 640 "$KEY" "$CRT"
echo "Wrote $CRT and $KEY"
echo "In Cloudflare: SSL/TLS → Full (or Full strict if you replace with Origin CA)."
