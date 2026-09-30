#!/bin/bash
# Refresh the CSF allowlist of Cloudflare edge ranges for ports 80/443.
set -euo pipefail
v4=$(curl -fsS --max-time 20 https://www.cloudflare.com/ips-v4)
v6=$(curl -fsS --max-time 20 https://www.cloudflare.com/ips-v6)
# Refuse to apply a suspiciously short list (would lock out legitimate traffic).
[ "$(echo "$v4" | grep -cE "^[0-9.]+/[0-9]+$")" -ge 10 ] || exit 1
tmp=$(mktemp)
{ echo "# Cloudflare edge ranges: only they may reach 80/443 (origin sits behind Cloudflare). Source: cloudflare.com/ips"
  for c in $v4 $v6; do echo "tcp|in|d=80|s=$c"; echo "tcp|in|d=443|s=$c"; done; } > "$tmp"
if ! cmp -s "$tmp" /etc/csf/cloudflare.allow; then
  mv "$tmp" /etc/csf/cloudflare.allow && chmod 600 /etc/csf/cloudflare.allow && csf -r >/dev/null
  logger "update-cloudflare-allow: ranges changed, csf reloaded"
else
  rm -f "$tmp"
fi
