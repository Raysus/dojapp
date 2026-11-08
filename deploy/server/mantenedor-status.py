#!/usr/bin/env python3
"""Read-only operations metadata. Never exports backup contents, env, tokens or logs."""
import datetime
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess

from dojirapp_backup_status import read_events

ROOT = Path('/opt/dozai')
OUT = ROOT / 'operations-status'

def command(args):
    try:
        return subprocess.check_output(args, cwd=ROOT, stderr=subprocess.DEVNULL, timeout=20, text=True)
    except (OSError, subprocess.SubprocessError):
        return ''

def journal(tag):
    rows = command(['journalctl', '-t', tag, '-n', '150', '-o', 'json', '--no-pager'])
    events = []
    for row in rows.splitlines():
        try:
            item = json.loads(row)
            message = str(item.get('MESSAGE', ''))
            state = 'SUCCESS' if message.startswith('OK:') else 'FAILED' if message.startswith('FAILED:') else None
            if state:
                at = datetime.datetime.fromtimestamp(int(item['__REALTIME_TIMESTAMP']) / 1_000_000, datetime.timezone.utc).isoformat()
                events.append({'at': at, 'status': state})
        except (ValueError, KeyError, TypeError):
            continue
    return events[-15:]

def main():
    now = datetime.datetime.now(datetime.timezone.utc).isoformat()
    schedule = command(['crontab', '-l'])
    for file in Path('/etc/cron.d').glob('*'):
        if file.is_file():
            try:
                schedule += '\n' + file.read_text()
            except (OSError, UnicodeError):
                pass
    schedule = '\n'.join(line for line in schedule.splitlines() if not line.lstrip().startswith('#'))
    backups = []
    for file in sorted(Path('/root/backups').glob('dojirapp-*.sql.gz.gpg'), key=lambda p: p.stat().st_mtime, reverse=True)[:10]:
        stat = file.stat()
        record = {'name': file.name, 'bytes': stat.st_size, 'at': datetime.datetime.fromtimestamp(stat.st_mtime, datetime.timezone.utc).isoformat()}
        if not backups:
            digest = hashlib.sha256()
            with file.open('rb') as stream:
                for block in iter(lambda: stream.read(1024 * 1024), b''):
                    digest.update(block)
            record['sha256'] = digest.hexdigest()
        backups.append(record)
    containers = []
    for line in command(['docker', 'compose', 'ps', '--format', 'json', '--all']).splitlines():
        try:
            value = json.loads(line)
            for item in value if isinstance(value, list) else [value]:
                if item.get('Service') in ['dojirapp-api', 'dojirapp-web', 'oikka-web', 'isshin', 'postgres', 'redis', 'caddy', 'mantenedor-gateway']:
                    containers.append({'service': item['Service'], 'state': item.get('State'), 'health': item.get('Health') or None})
        except (ValueError, KeyError, TypeError):
            pass
    disk = shutil.disk_usage(ROOT)
    memory = {}
    try:
        memory = {line.split(':')[0]: int(line.split()[1]) * 1024 for line in Path('/proc/meminfo').read_text().splitlines() if line.startswith(('MemTotal:', 'MemAvailable:'))}
    except (OSError, ValueError):
        pass
    release = ROOT / 'dojirapp/backend/RELEASE'
    version = release.read_text().strip()[:80] if release.is_file() else None
    data = {'schema': 1, 'available': True, 'generatedAt': now,
            'backup': {'scheduled': 'dojirapp-db-backup.sh' in schedule, 'files': backups, 'events': journal('dojirapp-db-backup'), 'scope': 'Base de datos de Dojirapp; copias locales cifradas y resultado de subida externa según el registro del proceso.'},
            'restore': {'scheduled': 'dojirapp-restore-test.sh' in schedule, 'events': read_events('sql-restore') or journal('dojirapp-restore-test')},
            'fullRecovery': {'scheduled': 'dojirapp-full-backup.py backup-and-restore' in schedule,
                             'backup': read_events('full-backup'), 'restore': read_events('full-restore')},
            'infrastructure': {'diskUsedBytes': disk.used, 'diskTotalBytes': disk.total, 'memoryTotalBytes': memory.get('MemTotal'), 'memoryAvailableBytes': memory.get('MemAvailable'), 'containers': containers},
            'release': {'api': version, 'collectedAt': now}}
    OUT.mkdir(mode=0o755, parents=True, exist_ok=True)
    os.chmod(OUT, 0o755)
    temporary = OUT / 'status.next.json'
    fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o644)
    with os.fdopen(fd, 'w') as stream:
        json.dump(data, stream, ensure_ascii=False)
    os.chmod(temporary, 0o644)
    os.replace(temporary, OUT / 'status.json')

if __name__ == '__main__':
    main()
