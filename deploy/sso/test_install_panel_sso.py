"""Exercise installation only in synthetic temporary sites, never the live repositories."""
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

INSTALLER = Path(__file__).with_name('install-panel-sso.py')
SOURCE = """if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
  checkCsrf()
}
app.use(
  '/uploads', handler)
"""

class InstallerTests(unittest.TestCase):
    def site(self, parent, source=SOURCE):
        root = Path(parent)
        (root / 'server').mkdir()
        (root / 'src/pages').mkdir(parents=True)
        (root / 'server/index.ts').write_text(source)
        (root / 'src/pages/AdminLoginPage.tsx').write_text('Original login page')
        return root

    def install(self, root, site='oikka'):
        return subprocess.run([sys.executable, str(INSTALLER), str(root), site], capture_output=True)

    def test_both_sites_and_repeat_installation_preserve_a_single_guard(self):
        for name in ['oikka', 'isshin']:
            with self.subTest(site=name), tempfile.TemporaryDirectory() as folder:
                root = self.site(folder)
                result = self.install(root, name)
                self.assertEqual(result.returncode, 0, result.stderr)
                sources = {str(p.relative_to(root)): p.read_text() for p in root.rglob('*') if p.is_file()}
                self.assertIn("req.path !== '/api/auth/sso'", sources['server/index.ts'])
                self.assertIn("registerPanelSso(app, '" + name + "'", sources['server/index.ts'])
                self.assertIn('central(', sources['server/panel-sso.ts'])
                self.assertIn('?next=' + name, sources['src/pages/AdminLoginPage.tsx'])
                self.assertEqual(self.install(root, name).returncode, 0)
                self.assertEqual(sources, {str(p.relative_to(root)): p.read_text() for p in root.rglob('*') if p.is_file()})

    def test_unknown_csrf_or_anchor_stops_before_modifying_any_file(self):
        for source in [SOURCE.replace('includes(req.method)', 'includes(otherMethod)'), SOURCE.replace("'/uploads'", "'/files'")]:
            with self.subTest(source=source), tempfile.TemporaryDirectory() as folder:
                root = self.site(folder, source)
                self.assertNotEqual(self.install(root).returncode, 0)
                self.assertEqual((root / 'server/index.ts').read_text(), source)
                self.assertEqual((root / 'src/pages/AdminLoginPage.tsx').read_text(), 'Original login page')
                self.assertFalse((root / 'server/panel-sso.ts').exists())

if __name__ == '__main__':
    unittest.main()
