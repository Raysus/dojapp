#!/bin/bash
# Run external commands after csf configures iptables

# Docker Compose uses br-* bridges; csf DOCKER=1 only covers docker0.
# Allow container egress (Resend API, etc.) and replies.
for rule in \
  "-i br-+ ! -o br-+ -j ACCEPT" \
  "-o br-+ -m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT" \
  "-i br-+ -o br-+ -j ACCEPT"; do
  iptables -C FORWARD $rule 2>/dev/null || iptables -I FORWARD $rule
done

# When Docker routes published ports itself (DNAT + FORWARD), inbound traffic skips CSF INPUT rules.
# Mirror the Cloudflare-only policy for 80/443 in DOCKER-USER, which Docker never flushes.
ipset create cloudflare4 hash:net -exist
ipset flush cloudflare4
grep -oE "s=[0-9.]+/[0-9]+" /etc/csf/cloudflare.allow | cut -d= -f2 | sort -u | while read -r net; do
  ipset add cloudflare4 "$net" -exist
done
iptables -N DOCKER-USER 2>/dev/null || true
iptables -F DOCKER-USER
iptables -A DOCKER-USER -i ens192 -p tcp -m multiport --dports 80,443 -m set ! --match-set cloudflare4 src -j DROP
iptables -A DOCKER-USER -j RETURN
