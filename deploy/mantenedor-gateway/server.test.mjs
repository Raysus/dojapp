import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createGateway } from './server.mjs'
import { fileURLToPath } from 'node:url'
const origin = 'https://mantenedor.dojirapp.cl'
const secret = 'test-internal-secret-32-characters-long'
const assets = fileURLToPath(new URL('../mantenedor/', import.meta.url))

async function fixture(t, extra = {}) {
  let time = Date.now(), role = 'ADMIN', mfa = false
  const calls = []
  const token = 'header.' + Buffer.from(JSON.stringify({ exp: Math.floor(time / 1000) + 3600, role: 'ADMIN', email: 'admin@example.cl' })).toString('base64url') + '.signature'
  const server = createGateway({ audit: extra.audit, origin, assets, secret, apiOrigin: 'http://api', clock: () => time,
    request: async (url, init) => {
      calls.push({ url, init })
      if (url === 'http://api/auth/login') return Response.json(mfa ? { mfa_required: true, mfa_token: 'challenge' } : { access_token: token, refresh_token: 'refresh-secret' })
      if (url === 'http://api/auth/login/mfa') return Response.json({ access_token: token })
      if (url === 'http://api/users/me') return Response.json({ role })
      if (url === 'http://api/admin/meta') return Response.json({}, { status: role === 'ADMIN' ? 200 : 403 })
      if (url === 'http://api/auth/logout') return Response.json({ ok: true })
      if (url.includes('/health')) return Response.json({ db: 'connected' })
      if (url === 'http://api/admin/users') return Response.json(extra.users || [{ email: 'private@example.cl' }])
      if (extra.request) return extra.request(url, init)
      throw Error('Unexpected upstream ' + url)
    },
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve) }))
  const base = 'http://127.0.0.1:' + server.address().port
  const req = (path, options = {}) => fetch(base + path, { redirect: 'manual', ...options })
  const post = (path, data, headers = {}) => req(path, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data) })
  const login = async () => {
    const response = await post('/session/login', { email: 'admin@example.cl', password: 'test-password' })
    return { response, cookie: response.headers.get('set-cookie')?.split(';')[0] }
  }
  return { req, post, login, calls, advance: ms => { time += ms }, role: r => { role = r }, mfa: () => { mfa = true } }
}

test('anonymous visitors get only a login, no configuration, data or probes', async t => {
  const f = await fixture(t)
  const page = await f.req('/')
  assert.equal(page.status, 200)
  const html = await page.text()
  assert.match(html, /entry-form/)
  // Native form fallback must never put credentials into the query string.
  assert.match(html, /<form[^>]+method="post"[^>]+action="\/session\/login"/)
  assert.match(html, /id="entry-submit"[^>]+disabled/)
  assert.doesNotMatch(html, /private@example|OIKKA|Usuarios|Sedes/)
  for (const path of ['/config.js', '/ops.js', '/index.html', '/login.html', '/api/admin/users', '/probe/dojirapp/health/db', '/probe/oikka/admin', '/%2e%2e/secrets']) assert.equal((await f.req(path)).status, 401, path)
  assert.equal(f.calls.length, 0)
  assert.equal((await f.req('/app')).status, 303)
})

test('login uses secure HttpOnly cookie and server-held tokens; API needs session and CSRF', async t => {
  const f = await fixture(t), { response, cookie } = await f.login()
  assert.equal(response.status, 200)
  assert.match(response.headers.get('set-cookie'), /Secure; HttpOnly; SameSite=Lax/)
  assert.doesNotMatch(JSON.stringify(await response.json()), /access_token|refresh|signature/)
  assert.equal((await f.req('/api/admin/users', { headers: { Cookie: cookie } })).status, 200)
  assert.equal((await f.req('/?next=oikka', { headers: { Cookie: cookie } })).headers.get('location'), '/sso/oikka')
  assert.equal((await f.post('/api/admin/users', {}, { Cookie: cookie, Origin: 'https://attacker.example' })).status, 403)
  assert.equal((await f.req('/internal/check')).status, 403)
  assert.equal((await f.req('/config.js', { headers: { Cookie: '__Host-mantenedor=forged' } })).status, 401)
})

test('MFA challenge grants no session and non-admin login is rejected', async t => {
  const f = await fixture(t); f.mfa()
  const { response, cookie } = await f.login()
  assert.equal((await response.json()).mfa_required, true)
  assert.equal(cookie, undefined)
  f.role('STUDENT')
  assert.equal((await f.post('/session/mfa', { mfa_token: 'challenge', code: '123456' })).status, 403)
})

test('session expires after inactivity, account demotion invalidates access', async t => {
  const f = await fixture(t), { cookie } = await f.login()
  f.role('STUDENT')
  assert.equal((await f.req('/api/admin/users', { headers: { Cookie: cookie } })).status, 401)
  f.role('ADMIN')
  const next = await f.login()
  f.advance(15 * 60 * 1000 + 1)
  assert.equal((await f.req('/session', { headers: { Cookie: next.cookie } })).status, 401)
})

test('SSO tickets are target-bound, single-use, short-lived, revoked by logout', async t => {
  const f = await fixture(t), { cookie } = await f.login()
  const page = await f.req('/sso/oikka', { headers: { Cookie: cookie } })
  const ticket = (await page.text()).match(/name="ticket" value="([^"]+)"/)[1]
  const internal = { Authorization: 'Bearer ' + secret }
  assert.equal((await f.post('/internal/consume', { site: 'isshin', ticket }, internal)).status, 401)
  const grantResponse = await f.post('/internal/consume', { site: 'oikka', ticket }, internal)
  assert.equal(grantResponse.status, 200)
  const grant = await grantResponse.json()
  assert.equal((await f.post('/internal/consume', { site: 'oikka', ticket }, internal)).status, 401)
  assert.equal((await f.post('/internal/check', { session: grant.session }, internal)).status, 200)
  const second = await f.req('/sso/isshin', { headers: { Cookie: cookie } })
  const expired = (await second.text()).match(/name="ticket" value="([^"]+)"/)[1]
  f.advance(31000)
  assert.equal((await f.post('/internal/consume', { site: 'isshin', ticket: expired }, internal)).status, 401)
  assert.equal((await f.post('/session/logout', {}, { Cookie: cookie })).status, 200)
  assert.equal((await f.post('/internal/check', { session: grant.session }, internal)).status, 401)
})

test('login attempts are rate-limited', async t => {
  const f = await fixture(t)
  for (let i = 0; i < 5; i++) assert.equal((await f.post('/session/login', {})).status, 200)
  assert.equal((await f.post('/session/login', {})).status, 429)
})

test('history requires an administrator session and records writes without credentials', async t => {
  const f = await fixture(t)
  assert.equal((await f.req('/api/admin/history')).status, 401)
  const { cookie } = await f.login()
  await f.post('/api/admin/users', { name: 'Audit QA', password: 'do-not-store-this-secret' }, { Cookie: cookie })
  const response = await f.req('/api/admin/history?resource=Usuarios', { headers: { Cookie: cookie } })
  assert.equal(response.status, 200)
  const history = await response.json()
  assert.equal(history.items.length, 1)
  assert.equal(history.items[0].action, 'Crear')
  assert.equal(history.items[0].outcome, 'SUCCESS')
  assert.doesNotMatch(JSON.stringify(history), /do-not-store|refresh-secret|signature/)
  assert.equal((await f.req('/api/admin/history?before=invalid', { headers: { Cookie: cookie } })).status, 400)
})

test('an unavailable audit store blocks a write before the API receives it', async t => {
  const audit = { record() {}, begin() { throw Error('Disk unavailable') }, close() {} }
  const f = await fixture(t, { audit })
  const { cookie } = await f.login()
  const response = await f.post('/api/admin/users', { name: 'Blocked QA' }, { Cookie: cookie })
  assert.equal(response.status, 503)
  assert.equal(f.calls.some(call => call.url === 'http://api/admin/users' && call.init.method === 'POST'), false)
})


test('maintainer user API removes demo identities before delivery', async t => {
  const f = await fixture(t, { users: [{ email: 'real@example.cl', name: 'Real' }, { email: 'alumno@demo.dojirapp.cl' }, { email: 'demo.profesor@dojirapp.cl' }, { email: 'sensei@dojo.cl' }] })
  const { cookie } = await f.login()
  const response = await f.req('/api/admin/users', { headers: { Cookie: cookie } })
  assert.deepEqual(await response.json(), [{ email: 'real@example.cl', name: 'Real' }])
})

test('operations require authorization and CSRF; tickets persist changes with audit', async t => {
  const f = await fixture(t)
  for (const path of ['monitor', 'tickets', 'sessions', 'telemetry']) assert.equal((await f.req('/api/admin/operations/' + path)).status, 401)
  const { cookie } = await f.login(), headers = { Cookie: cookie }
  assert.equal((await f.post('/api/admin/operations/tickets', { title: 'Blocked' }, { ...headers, Origin: 'https://wrong.example' })).status, 403)
  const response = await f.post('/api/admin/operations/tickets', { title: 'Revisar entrega', kind: 'INCIDENT' }, headers)
  assert.equal(response.status, 200)
  const ticket = await response.json()
  const patch = data => f.req('/api/admin/operations/tickets/' + ticket.id, { method: 'PATCH', headers: { ...headers, Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
  assert.equal((await patch({ status: 'RESOLVED' })).status, 400)
  assert.equal((await patch({ status: 'RESOLVED', note: 'Comprobado' })).status, 200)
  const saved = await (await f.req('/api/admin/operations/tickets/' + ticket.id, { headers })).json()
  assert.equal(saved.events.length, 2)
  const history = await (await f.req('/api/admin/history?resource=Atención', { headers })).json()
  assert.deepEqual(history.items.map(i => i.outcome), ['SUCCESS', 'FAILED', 'SUCCESS'])
  assert.doesNotMatch(JSON.stringify(history), /Revisar entrega|Comprobado/)
})

test('session inventory never exposes cookies or tokens and revocation ends SSO access', async t => {
  const f = await fixture(t), { cookie } = await f.login()
  const response = await f.req('/api/admin/operations/sessions', { headers: { Cookie: cookie } }), data = await response.json()
  assert.equal(data.items.length, 1)
  assert.equal(data.items[0].current, true)
  assert.doesNotMatch(JSON.stringify(data), /signature|refresh-secret|__Host-mantenedor|token/)
  assert.equal((await f.post('/api/admin/operations/sessions/' + data.items[0].id + '/revoke', {}, { Cookie: cookie })).status, 200)
  assert.equal((await f.req('/api/admin/operations/sessions', { headers: { Cookie: cookie } })).status, 401)
})

test('error routes are narrowly proxied and resolution is audited', async t => {
  const f = await fixture(t, { request: async url => { if (url.startsWith('http://api/errors')) return Response.json({ ok: true }); throw Error('Unexpected URL') } })
  const { cookie } = await f.login()
  assert.equal((await f.req('/api/errors', { headers: { Cookie: cookie } })).status, 200)
  assert.equal((await f.post('/api/errors/client', {}, { Cookie: cookie })).status, 404)
  assert.equal((await f.post('/api/errors/11111111-1111-4111-8111-111111111111/resolve', {}, { Cookie: cookie })).status, 200)
  const history = await (await f.req('/api/admin/history?resource=Errores', { headers: { Cookie: cookie } })).json()
  assert.equal(history.items[0].action, 'Resolver error')
})

test('audit failure blocks local operational writes too', async t => {
  const f = await fixture(t, { audit: { record() {}, begin() { throw Error('Disk failed') }, close() {} } }), { cookie } = await f.login()
  assert.equal((await f.post('/api/admin/operations/tickets', { title: 'Must not be saved' }, { Cookie: cookie })).status, 503)
  const data = await (await f.req('/api/admin/operations/tickets', { headers: { Cookie: cookie } })).json()
  assert.equal(data.total, 0)
})

test('portal audit is tied to the consumed site and records failures without bodies', async t => {
  const f = await fixture(t), { cookie } = await f.login(), internal = { Authorization: 'Bearer ' + secret }
  const page = await f.req('/sso/oikka', { headers: { Cookie: cookie } }), ticket = (await page.text()).match(/name="ticket" value="([^"]+)"/)[1]
  const grant = await (await f.post('/internal/consume', { site: 'oikka', ticket }, internal)).json()
  assert.equal((await f.post('/internal/audit/begin', { session: grant.session, site: 'isshin', method: 'POST', resource: 'Publicaciones' }, internal)).status, 401)
  const started = await f.post('/internal/audit/begin', { session: grant.session, site: 'oikka', method: 'POST', resource: 'Publicaciones', body: 'not-stored' }, internal)
  assert.equal(started.status, 200)
  const event = await started.json()
  assert.equal((await f.post('/internal/audit/finish', { session: 'wrong-session',site:'oikka',key:event.key,status:201 }, internal)).status,404)
  assert.equal((await f.post('/internal/audit/finish', { session: grant.session,site:'oikka',key:event.key,status:400 }, internal)).status,200)
  const history = await (await f.req('/api/admin/history?resource=' + encodeURIComponent('OIKKA · Publicaciones'),{headers:{Cookie:cookie}})).json()
  assert.equal(history.items[0].outcome,'FAILED');assert.doesNotMatch(JSON.stringify(history),/not-stored|test-secret/)
})
