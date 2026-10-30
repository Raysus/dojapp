import type express from 'express'
import { readFileSync } from 'node:fs'

declare module 'express-session' {
  interface SessionData { maintainerSession?: string }
}

/** Install after the session middleware. Only the central server can redeem single-use tickets. */
export function registerPanelSso(app: express.Express, site: 'oikka' | 'isshin', users: () => Array<{ id: string; email: string }>) {
  const origin = 'https://mantenedor.dojirapp.cl'
  const secretFile = process.env.SSO_INTERNAL_SECRET_FILE
  const secret = secretFile ? readFileSync(secretFile, 'utf8').trim() : process.env.SSO_INTERNAL_SECRET
  if (!secret || secret.length < 32) throw new Error('SSO internal secret is required')
  const central = async (route: string, data: unknown) => fetch('http://mantenedor-gateway:3010/internal/' + route, {
    method: 'POST', headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' },
    body: JSON.stringify(data), signal: AbortSignal.timeout(10000), redirect: 'error',
  })
  app.post('/api/auth/sso', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    if (req.get('origin') !== origin || typeof req.body.ticket !== 'string' || req.body.ticket.length !== 43) {
      res.status(403).send('Solicitud de acceso inválida'); return
    }
    try {
      const response = await central('consume', { ticket: req.body.ticket, site })
      if (!response.ok) { res.status(401).send('Acceso vencido. Vuelve al mantenedor.'); return }
      const grant = await response.json() as { session: string; email: string }
      // A Dojirapp ADMIN controls these sites. Use a matching local account or the configured owner.
      const accounts = users()
      const user = accounts.find(u => u.email.toLowerCase() === grant.email?.toLowerCase())
        ?? accounts.find(u => u.email.toLowerCase() === process.env.ADMIN_EMAIL?.toLowerCase())
      if (!user) { res.status(403).send('No hay una cuenta administradora configurada'); return }
      req.session.regenerate(error => {
        if (error) { res.status(503).send('No se pudo iniciar sesión'); return }
        req.session.userId = user.id
        req.session.email = user.email
        req.session.maintainerSession = grant.session
        req.session.cookie.maxAge = 2 * 60 * 60 * 1000
        req.session.save(error => {
          if (error) { res.status(503).send('No se pudo guardar la sesión'); return }
          res.redirect(303, '/admin/noticias')
        })
      })
    } catch { res.status(503).send('No se pudo verificar el acceso') }
  })
  app.use(async (req, res, next) => {
    try {
      if (req.session.userId && !req.session.maintainerSession) {
        delete req.session.userId
        delete req.session.email
      }
      const adminPage = req.method === 'GET' && /^\/admin(?:\/|$)/.test(req.path)
      if (req.session.maintainerSession) {
        const response = await central('check', { session: req.session.maintainerSession })
        if (!response.ok) {
          if (response.status !== 401) { res.status(503).json({ error: 'No se pudo verificar la sesión' }); return }
          req.session.destroy(() => {})
          if (adminPage) { res.redirect(303, origin + '/?next=' + site); return }
          res.status(401).json({ error: 'Sesión finalizada. Ingresa al mantenedor.' }); return
        }
      }
      if (req.path === '/api/auth/logout' && req.method === 'POST' && req.session.maintainerSession) {
        const response = await central('logout', { session: req.session.maintainerSession })
        if (!response.ok) { res.status(503).json({ error: 'No se pudo cerrar la sesión central' }); return }
        req.session.destroy(() => { res.json({ ok: true }) })
        return
      }
      if (adminPage && !req.session.userId) { res.redirect(303, origin + '/?next=' + site); return }
      // All administrative password logins use the central login page.
      if (req.path === '/api/auth/login') { res.status(401).json({ error: 'Ingresa desde ' + origin }); return }
      const resource = /^\/api\/news(?:\/|$)/.test(req.path) ? 'Publicaciones'
        : /^\/api\/(media|albums|gallery|videos)(?:\/|$)/.test(req.path) ? 'Medios'
        : /^\/api\/events(?:\/|$)/.test(req.path) ? 'Eventos'
        : req.path === '/api/auth/me' ? 'Cuenta' : null
      if (req.session.maintainerSession && resource && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
        const sessionId = req.session.maintainerSession
        const entityId = req.path.split('/').find(part => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(part))
        const started = await central('audit/begin', { site, session: sessionId, method: req.method, resource, entityId })
        if (!started.ok) { res.status(503).json({ error: 'No se pudo registrar la operación. No se realizaron cambios.' }); return }
        const { key } = await started.json() as { key: string }
        if (typeof key !== 'string' || key.length !== 43) { res.status(503).json({ error: 'Registro inválido. No se realizaron cambios.' }); return }
        let finished = false
        const finish = (status: number) => {
          if (finished) return; finished = true
          void central('audit/finish', { site, session: sessionId, key, status }).catch(() => {})
        }
        res.once('finish', () => finish(res.statusCode))
        res.once('close', () => { if (!res.writableFinished) finish(0) })
      }
      next()
    } catch { res.status(503).json({ error: 'No se pudo verificar la sesión' }) }
  })
}
