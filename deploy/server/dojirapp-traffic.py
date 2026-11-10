#!/usr/bin/env python3
"""Publish aggregate public navigation from the existing Caddy access logs."""

import gzip
import hashlib
import json
import os
import re
import subprocess
import tempfile
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path('/opt/dozai')
DAY = 86400
SESSION = 30 * 60
WINDOWS = (7, 30)
PAGES = {
    '/': 'Inicio', '/planes': 'Planes', '/crear-escuela': 'Crear escuela',
    '/ayuda': 'Ayuda', '/instalar': 'Instalar', '/soporte': 'Soporte',
    '/marca': 'Marca', '/privacy': 'Privacidad', '/privacidad': 'Privacidad',
    '/terminos': 'Términos', '/cookies': 'Cookies', '/autorizaciones': 'Autorizaciones',
}
ROBOT = re.compile(r'bot\b|crawl|spider|headless|monitor|preview|checkly|lighthouse', re.I)


def caddy_logs():
    container = subprocess.check_output(
        ['docker', 'compose', 'ps', '-q', 'caddy'], cwd=ROOT, text=True, timeout=15,
    ).strip()
    if not container or '\n' in container:
        raise ValueError('Servicio Caddy no disponible')
    mount = subprocess.check_output([
        'docker', 'inspect', '--format',
        '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Source}}{{end}}{{end}}', container,
    ], cwd=ROOT, text=True, timeout=15).strip()
    if not Path(mount).is_absolute():
        raise ValueError('Volumen de Caddy no disponible')
    return Path(mount) / 'logs'


def log_entries(directory, cutoff):
    archives = sorted(directory.glob('access-*.log.gz'))
    for path in [*archives, directory / 'access.log']:
        archived = path.suffix == '.gz'
        if archived and path.stat().st_mtime < cutoff:
            continue
        opener = gzip.open if archived else open
        with opener(path, 'rb') as stream:
            for line in stream:
                try:
                    row = json.loads(line)
                except (ValueError, UnicodeError):
                    continue
                if isinstance(row, dict):
                    yield row


def header(headers, name):
    return ' '.join(headers.get(name, []))


def navigation(row):
    request = row.get('request') or {}
    if request.get('host') != 'dojirapp.cl' or request.get('method') != 'GET':
        return None
    uri = request.get('uri', '')
    path = uri.partition('?')[0].rstrip('/') or '/'
    page = PAGES.get(path)
    if path.startswith('/ayuda/') and path.count('/') == 2:
        page = PAGES['/ayuda']
    if re.fullmatch(r'/e/[a-z0-9-]+', path):
        page = 'Páginas de escuelas'
    if not page:
        return None
    headers = request.get('headers') or {}
    agent = header(headers, 'User-Agent')
    ip = request.get('client_ip')
    if (
        not ip or not agent.startswith('Mozilla/') or ROBOT.search(agent)
        or 'text/html' not in header(headers, 'Accept').lower()
        or header(headers, 'Sec-Fetch-Mode') not in ('', 'navigate')
        or header(headers, 'Sec-Fetch-Dest') not in ('', 'document')
        or header(headers, 'Sec-Purpose') or header(headers, 'Purpose')
    ):
        return None
    content = header(row.get('resp_headers') or {}, 'Content-Type').lower()
    if (row.get('status') == 200 and 'text/html' in content) or row.get('status') == 304:
        return page, ip, agent
    return None


def traffic(entries, now):
    cutoff = now - max(WINDOWS) * DAY
    salt = os.urandom(16)
    last_seen = {}
    views = {days: Counter() for days in WINDOWS}
    visits = Counter()
    available_since = None
    for row in entries:
        ts = row.get('ts')
        if not isinstance(ts, (int, float)) or not cutoff - SESSION <= ts <= now:
            continue
        if (row.get('request') or {}).get('host') == 'dojirapp.cl':
            available_since = ts if available_since is None else min(available_since, ts)
        event = navigation(row)
        if not event:
            continue
        page, ip, agent = event
        # The temporary key is only for grouping requests in this process.
        key = hashlib.blake2b(f'{ip}\0{agent}'.encode(), key=salt, digest_size=16).digest()
        previous = last_seen.get(key)
        new_visit = previous is None or ts - previous >= SESSION
        last_seen[key] = ts if previous is None else max(ts, previous)
        for days in WINDOWS:
            if ts >= now - days * DAY:
                views[days][page] += 1
                visits[days] += new_visit
    if available_since is None:
        raise ValueError('No hay registros recientes de Caddy')
    return {
        'generatedAt': datetime.fromtimestamp(now, timezone.utc).isoformat(),
        'availableSince': datetime.fromtimestamp(available_since, timezone.utc).isoformat(),
        'periods': {
            str(days): {
                'visits': visits[days],
                'pageViews': sum(views[days].values()),
                'pages': [
                    {'name': name, 'views': count}
                    for name, count in sorted(views[days].items(), key=lambda item: (-item[1], item[0]))[:10]
                ],
            } for days in WINDOWS
        },
    }


def main():
    now = datetime.now(timezone.utc).timestamp()
    result = traffic(log_entries(caddy_logs(), now - max(WINDOWS) * DAY - SESSION), now)
    output = ROOT / 'operations-status'
    output.mkdir(mode=0o755, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=output, delete=False) as stream:
        temporary = Path(stream.name)
        try:
            json.dump(result, stream, ensure_ascii=False)
            stream.flush()
            temporary.chmod(0o644)
            temporary.replace(output / 'traffic.json')
        finally:
            temporary.unlink(missing_ok=True)


if __name__ == '__main__':
    main()
