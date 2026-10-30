import test from 'node:test'
import assert from 'node:assert/strict'
import { registerPanelSso } from './panel-sso.ts'

function fixture() {
  const routes = new Map(), middleware = []
  process.env.SSO_INTERNAL_SECRET = 'test-secret-at-least-32-characters-long'
  process.env.ADMIN_EMAIL = 'owner@example.cl'
  const app = { post: (path, fn) => routes.set(path, fn), use: fn => middleware.push(fn) }
  registerPanelSso(app, 'oikka', () => [{ id: 'owner', email: 'owner@example.cl' }])
  let regenerated = false, destroyed = false
  const req = {
    method: 'POST', path: '/api/auth/sso', body: { ticket: 'a'.repeat(43) },
    get: () => 'https://mantenedor.dojirapp.cl',
    session: { cookie: {}, regenerate: cb => { regenerated = true; cb() }, save: cb => cb(), destroy: cb => { destroyed = true; cb() } },
  }
  const res = { statusCode: 200, body: null, location: null, setHeader() {}, status(c) { this.statusCode = c; return this }, send(b) { this.body = b }, json(b) { this.body = b }, redirect(c, to) { this.statusCode = c; this.location = to } }
  return { req, res, handler: routes.get('/api/auth/sso'), guard: middleware[0], regenerated: () => regenerated, destroyed: () => destroyed }
}

test('panel SSO rejects wrong origins and invalid tickets before contacting central', async () => {
  const old = globalThis.fetch
  globalThis.fetch = () => { throw Error('Must not call central') }
  try {
    const f = fixture(); f.req.get = () => 'https://attacker.example'
    await f.handler(f.req, f.res)
    assert.equal(f.res.statusCode, 403)
    assert.equal(f.regenerated(), false)
  } finally { globalThis.fetch = old }
})

test('successful ticket creates a fresh local session linked to central', async () => {
  const old = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    assert.match(url, /internal\/consume$/)
    assert.equal(JSON.parse(init.body).site, 'oikka')
    assert.match(init.headers.Authorization, /^Bearer /)
    return Response.json({ session: 'central-session', email: 'admin@example.cl' })
  }
  try {
    const f = fixture(); await f.handler(f.req, f.res)
    assert.equal(f.regenerated(), true)
    assert.equal(f.req.session.userId, 'owner')
    assert.equal(f.req.session.maintainerSession, 'central-session')
    assert.equal(f.res.statusCode, 303)
    assert.equal(f.res.location, '/admin/noticias')
  } finally { globalThis.fetch = old }
})

test('revocation closes linked panel session and central failures fail closed', async () => {
  const old = globalThis.fetch
  try {
    for (const status of [401, 503]) {
      globalThis.fetch = async () => Response.json({ ok: false }, { status })
      const f = fixture(); f.req.session.maintainerSession = 'central'; f.req.path = '/api/admin/data'; f.req.method = 'GET'
      await f.guard(f.req, f.res, () => assert.fail('Must not allow request'))
      assert.equal(f.res.statusCode, status)
      assert.equal(f.destroyed(), status === 401)
    }
  } finally { globalThis.fetch = old }
})

test('old admin pages go to the single login, old password endpoint grants no access', async () => {
  const f = fixture(); f.req.method = 'GET'; f.req.path = '/admin/noticias'
  await f.guard(f.req, f.res, () => assert.fail('Must redirect'))
  assert.equal(f.res.location, 'https://mantenedor.dojirapp.cl/?next=oikka')
  f.req.path = '/api/auth/login'; f.req.method = 'POST'
  await f.guard(f.req, f.res, () => assert.fail('Must deny password login'))
  assert.equal(f.res.statusCode, 401)
})


test('logout from a linked panel revokes the central session', async () => {
  const old = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    assert.match(url, /internal\/(check|logout)$/)
    assert.equal(JSON.parse(init.body).session, 'central')
    return Response.json({ ok: true })
  }
  try {
    const f = fixture(); f.req.path = '/api/auth/logout'; f.req.session.maintainerSession = 'central'
    await f.guard(f.req, f.res, () => assert.fail('Must handle logout'))
    assert.equal(f.destroyed(), true)
    assert.deepEqual(f.res.body, { ok: true })
  } finally { globalThis.fetch = old }
})

test('a portal write fails closed if central auditing cannot begin',async()=>{
 const old=globalThis.fetch;try{const f=fixture();f.req.path='/api/news';f.req.session.maintainerSession='central';globalThis.fetch=async url=>Response.json({ok:false},{status:url.endsWith('/check')?200:503});await f.guard(f.req,f.res,()=>assert.fail('Write must be blocked'));assert.equal(f.res.statusCode,503)}finally{globalThis.fetch=old}
})

test('portal mutations begin an audit before handlers and finish with HTTP outcome',async()=>{
 const old=globalThis.fetch,calls=[],listeners={};try{const f=fixture();f.req.path='/api/news';f.req.session.maintainerSession='central';f.res.once=(name,fn)=>{listeners[name]=fn};globalThis.fetch=async(url,init)=>{calls.push({url,data:JSON.parse(init.body)});return Response.json(url.endsWith('/begin')?{key:'k'.repeat(43)}:{ok:true})};let allowed=false;await f.guard(f.req,f.res,()=>{allowed=true;assert.ok(calls.some(c=>c.url.endsWith('/audit/begin')))});assert.equal(allowed,true);f.res.statusCode=201;listeners.finish();await new Promise(r=>setImmediate(r));assert.equal(calls.at(-1).data.status,201);assert.equal(calls.at(-1).data.site,'oikka');assert.doesNotMatch(JSON.stringify(calls),/title|password|tokenHash/)}finally{globalThis.fetch=old}
})
