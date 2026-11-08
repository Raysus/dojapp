#!/usr/bin/env python3
"""Persist recent backup results outside the boot journal."""

import argparse
import datetime as dt
import fcntl
import json
import os
from pathlib import Path
import tempfile


STATE = Path('/var/lib/dojirapp-backup')
KINDS = ('sql-restore', 'full-backup', 'full-restore')
STATUSES = ('SUCCESS', 'FAILED')
HISTORY = 15


def read_events(kind, directory=STATE):
    if kind not in KINDS:
        raise ValueError('Tipo de resultado inválido')
    try:
        records = json.loads((directory / f'{kind}.json').read_text())
    except (OSError, ValueError):
        return []
    if not isinstance(records, list):
        return []
    events = []
    for record in records[-HISTORY:]:
        if not isinstance(record, dict) or record.get('status') not in STATUSES:
            continue
        try:
            at = dt.datetime.fromisoformat(record['at'])
            if at.tzinfo is not None:
                events.append({'at': at.isoformat(), 'status': record['status']})
        except (KeyError, TypeError, ValueError):
            continue
    return events


def record_result(kind, status, directory=STATE):
    if kind not in KINDS or status not in STATUSES:
        raise ValueError('Resultado inválido')
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (directory / f'{kind}.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        events = read_events(kind, directory)
        events.append({'at': dt.datetime.now(dt.timezone.utc).isoformat(), 'status': status})
        with tempfile.NamedTemporaryFile(mode='w', dir=directory, delete=False) as pending:
            try:
                json.dump(events[-HISTORY:], pending)
                pending.flush()
                os.fsync(pending.fileno())
                os.replace(pending.name, directory / f'{kind}.json')
                directory_fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY)
                try:
                    os.fsync(directory_fd)
                finally:
                    os.close(directory_fd)
            finally:
                Path(pending.name).unlink(missing_ok=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('kind', choices=KINDS)
    parser.add_argument('status', choices=STATUSES)
    options = parser.parse_args()
    os.umask(0o077)
    record_result(options.kind, options.status)
