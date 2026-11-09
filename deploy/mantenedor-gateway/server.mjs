import { maintainerUsers } from './demo-users.mjs'
import { AuditStore, describeMutation } from './audit.mjs'
import { OperationsStore, createMonitor } from './operations.mjs'
import http from 'node:http'
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { resolve, extname } from 'node:path'
import { fileURLToPath } from 'node:url'

const COOKIE = '__Host-mantenedor'
const IDLE = 15 * 60 * 1000
const MAX = 2 * 60 * 60 * 1000
const publicSiteProbe = { public: true, scope: 'Desde el VPS', alternateDns: 'workers.dev' }
const random = () => randomBytes(32).toString('base64url')
const same = (a, b) => typeof a === 'string' && Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b))

export function createGateway({ audit = new AuditStore(process.env.AUDIT_DB || ':memory:'), operations: providedOperations, telemetryFile = process.env.TELEMETRY_FILE, origin = 'https://mantenedor.dojirapp.cl', apiOrigin = 'http://dojirapp-api:3000', assets = '/srv/mantenedor', secret = process.env.SSO_INTERNAL_SECRET || (process.env.SSO_INTERNAL_SECRET_FILE ? readFileSync(process.env.SSO_INTERNAL_SECRET_FILE, 'utf8').trim() : undefined), healthToken = process.env.HEALTH_PROBE_TOKEN, request = fetch, clock = Date.now, sites = { oikka: 'http://oikka-web:3002', isshin: 'http://isshin:3001' } } = {}) {
  if (!secret || secret.length < 32) throw new Error('SSO_INTERNAL_SECRET must have at least 32 characters')
  const operations = providedOperations || new OperationsStore(process.env.OPERATIONS_DB || ':memory:', Date.now, secret)
  const sessions = new Map(), tickets = new Map(), limits = new Map(), panelAudits = new Map()
  const services = [
    { id: 'api', name: 'Dojirapp · API', scope: 'Interna', url: apiOrigin + '/health', json: 'health' },
    { id: 'database', name: 'Base de datos', scope: 'Interna', url: apiOrigin + '/health/db', headers: { 'X-Health-Token': healthToken || '' }, json: 'db' },
    { id: 'oikka', name: 'OIKKA · aplicación', scope: 'Interna', url: sites.oikka + '/api/health' },
    { id: 'isshin', name: 'Isshin · aplicación', scope: 'Interna', url: sites.isshin + '/api/health' },
    { ...publicSiteProbe, id: 'public-dojirapp', name: 'Dojirapp · sitio público', url: 'https://dojirapp.cl' },
    { ...publicSiteProbe, id: 'public-oikka', name: 'OIKKA · sitio público', url: 'https://oikkaisshinryuchile.com' },
    { ...publicSiteProbe, id: 'public-isshin', name: 'Isshin · sitio público', url: 'https://isshinryutemuco.cl' },
  ]
  const monitor = createMonitor({ store: operations, services, request, clock })
  const getSession = id => {
    const s = sessions.get(id)
    if (!s || s.expires <= clock() || s.last + IDLE <= clock()) {
      sessions.delete(id)
      return null
    }
    return s
  }
  const sweep = setInterval(() => {
    for (const id of sessions.keys()) getSession(id)
    for (const [id, t] of tickets) if (t.expires <= clock()) tickets.delete(id)
    for (const [ip, l] of limits) if (l.until <= clock()) limits.delete(ip)
    for (const [key, a] of panelAudits) if (a.expires <= clock()) { try { audit.finish(a.id, 0) } catch {} panelAudits.delete(key) }
  }, 30000)
  sweep.unref()
  const upstream = (url, init = {}) => request(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(12000) })
  const revoke = async s => {
    if (s?.refresh) await upstream(apiOrigin + '/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: s.refresh }) }).catch(() => {})
  }
  const validAdmin = async s => {
    const response = await upstream(apiOrigin + '/users/me', { headers: { Authorization: 'Bearer ' + s.token } })
    if (!response.ok) return response.status
    const user = await response.json()
    return user.role === 'ADMIN' ? 200 : 403
  }
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, origin), path = url.pathname
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const send = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)) }
    const redirect = to => { res.writeHead(303, { Location: to }); res.end() }
    const body = async () => {
      let data = ''
      for await (const chunk of req) { data += chunk; if (Buffer.byteLength(data) > 1024 * 1024) throw Object.assign(new Error('Solicitud demasiado grande'), { status: 413 }) }
      try { return JSON.parse(data || '{}') } catch { throw Object.assign(new Error('Solicitud inválida'), { status: 400 }) }
    }
    let auditId
    try {
      if (path === '/healthz') return send(200, { ok: true })
      if (path.startsWith('/internal/')) {
        if (!same(req.headers.authorization, 'Bearer ' + secret)) return send(403, { error: 'Acceso denegado' })
        if (req.method !== 'POST') return send(405, { error: 'Método no permitido' })
        const data = await body()
        if (path === '/internal/consume') {
          const t = tickets.get(data.ticket)
          if (!t || t.site !== data.site || t.expires <= clock()) return send(401, { error: 'Acceso vencido' })
          tickets.delete(data.ticket)
          const s = getSession(t.session)
          if (!s || await validAdmin(s) !== 200) return send(401, { error: 'Sesión finalizada' })
          s.panelSites ??= new Set(); s.panelSites.add(t.site)
          return send(200, { session: t.session, email: s.user.email })
        }
        if (path === '/internal/audit/begin') {
          const s = getSession(data.session)
          if (!s || !s.panelSites?.has(data.site) || await validAdmin(s) !== 200) return send(401, { error: 'Sesión finalizada' })
          if (!['oikka', 'isshin'].includes(data.site) || !['POST', 'PUT', 'PATCH', 'DELETE'].includes(data.method) || !['Publicaciones', 'Medios', 'Eventos', 'Cuenta'].includes(data.resource)) return send(400, { error: 'Evento inválido' })
          if (panelAudits.size >= 2000) return send(503, { error: 'Registro ocupado' })
          const entityId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.entityId || '') ? data.entityId : null
          const id = audit.begin(s.user, { entityId, resource: (data.site === 'oikka' ? 'OIKKA' : 'Isshin') + ' · ' + data.resource, action: { POST: 'Crear', PUT: 'Actualizar', PATCH: 'Actualizar', DELETE: 'Eliminar' }[data.method] })
          const key = random(); panelAudits.set(key, { id, site: data.site, session: data.session, expires: clock() + 10 * 60000 })
          return send(200, { key })
        }
        if (path === '/internal/audit/finish') {
          const event = panelAudits.get(data.key)
          if (!event || event.site !== data.site || event.session !== data.session) return send(404, { error: 'Evento no encontrado' })
          if (!Number.isInteger(data.status) || (data.status !== 0 && (data.status < 100 || data.status > 599))) return send(400, { error: 'Estado inválido' })
          audit.finish(event.id, data.status); panelAudits.delete(data.key)
          return send(200, { ok: true })
        }
        if (path === '/internal/logout') {
          const s = getSession(data.session)
          sessions.delete(data.session)
          await revoke(s)
          return send(200, { ok: true })
        }
        if (path === '/internal/check') {
          const s = getSession(data.session)
          if (!s) return send(401, { ok: false })
          const status = await validAdmin(s)
          if (status !== 200) {
            if ([401, 403, 404].includes(status)) { sessions.delete(data.session); return send(401, { ok: false }) }
            return send(503, { ok: false })
          }
          s.last = clock()
          return send(200, { ok: true })
        }
        return send(404, { error: 'No encontrado' })
      }
      const id = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1)
      let s = getSession(id)
      if (!['GET', 'HEAD'].includes(req.method) && !path.startsWith('/internal/') && req.headers.origin !== origin) return send(403, { error: 'Origen no permitido' })
      if ((path === '/session/login' || path === '/session/mfa') && req.method === 'POST') {
        const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress
        let l = limits.get(ip)
        if (!l || l.until <= clock()) { l = { count: 0, until: clock() + 60000 }; if (limits.size > 10000) return send(429, { error: 'Intenta más tarde' }); limits.set(ip, l) }
        if (++l.count > 5) { res.setHeader('Retry-After', '60'); return send(429, { error: 'Demasiados intentos. Espera un minuto.' }) }
        const data = await body()
        if (path === '/internal/oikka-affiliations') {
          const clean = {}
          const limits = { instructorName: 100, email: 200, phone: 30, schoolName: 140, city: 100, region: 100, martialArt: 80, style: 100, rank: 100, teachingExperience: 80, currentOrganization: 100, publicLink: 240, motivation: 1200 }
          for (const [key, max] of Object.entries(limits)) {
            const value = data[key] == null ? '' : data[key]
            if (typeof value !== 'string' || value.length > max) return send(400, { error: 'Revisa los datos de la solicitud' })
            clean[key] = value.trim().replace(/[\u0000-\u001f\u007f]/g, '')
          }
          if (clean.instructorName.length < 2 || clean.schoolName.length < 2 || clean.city.length < 2 || clean.region.length < 2 || clean.martialArt.length < 2 || clean.style.length < 2 || clean.rank.length < 1 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean.email) || data.consent !== true) return send(400, { error: 'Revisa los datos y el consentimiento' })
          clean.consentAt = new Date(clock()).toISOString()
          clean.privacyNoticeVersion = '2026-10'
          operations.createOikkaAffiliation(clean)
          return send(201, { ok: true })
        }
        const payload = path.endsWith('/mfa') ? { mfa_token: data.mfa_token, code: data.code } : { email: data.email, password: data.password }
        const auth = await upstream(apiOrigin + (path.endsWith('/mfa') ? '/auth/login/mfa' : '/auth/login'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
        if (!auth.ok) return send(auth.status === 429 ? 429 : 401, { error: 'No se pudo iniciar sesión. Revisa tus credenciales.' })
        const tokens = await auth.json()
        if (tokens.mfa_required && typeof tokens.mfa_token === 'string') return send(200, { mfa_required: true, mfa_token: tokens.mfa_token })
        if (typeof tokens.access_token !== 'string') return send(401, { error: 'Sesión inválida' })
        // The API verifies signature, active account and ADMIN role. Never trust a decoded JWT alone.
        const permission = await upstream(apiOrigin + '/admin/meta', { headers: { Authorization: 'Bearer ' + tokens.access_token } })
        if (!permission.ok) { await revoke({ refresh: tokens.refresh_token }); return send(403, { error: 'Se requiere una cuenta administradora de Dojirapp' }) }
        if (await validAdmin({ token: tokens.access_token }) !== 200) { await revoke({ refresh: tokens.refresh_token }); return send(403, { error: 'Se requiere una cuenta administradora' }) }
        const claims = JSON.parse(Buffer.from(tokens.access_token.split('.')[1], 'base64url'))
        if (claims.role !== 'ADMIN' || !claims.exp || claims.exp * 1000 <= clock()) return send(403, { error: 'Sesión inválida' })
        if (sessions.size >= 1000) return send(503, { error: 'Intenta más tarde' })
        if (s) { sessions.delete(id); void revoke(s) }
        s = { handle: randomUUID(), createdAt: clock(), token: tokens.access_token, refresh: tokens.refresh_token, user: { id: claims.sub, name: claims.name, email: claims.email, role: 'ADMIN' }, expires: Math.min(clock() + MAX, claims.exp * 1000), last: clock() }
        audit.record(s.user, { resource: 'Acceso', action: 'Iniciar sesión' })
        const newId = random(); sessions.set(newId, s)
        res.setHeader('Set-Cookie', `${COOKIE}=${newId}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${Math.floor((s.expires - clock()) / 1000)}`)
        return send(200, s.user)
      }
      if (path === '/session/logout' && req.method === 'POST') {
        if (s) { try { audit.record(s.user, { resource: 'Acceso', action: 'Cerrar sesión' }) } catch {} }
        sessions.delete(id)
        res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`)
        await revoke(s)
        return send(200, { ok: true })
      }
      if (path === '/session' && req.method === 'GET') {
        if (!s) return send(401, { error: 'No autenticado' })
        const status = await validAdmin(s)
        if (status !== 200) {
          if ([401, 403, 404].includes(status)) { sessions.delete(id); return send(401, { error: 'Sesión finalizada' }) }
          return send(503, { error: 'No se pudo verificar la sesión' })
        }
        return send(200, s.user)
      }
      const publicAssets = new Set(['/login.js', '/api.js', '/styles.css', '/mark.svg', '/robots.txt'])
      if (path === '/' && !s) return await serve('login.html')
      if (publicAssets.has(path)) return await serve(path.slice(1))
      if (!s) {
        if (path === '/app' || path.startsWith('/sso/')) return redirect('/')
        return send(401, { error: 'No autenticado' })
      }
      // Check revocation and current authorization before returning any protected resource.
      const allowed = await validAdmin(s)
      if (allowed !== 200) {
        if ([401, 403, 404].includes(allowed)) { sessions.delete(id); return send(401, { error: 'Sesión finalizada' }) }
        return send(503, { error: 'No se pudo verificar la sesión' })
      }
      s.last = clock()
      if (path === '/' && ['oikka', 'isshin'].includes(url.searchParams.get('next'))) return redirect('/sso/' + url.searchParams.get('next'))
      if (path.startsWith('/sso/') && req.method === 'GET') {
        const site = path.slice(5)
        const target = { oikka: 'https://oikkaisshinryuchile.com', isshin: 'https://isshinryutemuco.cl' }[site]
        if (!target) return send(404, { error: 'No encontrado' })
        if (tickets.size > 2000) return send(429, { error: 'Intenta más tarde' })
        audit.record(s.user, { resource: 'Acceso', action: site === 'oikka' ? 'Abrir OIKKA' : 'Abrir Isshin' })
        const ticket = random(); tickets.set(ticket, { site, session: id, expires: clock() + 30000 })
        // POST keeps the single-use ticket out of URLs, referrers and access logs.
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        return res.end(`<!doctype html><html lang="es"><meta charset="utf-8"><title>Abriendo panel…</title><form method="post" action="${target}/api/auth/sso"><input type="hidden" name="ticket" value="${ticket}"><button type="submit">Continuar al panel</button></form><script src="/sso-submit.js" defer></script></html>`)
      }
      const probes = {
        '/probe/dojirapp/health': [apiOrigin + '/health', {}],
        '/probe/dojirapp/health/db': [apiOrigin + '/health/db', { 'X-Health-Token': healthToken || '' }],
        '/probe/oikka/api/health': [sites.oikka + '/api/health', {}],
        '/probe/oikka/api/news': [sites.oikka + '/api/news', {}],
        '/probe/isshin/api/health': [sites.isshin + '/api/health', {}],
        '/probe/isshin/api/news': [sites.isshin + '/api/news', {}],
      }
      if (path === '/api/admin/history' && req.method === 'GET') return send(200, audit.list(Object.fromEntries(url.searchParams)))
      if (path === '/api/admin/oikka-affiliations' && req.method === 'GET') {
        try { audit.record(s.user, { resource: 'OIKKA · Afiliaciones', action: 'Consultar solicitudes' }) }
        catch { return send(503, { error: 'No se pudo registrar la consulta.' }) }
        return send(200, operations.oikkaAffiliations({ status: url.searchParams.get('status') || '' }))
      }
      if (path === '/api/admin/oikka-affiliations/summary' && req.method === 'GET') return send(200, operations.oikkaAffiliationCounts())
      const affiliationForward = path.match(/^\/api\/admin\/oikka-affiliations\/([0-9a-f-]{36})\/forward$/i)
      if (affiliationForward && req.method === 'POST') {
        const data = await body(), recipient = data.recipient
        if (!['CARLOS', 'CHASE'].includes(recipient)) return send(400, { error: 'Destinatario inválido' })
        const item = operations.oikkaAffiliation(affiliationForward[1])
        const id = audit.begin(s.user, { entityId: item.id, resource: 'OIKKA · Afiliaciones', action: recipient === 'CHASE' ? 'Derivar a Sensei Chase' : 'Derivar a Sensei Carlos' })
        let response
        try {
          response = await upstream(apiOrigin + '/admin/oikka-affiliations/notify', {
            method: 'POST',
            headers: { Authorization: 'Bearer ' + s.token, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              requestId: item.id, recipient,
              instructorName: item.instructorName, email: item.email, phone: item.phone,
              schoolName: item.schoolName, city: item.city, region: item.region,
              martialArt: item.martialArt, style: item.style, rank: item.rank,
              teachingExperience: item.teachingExperience, currentOrganization: item.currentOrganization,
              publicLink: item.publicLink, motivation: item.motivation,
            }),
          })
          await response.arrayBuffer()
          audit.finish(id, response.status, item.id)
          if (!response.ok) return send(response.status, { error: 'No se pudo derivar por correo. La solicitud sigue disponible.' })
          operations.updateOikkaAffiliation(item.id, { status: 'FORWARDED', assignedTo: recipient, forwardedAt: new Date(clock()).toISOString() })
          return send(200, { ok: true })
        } catch (error) {
          try { audit.finish(id, 0, item.id) } catch {}
          throw error
        }
      }
      const affiliationUpdate = path.match(/^\/api\/admin\/oikka-affiliations\/([0-9a-f-]{36})$/i)
      if (affiliationUpdate && req.method === 'PATCH') {
        const data = await body(), status = data.status
        if (!['NEW', 'IN_REVIEW', 'FORWARDED', 'CLOSED'].includes(status)) return send(400, { error: 'Estado inválido' })
        const item = operations.oikkaAffiliation(affiliationUpdate[1])
        const id = audit.begin(s.user, { entityId: item.id, resource: 'OIKKA · Afiliaciones', action: 'Actualizar estado' })
        try {
          const updated = operations.updateOikkaAffiliation(item.id, { status })
          audit.finish(id, 200, item.id)
          return send(200, { id: updated.id, status: updated.status })
        } catch (error) {
          try { audit.finish(id, 0, item.id) } catch {}
          throw error
        }
      }
      const opRoot = '/api/admin/operations'
      if (path.startsWith(opRoot + '/')) {
        const route = path.slice(opRoot.length), actor = s.user.email || s.user.id || 'Administrador'
        const mutate = async (resource, action, fn) => {
          try { auditId = audit.begin(s.user, { resource, action }) }
          catch { throw Object.assign(new Error('No se pudo registrar la operación. No se realizaron cambios.'), { status: 503 }) }
          const result = await fn()
          try { audit.finish(auditId, 200, result?.id) } catch { res.setHeader('X-Audit-State', 'pending') }
          auditId = null
          return send(200, result)
        }
        if (route === '/monitor' && req.method === 'GET') return send(200, operations.monitor(services))
        if (route === '/summary' && req.method === 'GET') return send(200, { tickets: operations.counts(), monitor: operations.monitor(services) })
        if (route === '/telemetry' && req.method === 'GET') {
          try {
            if (!telemetryFile) throw Error('Missing telemetry')
            const raw = await readFile(telemetryFile, 'utf8')
            if (raw.length > 64000) throw Error('Invalid telemetry')
            const data = JSON.parse(raw)
            if (data.schema !== 1 || !Number.isFinite(Date.parse(data.generatedAt))) throw Error('Invalid telemetry')
            return send(200, { ...data, stale: clock() - Date.parse(data.generatedAt) > 15 * 60000 })
          } catch { return send(200, { available: false, stale: true, generatedAt: null }) }
        }
        if (route === '/tickets' && req.method === 'GET') return send(200, operations.tickets(Object.fromEntries(url.searchParams)))
        if (route === '/tickets' && req.method === 'POST') { const data = await body(); return await mutate('Atención', 'Crear registro', () => operations.create(data, actor)) }
        const ticketMatch = route.match(/^\/tickets\/([0-9a-f-]{36})$/)
        if (ticketMatch && req.method === 'GET') return send(200, operations.ticket(ticketMatch[1]))
        if (ticketMatch && req.method === 'PATCH') { const data = await body(); return await mutate('Atención', 'Actualizar registro', () => operations.update(ticketMatch[1], data, actor)) }
        if (route === '/annotations' && req.method === 'GET') return send(200, operations.annotations())
        const annotationMatch = route.match(/^\/annotations\/(error|privacy):([a-z0-9-]{1,100})$/)
        if (annotationMatch && req.method === 'PATCH') { const data = await body(); return await mutate('Atención', 'Actualizar seguimiento', () => operations.annotate(annotationMatch[1] + ':' + annotationMatch[2], data, actor)) }
        if (route === '/sessions' && req.method === 'GET') {
          const items = [...sessions.entries()].filter(([key]) => getSession(key)).map(([key, session]) => ({ id: session.handle, current: key === id, user: session.user, createdAt: new Date(session.createdAt).toISOString(), lastAt: new Date(session.last).toISOString(), expiresAt: new Date(session.expires).toISOString() }))
          return send(200, { items, scope: 'Sesiones del mantenedor y su acceso SSO. No incluye sesiones independientes de la app.' })
        }
        const sessionMatch = route.match(/^\/sessions\/([0-9a-f-]{36})\/revoke$/)
        if (sessionMatch && req.method === 'POST') return await mutate('Seguridad', 'Revocar sesión', async () => {
          const entry = [...sessions.entries()].find(([, item]) => item.handle === sessionMatch[1])
          if (!entry) throw Object.assign(new Error('La sesión ya no está activa'), { status: 404 })
          sessions.delete(entry[0]); await revoke(entry[1]); return { ok: true, current: entry[0] === id }
        })
        if (route === '/exports' && req.method === 'POST') {
          const data = await body()
          if (!['users', 'dojos', 'monitor', 'tickets', 'finance', 'history'].includes(data.kind) || !Number.isSafeInteger(data.rows) || data.rows < 0 || data.rows > 10000) return send(400, { error: 'Exportación inválida' })
          return await mutate('Informes', 'Exportar ' + data.kind, () => ({ ok: true }))
        }
        return send(404, { error: 'No encontrado' })
      }
      let target, headers = {}
      if (probes[path] && req.method === 'GET') [target, headers] = probes[path]
      else if ((path === '/api/errors' && req.method === 'GET') || (/^\/api\/errors\/[0-9a-f-]{36}\/resolve$/.test(path) && req.method === 'POST')) {
        target = apiOrigin + path.slice(4) + url.search
        headers = { Authorization: 'Bearer ' + s.token }
      }
      else if (/^\/api\/(admin(?:\/|$)|privacy\/requests(?:\/|$))/.test(path) && ['GET', 'POST', 'PATCH', 'DELETE'].includes(req.method)) {
        target = apiOrigin + path.slice(4) + url.search
        headers = { Authorization: 'Bearer ' + s.token }
      }
      if (target) {
        let data
        if (!['GET', 'HEAD'].includes(req.method)) { data = JSON.stringify(await body()); headers['Content-Type'] = 'application/json' }
        if (!['GET', 'HEAD'].includes(req.method)) {
          try { auditId = audit.begin(s.user, describeMutation(path, req.method)) }
          catch { return send(503, { error: 'No se pudo registrar la operación. No se realizaron cambios.' }) }
        }
        const response = await upstream(target, { method: req.method, headers, body: data })
        let content = Buffer.from(await response.arrayBuffer())
        if (path === '/api/admin/users' && req.method === 'GET' && response.ok) {
          const users = JSON.parse(content.toString())
          if (Array.isArray(users)) content = Buffer.from(JSON.stringify(maintainerUsers(users)))
        }
        if (auditId) {
          let entityId
          try { entityId = JSON.parse(content.toString()).id } catch {}
          try { audit.finish(auditId, response.status, entityId) }
          catch { res.setHeader('X-Audit-State', 'pending') }
        }
        res.writeHead(response.status, { 'Content-Type': response.headers.get('content-type') || 'application/json' })
        return res.end(content)
      }
      if (path === '/' || path === '/app') return await serve('index.html')
      if (['/ops.js', '/workspace.js', '/sites.js', '/config.js', '/sso-submit.js'].includes(path)) return await serve(path.slice(1))
      return send(404, { error: 'No encontrado' })
    } catch (error) {
      if (auditId) { try { audit.finish(auditId, error.status || 0) } catch {} }
      if (!res.headersSent) send(error.status || 502, { error: error.status ? error.message : 'Servicio temporalmente no disponible' })
      else res.end()
    }
    async function serve(name) {
      if (!['GET', 'HEAD'].includes(req.method)) return send(405, { error: 'Método no permitido' })
      const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.txt': 'text/plain' }
      const content = await readFile(resolve(assets, name))
      res.writeHead(200, { 'Content-Type': mime[extname(name)] || 'application/octet-stream' })
      res.end(req.method === 'HEAD' ? undefined : content)
    }
  })
  server.startMonitoring = () => monitor.start()
  server.on('close', () => { clearInterval(sweep); monitor.stop(); operations.close(); audit.close() })
  return server
}

if (process.argv[1] === fileURLToPath(import.meta.url)) { const server = createGateway(); server.listen(3010, '0.0.0.0', () => server.startMonitoring()) }
