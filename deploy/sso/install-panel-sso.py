"""Idempotently integrate panel-sso.ts with either existing Express application."""
from pathlib import Path
import sys
root, site = Path(sys.argv[1]), sys.argv[2]
if site not in ('oikka', 'isshin'):
    raise SystemExit('Expected site oikka or isshin; no files changed')
p = root / 'server/index.ts'
page = root / 'src/pages/AdminLoginPage.tsx'
# Validate the complete integration before writing any source file.
s = p.read_text()
page.read_text()
adapter = Path(__file__).with_name('panel-sso.ts').read_text()

if "import { registerPanelSso }" not in s:
    s = "import { registerPanelSso } from './panel-sso.js'\n" + s
    # This one callback is a cross-site form POST; registerPanelSso validates its exact origin and ticket.
    csrf = "if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {"
    if s.count(csrf) != 1:
        raise SystemExit('Expected one administrative CSRF guard; no files changed')
    s = s.replace(csrf, "if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.path !== '/api/auth/sso') {", 1)
    anchor = "app.use(\n  '/uploads',"
    if s.count(anchor) != 1:
        raise SystemExit('Expected one uploads middleware anchor; no files changed')
    s = s.replace(anchor, f"registerPanelSso(app, '{site}', () => readUsers(rootDir))\n\n" + anchor, 1)
    p.write_text(s)
(root / 'server/panel-sso.ts').write_text(adapter)

# Replace the old administrative login page; normal public/member accounts are unaffected.
page = root / 'src/pages/AdminLoginPage.tsx'
context = "import { useAdminAuth as usePanelAuth } from '../adminAuth/useAdminAuth'" if site == 'oikka' else "import { useAuth as usePanelAuth } from '../auth/useAuth'"
page.write_text("""import { useEffect } from 'react'
import { Navigate } from 'react-router-dom'
CONTEXT

export function AdminLoginPage() {
  const { user, loading } = usePanelAuth()
  const destination = 'https://mantenedor.dojirapp.cl/?next=SITE'
  useEffect(() => { if (!loading && !user) window.location.replace(destination) }, [destination, loading, user])
  if (user) return <Navigate to="/admin/noticias" replace />
  return <main><p>Abriendo el acceso de administración…</p><a href={destination}>Continuar al mantenedor</a></main>
}
""".replace('SITE', site).replace('CONTEXT', context))

menu = root / ('src/components/AdminAccountMenu.tsx' if site == 'oikka' else 'src/components/AccountMenu.tsx')
if menu.exists():
    s = menu.read_text().replace('setLoginOpen(true)', "window.location.assign('https://mantenedor.dojirapp.cl/?next=" + site + "')")
    menu.write_text(s)
