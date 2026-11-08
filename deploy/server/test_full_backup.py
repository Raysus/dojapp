import importlib.util
import datetime as dt
import json
from pathlib import Path
import shutil
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

from dojirapp_backup_status import HISTORY, read_events, record_result

spec=importlib.util.spec_from_file_location('full_backup',Path(__file__).with_name('dojirapp-full-backup.py'))
backup=importlib.util.module_from_spec(spec)
spec.loader.exec_module(backup)
status_spec=importlib.util.spec_from_file_location('maintainer_status',Path(__file__).with_name('mantenedor-status.py'))
status=importlib.util.module_from_spec(status_spec)
status_spec.loader.exec_module(status)

class FullBackupTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name)
    def tearDown(self): self.temp.cleanup()
    def fixture(self):
        tree=self.root/'source';tree.mkdir()
        for name,body in {'configuration/.env':'POSTGRES_USER=fixture', 'configuration/docker-compose.yml':'services: {}', 'configuration/Caddyfile':':80 {}', 'configuration/secrets/mantenedor-sso':'private-fixture', 'database.sql':'SELECT 1;', 'redis.rdb':'RDB-fixture', 'images.json':'{}'}.items():
            p=tree/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_text(body)
        for name in ['audit','operations']:
            file=tree/'volumes/gateway'/f'{name}.sqlite';file.parent.mkdir(parents=True,exist_ok=True)
            with sqlite3.connect(file) as db: db.execute('CREATE TABLE entries(value TEXT)');db.execute("INSERT INTO entries VALUES('fixture')")
        checks={str(p.relative_to(tree)):backup.digest(p) for p in tree.rglob('*') if p.is_file()}
        (tree/'checksums.json').write_text(json.dumps(checks))
        return tree
    def test_integrity_requires_complete_configuration_and_both_sqlite_databases(self):
        tree=self.fixture();self.assertEqual(backup.verify(tree)['sqlite'],2)
        (tree/'database.sql').write_text('changed')
        with self.assertRaises(backup.BackupError):backup.verify(tree)
    def test_online_sqlite_backup_includes_wal_transactions_and_skips_dependency_trees(self):
        src=self.root/'volume';src.mkdir()
        db=sqlite3.connect(src/'audit.sqlite');db.execute('PRAGMA journal_mode=WAL');db.execute('CREATE TABLE entries(value TEXT)');db.execute("INSERT INTO entries VALUES('committed')");db.commit()
        (src/'node_modules').mkdir();(src/'node_modules/unwanted').write_text('skip')
        backup.copy_stable(src,self.root/'copy')
        with sqlite3.connect(self.root/'copy/audit.sqlite') as restored:self.assertEqual(restored.execute('SELECT count(*) FROM entries').fetchone()[0],1)
        self.assertFalse((self.root/'copy/node_modules').exists());self.assertFalse((self.root/'copy/audit.sqlite-wal').exists());db.close()
    def test_does_not_follow_symlinks(self):
        src=self.root/'volume';src.mkdir();(src/'link').symlink_to('/etc/passwd')
        with self.assertRaises(backup.BackupError):backup.copy_stable(src,self.root/'copy')
    @unittest.skipUnless(shutil.which('gpg'),'GPG not installed')
    def test_encrypted_roundtrip_and_wrong_passphrase(self):
        tree=self.fixture();phrase=self.root/'phrase';phrase.write_text('documentation-fixture-only')
        encrypted=self.root/'contents.gpg';backup.encrypt(tree,encrypted,phrase)
        self.assertNotIn(b'POSTGRES_USER',encrypted.read_bytes())
        dest=self.root/'restore';dest.mkdir();restored=backup.extract(encrypted,dest,phrase)
        self.assertEqual(backup.verify(restored)['sqlite'],2)
        wrong=self.root/'wrong';wrong.write_text('different-fixture');second=self.root/'second';second.mkdir()
        with self.assertRaises(backup.BackupError):backup.extract(encrypted,second,wrong)
    def test_external_parts_roundtrip_and_tampering_are_detected(self):
        archive=self.root/'archive-dojirapp-20261026T120000Z-aabbccdd.tar.gz.gpg';archive.write_bytes(b'ciphertext-fixture'*6000)
        stored={};token=self.root/'token';token.write_text('fixture')
        def request(url,tokenfile,*,data=None):
            name=url.rsplit('/',1)[-1]
            if data is not None:stored[name]=data;return b''
            if name=='archives':return json.dumps([{'name':name} for name in stored if name.endswith('.manifest.json')]).encode()
            return stored[name]
        with patch.object(backup,'request',request),patch.object(backup,'CHUNK',50000):
            meta=backup.upload(archive,'https://fixture.invalid',token);self.assertEqual(len(meta['parts']),3)
            dest=self.root/'download';dest.mkdir();result,_=backup.download_latest('https://fixture.invalid',token,dest)
            self.assertEqual(result.read_bytes(),archive.read_bytes())
            stored['archive-dojirapp-20261027T120000Z-aabbccdd.manifest.json'] = b'{}'
            manifest=archive.name.removesuffix('.tar.gz.gpg')+'.manifest.json'
            restored,name=backup.download_latest('https://fixture.invalid',token,dest,manifest=manifest)
            self.assertEqual(name,manifest)
            self.assertEqual(restored.read_bytes(),archive.read_bytes())
            stored[meta['parts'][0]['name']]=b'tampered'
            with self.assertRaises(backup.BackupError):backup.download_latest('https://fixture.invalid',token,dest,manifest=manifest)
    def test_manifest_paths_are_confined_to_the_selected_archive(self):
        listing=[{'name':'archive-dojirapp-20261026T120000Z-aabbccdd.manifest.json'}]
        meta={'schema':1,'parts':[{'name':'../secrets'}]}
        def request(url,*args,**kwargs):return json.dumps(listing if url.endswith('/archives') else meta).encode()
        with patch.object(backup,'request',request):
            with self.assertRaises(backup.BackupError):backup.download_latest('https://fixture.invalid',self.root/'token',self.root)

    def test_restore_evidence_is_durable_private_and_bounded(self):
        directory=self.root/'status'
        for _ in range(HISTORY+3):
            record_result('sql-restore','SUCCESS',directory)
        record_result('sql-restore','FAILED',directory)
        record_result('full-restore','SUCCESS',directory)
        events=read_events('sql-restore',directory)
        self.assertEqual(len(events),HISTORY)
        self.assertEqual(events[-1]['status'],'FAILED')
        self.assertEqual(set(events[-1]),{'at','status'})
        self.assertEqual(read_events('full-restore',directory)[-1]['status'],'SUCCESS')
        self.assertEqual((directory/'sql-restore.json').stat().st_mode & 0o077,0)

    def test_maintainer_schedule_reads_daily_and_monthly_jobs_in_chile(self):
        now=dt.datetime(2026,11,8,19,tzinfo=dt.timezone.utc)
        jobs=status.backup_schedule([
            ('30 3 * * * /usr/local/sbin/dojirapp-db-backup.sh\n30 4 1 * * /usr/local/sbin/dojirapp-restore-test.sh', False),
            ('CRON_TZ=America/Santiago\n23 * * * * root /usr/local/sbin/dojirapp-db-backup.sh --retry\n15 5 2 * * root /usr/local/sbin/dojirapp-full-backup.py backup-and-restore', True),
        ],now)
        self.assertEqual(jobs['backup'],{'scheduled':True,'nextAt':'2026-11-09T06:30:00+00:00'})
        self.assertEqual(jobs['restore']['nextAt'],'2026-12-01T07:30:00+00:00')
        self.assertEqual(jobs['fullRecovery']['nextAt'],'2026-12-02T08:15:00+00:00')
        legacy=status.backup_schedule([('@daily /usr/local/sbin/dojirapp-db-backup.sh', False)],now)
        self.assertEqual(legacy['backup'],{'scheduled':True,'nextAt':None})

if __name__=='__main__':unittest.main()
