#!/usr/bin/env python3
"""Encrypted infrastructure backup + isolated recovery exercise. Never prints secrets.

Production collection reads PostgreSQL/SQLite through their backup interfaces.
No production database is restored and no services are stopped. Remote files use
a separate prefix, so SQL retention checks and the existing restore job stay intact.
"""
from __future__ import annotations
import argparse
import datetime as dt
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import subprocess
import tarfile
import tempfile
import time
from urllib.parse import urlsplit
import uuid

from dojirapp_backup_status import STATE, record_result

CHUNK = 20 * 1024 * 1024
MIN_FREE = 3 * 1024**3
PART = re.compile(r"archive-dojirapp-\d{8}T\d{6}Z-[a-f0-9]{8}\.part-\d{3}\.gpg")
MANIFEST = re.compile(r"archive-dojirapp-\d{8}T\d{6}Z-[a-f0-9]{8}\.manifest\.json")
EXCLUDE = {'.git', 'node_modules', 'dist', 'coverage', 'android', 'ios', '__pycache__', '.wrangler'}
SERVICES = {'mantenedor-gateway': {'/data'}, 'oikka-web': {'/app/data', '/app/uploads'}, 'isshin': {'/app/data', '/app/uploads'}}

class BackupError(Exception):
    pass

def command(args, *, cwd=None, output=None, timeout=600):
    result = subprocess.run(args, cwd=cwd, stdin=subprocess.DEVNULL, stdout=output if output is not None else subprocess.PIPE,
                            stderr=subprocess.PIPE, timeout=timeout)
    if result.returncode:
        # Command output may contain secrets, SQL rows or configuration: never log it.
        raise BackupError('Falló una operación de copia o restauración; el resultado no se considera válido')
    return (result.stdout or b'').decode().strip() if output is None else ''

def digest(path):
    h = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''): h.update(block)
    return h.hexdigest()

def db_copy(source, target):
    target.parent.mkdir(parents=True, exist_ok=True)
    src=sqlite3.connect(source.resolve().as_uri() + '?mode=ro', uri=True, timeout=20)
    dst=sqlite3.connect(target)
    try:
        src.backup(dst)
        dst.execute('PRAGMA journal_mode=DELETE')
    finally:
        dst.close();src.close()

def copy_stable(source, target, allow_file_links=False):
    """Reject a changing tree instead of certifying a torn copy; SQLite uses online backup."""
    def files():
        result=[]
        for directory, dirs, names in os.walk(source, followlinks=False):
            dirs[:]=[name for name in dirs if name not in EXCLUDE]
            if any((Path(directory)/name).is_symlink() for name in dirs): raise BackupError('Un directorio de la copia requiere revisar sus enlaces')
            result.extend(Path(directory)/name for name in names if not name.endswith(('.log','-wal','-shm')))
        return sorted(result)
    for _ in range(4):
        items = files()
        before = {str(p.relative_to(source)): (p.stat().st_size, p.stat().st_mtime_ns, p.stat().st_ctime_ns) for p in items}
        shutil.rmtree(target, ignore_errors=True); target.mkdir(parents=True)
        snapshots = set()
        for file in items:
            if file.is_symlink() and not (allow_file_links and file.resolve().is_file()): raise BackupError('La copia contiene un enlace simbólico; requiere revisión antes de continuar')
            dest = target / file.relative_to(source); dest.parent.mkdir(parents=True, exist_ok=True)
            with file.open('rb') as f: header = f.read(16)
            if header == b'SQLite format 3\0': db_copy(file, dest); snapshots.add(str(file.relative_to(source)))
            else: shutil.copy2(file, dest)
        after = {str(p.relative_to(source)): (p.stat().st_size, p.stat().st_mtime_ns, p.stat().st_ctime_ns) for p in files()}
        # Main SQLite files may checkpoint during a consistent online backup.
        if {k:v for k,v in before.items() if k not in snapshots} == {k:v for k,v in after.items() if k not in snapshots}: return
        time.sleep(.3)
    raise BackupError('Los archivos siguen cambiando; repetir en una ventana tranquila')

def collect(root, tree):
    compose = ['docker', 'compose']
    cfg = tree / 'configuration'; cfg.mkdir()
    for name in ['.env', 'docker-compose.yml', 'Caddyfile']:
        if not (root/name).is_file(): raise BackupError('Falta configuración necesaria para recuperar el servidor')
        shutil.copy2(root/name, cfg/name)
    for name in ['secrets', 'caddy-certs']:
        if not (root/name).is_dir(): raise BackupError('Faltan secretos o certificados que deben conservarse')
        copy_stable(root/name, cfg/name, allow_file_links=(name=='caddy-certs'))
    for name in ['dojirapp/backend', 'dojirapp/frontend', 'mantenedor-gateway', 'mantenedor', 'portal', 'oikka-chile', 'isshinryutemuco']:
        if not (root/name).is_dir(): raise BackupError('Falta una carpeta de aplicación necesaria para recuperar el conjunto')
        copy_stable(root/name, tree/'sources'/name)
    if (root/'malware-scanner').is_dir():
        copy_stable(root/'malware-scanner', cfg/'malware-scanner')
    host = tree/'host'; host.mkdir()
    cron = subprocess.run(['crontab', '-l'], capture_output=True, text=True)
    if cron.returncode not in [0,1]: raise BackupError('No se pudo leer la programación operativa')
    (host/'root.crontab').write_text(cron.stdout)
    for path in [Path('/etc/cron.d'), Path('/etc/ssh/sshd_config.d')]:
        copy_stable(path, host/path.name)
    for path in [Path('/usr/local/lib/dojirapp-backup-common.sh'), *Path('/usr/local/sbin').glob('dojirapp-*'), Path('/usr/local/sbin/dojirapp_backup_status.py'), Path('/usr/local/sbin/mantenedor-status.py'), Path('/usr/local/sbin/update-cloudflare-allow.sh')]:
        if path.is_file(): shutil.copy2(path, host/path.name)
    if STATE.is_dir():
        copy_stable(STATE, host/'backup-status')
    (tree/'database.sql').parent.mkdir(exist_ok=True)
    with (tree/'database.sql').open('wb') as out:
        command(compose+['exec','-T','postgres','sh','-c','exec pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"'], cwd=root, output=out)
    images = {'_references':{}}
    for service in ['postgres', 'redis', *SERVICES]:
        cid = command(compose+['ps','-q',service],cwd=root)
        if not cid: raise BackupError('Un servicio requerido no está en ejecución')
        info = json.loads(command(['docker','inspect',cid]))[0]
        images[service] = info['Image']
        images['_references'][service]=info['Config']['Image']
        if service in SERVICES:
            mounts = [m for m in info['Mounts'] if m['Type']=='volume' and m['Destination'] in SERVICES[service]]
            if len(mounts)!=len(SERVICES[service]): raise BackupError('Los volúmenes no coinciden con el inventario esperado')
            for mount in mounts:
                name = service+'-'+mount['Destination'].strip('/').replace('/','-')
                copy_stable(Path(mount['Source']), tree/'volumes'/name)
    rdb = '/tmp/dojirapp-full-'+uuid.uuid4().hex+'.rdb'
    try:
        command(compose+['exec','-T','redis','sh','-c','REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli --rdb "$1"','backup',rdb],cwd=root)
        command(compose+['cp','redis:'+rdb,str(tree/'redis.rdb')],cwd=root)
    finally:
        command(compose+['exec','-T','redis','rm','-f',rdb],cwd=root)
    (tree/'images.json').write_text(json.dumps(images))
    checks = {str(p.relative_to(tree)):digest(p) for p in tree.rglob('*') if p.is_file()}
    (tree/'checksums.json').write_text(json.dumps(checks))

def encrypt(tree, path, passfile):
    # Temporary plaintext stays inside a root-only directory and is removed by the caller.
    plain = tree.parent/'contents.tar.gz'
    with tarfile.open(plain,'w:gz') as archive: archive.add(tree,arcname='recovery')
    home=tree.parent/'gpg-home';home.mkdir(mode=0o700,exist_ok=True)
    command(['gpg','--homedir',str(home),'--batch','--yes','--pinentry-mode','loopback','--no-symkey-cache','--symmetric','--cipher-algo','AES256','--passphrase-file',str(passfile),'-o',str(path),str(plain)])

def request(url, tokenfile, *, data=None):
    parsed = urlsplit(url)
    if parsed.scheme != 'https' or not parsed.hostname or parsed.username is not None:
        raise BackupError('El almacén externo debe usar HTTPS')
    # Reuse the daily transport and its TLS fallback. The token stays in the
    # protected header file managed by offsite; only ciphertext uses stdin.
    script = '''set -euo pipefail
. /usr/local/lib/dojirapp-backup-common.sh
TOKEN_FILE=$1
OFFSITE_URL=$2
shift 2
offsite "$@"
'''
    with tempfile.TemporaryDirectory(prefix='.backup-transfer-', dir='/root') as directory:
        response = Path(directory) / 'response'
        args = ['bash', '-c', script, 'dojirapp-offsite', str(tokenfile), f'https://{parsed.netloc}',
                '--retry', '0', '--max-time', '120', '--max-filesize', str(CHUNK + 1),
                '--proto', '=https', '--output', str(response), '--write-out', '%{http_code}']
        if data is not None:
            args += ['-X', 'PUT', '-H', 'Content-Type: application/octet-stream', '--data-binary', '@-']
        for attempt in range(3):
            result = subprocess.run(args + [url], input=data or b'', capture_output=True, timeout=140)
            if result.returncode == 0 and result.stdout.isdigit():
                status = int(result.stdout)
                if 200 <= status < 300:
                    return response.read_bytes()
                if status == 409 and data is not None:
                    if request(url, tokenfile) == data:
                        return b''
                    raise BackupError('La copia externa existente difiere del original')
                if status < 500:
                    raise BackupError(f'El almacén rechazó la operación (HTTP {status})')
            if attempt < 2:
                time.sleep(2**attempt)
    raise BackupError('El almacén externo no respondió; la copia no se considera entregada')

def upload(path, remote, tokenfile):
    base = path.name.removesuffix('.tar.gz.gpg')
    parts=[]
    with path.open('rb') as stream:
        index=0
        while block:=stream.read(CHUNK):
            if index>=100: raise BackupError('La copia supera la capacidad prevista')
            name=f'{base}.part-{index:03}.gpg'
            request(remote+'/archives/'+name,tokenfile,data=block)
            parts.append({'name':name,'size':len(block),'sha256':hashlib.sha256(block).hexdigest()});index+=1
    manifest={'schema':1,'archive':path.name,'size':path.stat().st_size,'sha256':digest(path),'parts':parts,'createdAt':dt.datetime.now(dt.timezone.utc).isoformat()}
    request(remote+'/archives/'+base+'.manifest.json',tokenfile,data=json.dumps(manifest).encode())
    return manifest

def download_latest(remote, tokenfile, directory, *, manifest=None):
    if manifest is None:
        listing=json.loads(request(remote+'/archives',tokenfile))
        names=sorted(r['name'] for r in listing if MANIFEST.fullmatch(r.get('name','')))
        if not names: raise BackupError('No hay una copia completa externa disponible')
        manifest=names[-1]
    if not MANIFEST.fullmatch(manifest): raise BackupError('Manifiesto externo inválido')
    meta=json.loads(request(remote+'/archives/'+manifest,tokenfile))
    if meta.get('schema')!=1 or not isinstance(meta.get('parts'),list) or not 0<len(meta['parts'])<=100: raise BackupError('Manifiesto inválido')
    prefix=manifest.removesuffix('.manifest.json')
    dest=directory/'download.tar.gz.gpg'
    with dest.open('wb') as stream:
        for index,part in enumerate(meta['parts']):
            expected=f'{prefix}.part-{index:03}.gpg'
            if part.get('name')!=expected or not PART.fullmatch(expected): raise BackupError('Parte externa inválida')
            data=request(remote+'/archives/'+expected,tokenfile)
            if len(data)!=part.get('size') or len(data)>CHUNK or hashlib.sha256(data).hexdigest()!=part.get('sha256'): raise BackupError('La parte externa no coincide con su checksum')
            stream.write(data)
    if dest.stat().st_size!=meta.get('size') or digest(dest)!=meta.get('sha256'): raise BackupError('El archivo externo no coincide con su checksum')
    return dest,manifest

def extract(archive, directory, passfile):
    plain=directory/'decrypted.tar.gz'
    home=directory/'gpg-home';home.mkdir(mode=0o700,exist_ok=True)
    command(['gpg','--homedir',str(home),'--batch','--quiet','--pinentry-mode','loopback','--no-symkey-cache','--decrypt','--passphrase-file',str(passfile),'-o',str(plain),str(archive)])
    with tarfile.open(plain,'r:gz') as tar:
        members=tar.getmembers()
        if len(members)>100000 or sum(m.size for m in members)>2*1024**3: raise BackupError('La copia supera el tamaño previsto para recuperar')
        for item in members:
            if item.name.startswith('/') or '..' in Path(item.name).parts or item.issym() or item.islnk() or not (item.isfile() or item.isdir()): raise BackupError('Ruta no segura en el respaldo')
        tar.extractall(directory, members=members, filter='data')
    return directory/'recovery'

def verify(tree):
    checks=json.loads((tree/'checksums.json').read_text())
    if not isinstance(checks,dict) or not checks: raise BackupError('Falta el inventario de integridad')
    for name,expected in checks.items():
        path=tree/name
        if Path(name).is_absolute() or '..' in Path(name).parts or not path.is_file() or digest(path)!=expected: raise BackupError('Un archivo no coincide con el inventario de integridad')
    sqlite_count=0
    for file in (tree/'volumes').rglob('*'):
        if not file.is_file(): continue
        with file.open('rb') as f: header=f.read(16)
        if header==b'SQLite format 3\0':
            with sqlite3.connect(file.resolve().as_uri()+'?mode=ro',uri=True) as db:
                if db.execute('PRAGMA integrity_check').fetchone()[0]!='ok': raise BackupError('La auditoría SQLite restaurada no superó integridad')
            sqlite_count+=1
    for name in ['configuration/.env','configuration/docker-compose.yml','configuration/Caddyfile','configuration/secrets/mantenedor-sso','database.sql','redis.rdb','images.json']:
        if not (tree/name).is_file() or not (tree/name).stat().st_size: raise BackupError('La recuperación está incompleta')
    if sqlite_count<2: raise BackupError('Faltan las bases de auditoría u operaciones del mantenedor')
    return {'files':len(checks),'sqlite':sqlite_count}

def restore_test(tree):
    images=json.loads((tree/'images.json').read_text())
    env={line.split('=',1)[0]:line.split('=',1)[1].strip().strip('"').strip("'") for line in (tree/'configuration/.env').read_text().splitlines() if '=' in line and not line.startswith('#')}
    user=env.get('POSTGRES_USER','')
    if not re.fullmatch(r'[a-zA-Z_][a-zA-Z0-9_]{0,62}',user): raise BackupError('Rol de restauración no compatible; revisar antes de ejecutar')
    tag='dojirapp-full-restore-'+uuid.uuid4().hex[:10]
    try:
        command(['docker','run','-d','--name',tag,'--network','none','--memory','512m','-e','POSTGRES_HOST_AUTH_METHOD=trust','-e','POSTGRES_DB=recovery',images['postgres']])
        for _ in range(45):
            if subprocess.run(['docker','exec',tag,'pg_isready','-q','-h','127.0.0.1','-U','postgres','-d','recovery'],capture_output=True).returncode==0: break
            time.sleep(1)
        else: raise BackupError('No arrancó PostgreSQL aislado')
        if user!='postgres': command(['docker','exec',tag,'psql','-U','postgres','-d','recovery','-c',f'CREATE ROLE "{user}"'])
        with (tree/'database.sql').open('rb') as stream:
            p=subprocess.run(['docker','exec','-i',tag,'psql','-X','-v','ON_ERROR_STOP=1','-q','-U','postgres','-d','recovery'],stdin=stream,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,timeout=600)
            if p.returncode: raise BackupError('El SQL no se restauró íntegramente en PostgreSQL aislado')
        count=command(['docker','exec',tag,'psql','-U','postgres','-d','recovery','-tAc','SELECT count(*) FROM "User"'])
        if int(count)<=0: raise BackupError('La base recuperada no contiene usuarios')
        for table in ['Dojo','DojoMembership','Attendance','StudentContent','LedgerEntry','GuardianLink','StudentFamilyReport','FeeCheckout']:
            command(['docker','exec',tag,'psql','-v','ON_ERROR_STOP=1','-U','postgres','-d','recovery','-tAc',f'SELECT count(*) FROM "{table}"'])
    finally: subprocess.run(['docker','rm','-fv',tag],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    redis_name=tag+'-redis'; redis_dir=tree.parent/'redis-check';redis_dir.mkdir();shutil.copy2(tree/'redis.rdb',redis_dir/'dump.rdb')
    redis_dir.chmod(0o755);(redis_dir/'dump.rdb').chmod(0o644)
    try:
        command(['docker','run','-d','--name',redis_name,'--network','none','--memory','256m','--read-only','--user','redis','-v',str(redis_dir)+':/data:ro',images['redis'],'redis-server','--appendonly','no','--save',''])
        for _ in range(30):
            if subprocess.run(['docker','exec',redis_name,'redis-cli','ping'],capture_output=True).stdout.strip()==b'PONG': break
            time.sleep(1)
        else: raise BackupError('Redis no pudo cargar la copia aislada')
        command(['docker','exec',redis_name,'redis-cli','dbsize'])
    finally: subprocess.run(['docker','rm','-f',redis_name],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)

BACKUP_FAILURES = (BackupError, OSError, ValueError, TypeError, KeyError, sqlite3.Error, subprocess.SubprocessError, tarfile.TarError)


def run_backup(args):
    if shutil.disk_usage('/root').free < MIN_FREE or shutil.disk_usage(args.out).free < MIN_FREE:
        raise BackupError('Se requieren 3 GiB libres para el respaldo completo')
    with tempfile.TemporaryDirectory(prefix='.full-recovery-', dir='/root') as tmp:
        workspace = Path(tmp)
        tree = workspace / 'recovery'
        tree.mkdir()
        collect(args.root, tree)
        result = verify(tree)
        stamp = dt.datetime.now(dt.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
        archive = args.out / f'archive-dojirapp-{stamp}-{uuid.uuid4().hex[:8]}.tar.gz.gpg'
        with tempfile.TemporaryDirectory(prefix='.encrypted-', dir=args.out) as staging:
            encrypted = Path(staging) / archive.name
            encrypt(tree, encrypted, args.pass_file)
            os.replace(encrypted, archive)
        meta = upload(archive, args.remote, args.token_file)
    record_result('full-backup', 'SUCCESS')
    command(['logger', '-t', 'dojirapp-full-backup', 'OK: ' + archive.name])
    print(json.dumps({'status':'OK','scope':'configuration,sources,PostgreSQL,SQLite,Redis,site-files',
                      'archive':archive.name,'bytes':meta['size'],**result}), flush=True)
    return archive.name.removesuffix('.tar.gz.gpg') + '.manifest.json'


def run_restore(args, manifest):
    if shutil.disk_usage('/root').free < MIN_FREE:
        raise BackupError('Se requieren 3 GiB libres para el ensayo completo')
    with tempfile.TemporaryDirectory(prefix='.full-recovery-', dir='/root') as tmp:
        workspace = Path(tmp)
        archive, name = download_latest(args.remote, args.token_file, workspace, manifest=manifest)
        tree = extract(archive, workspace, args.pass_file)
        result = verify(tree)
        restore_test(tree)
    record_result('full-restore', 'SUCCESS')
    command(['logger', '-t', 'dojirapp-full-restore-test', 'OK: ' + name])
    print(json.dumps({'status':'OK','manifest':name,'isolated':True,**result}), flush=True)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['backup','restore-test','backup-and-restore'])
    parser.add_argument('--root',type=Path,default=Path('/opt/dozai'))
    parser.add_argument('--out',type=Path,default=Path('/root/backups/full'))
    parser.add_argument('--pass-file',type=Path,default=Path('/root/.db-backup-passphrase'))
    parser.add_argument('--token-file',type=Path,default=Path('/root/.backup-upload-token'))
    parser.add_argument('--remote',default='https://dojirapp-backups.dojirapp.workers.dev')
    args=parser.parse_args()
    if os.geteuid()!=0: raise BackupError('Ejecutar con el operador root autorizado')
    os.umask(0o077)
    with open('/run/lock/dojirapp-full-backup.lock','w') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        phase = 'full-restore' if args.action == 'restore-test' else 'full-backup'
        try:
            for file in [args.pass_file,args.token_file]:
                if not file.is_file() or not file.stat().st_size or file.stat().st_mode & 0o077: raise BackupError('La frase y el token deben existir con permisos privados')
            manifest = None
            if args.action != 'restore-test':
                args.out.mkdir(parents=True, exist_ok=True)
                manifest = run_backup(args)
            if args.action != 'backup':
                phase = 'full-restore'
                run_restore(args, manifest)
        except BACKUP_FAILURES:
            record_result(phase, 'FAILED')
            command(['logger', '-t', 'dojirapp-full-restore-test' if phase == 'full-restore' else 'dojirapp-full-backup', 'FAILED: ver estado persistente'])
            raise

if __name__=='__main__':
    try: main()
    except BACKUP_FAILURES as error:
        # Deliberately omit exception bodies/paths that could contain credentials or data.
        print(json.dumps({'status':'FAILED','reason':str(error) if isinstance(error,BackupError) else 'La operación no pudo completarse; no se considera un respaldo o ensayo válido'}))
        raise SystemExit(1)
