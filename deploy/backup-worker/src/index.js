// Backups are write-once: there is no delete and no overwrite, so a compromised server
// cannot destroy the off-site copies. Each one expires on its own after RETENTION_DAYS.
const NAME = /^dojirapp-\d{4}-\d{2}-\d{2}\.sql\.gz\.gpg$/
const RETENTION_DAYS = 90
const MAX_BYTES = 25 * 1024 * 1024

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

async function authorized(request, env) {
  if (!env.UPLOAD_TOKEN) return false
  const given = new TextEncoder().encode(request.headers.get('Authorization') ?? '')
  const expected = new TextEncoder().encode(`Bearer ${env.UPLOAD_TOKEN}`)
  return given.byteLength === expected.byteLength && crypto.subtle.timingSafeEqual(given, expected)
}

async function list(env) {
  const backups = []
  let cursor
  do {
    const page = await env.BACKUPS.list({ prefix: 'dojirapp-', cursor })
    for (const key of page.keys) backups.push({ name: key.name, ...key.metadata })
    cursor = page.list_complete ? undefined : page.cursor
  } while (cursor)
  return backups.sort((a, b) => a.name.localeCompare(b.name))
}

async function upload(request, env, name) {
  const length = Number(request.headers.get('Content-Length') ?? 0)
  if (!length || length > MAX_BYTES) return json({ error: 'size' }, 413)
  if ((await env.BACKUPS.list({ prefix: name, limit: 1 })).keys.length) return json({ error: 'exists' }, 409)
  const body = await request.arrayBuffer()
  if (body.byteLength > MAX_BYTES) return json({ error: 'size' }, 413)
  const metadata = { size: body.byteLength, uploadedAt: new Date().toISOString() }
  await env.BACKUPS.put(name, body, { expirationTtl: RETENTION_DAYS * 86400, metadata })
  return json({ name, ...metadata }, 201)
}

export default {
  async fetch(request, env) {
    if (!(await authorized(request, env))) return json({ error: 'unauthorized' }, 401)
    const { pathname } = new URL(request.url)
    if (pathname === '/backups' && request.method === 'GET') return json(await list(env))

    const name = pathname.startsWith('/backups/') ? pathname.slice('/backups/'.length) : ''
    if (!NAME.test(name)) return json({ error: 'not found' }, 404)
    if (request.method === 'PUT') return upload(request, env, name)
    if (request.method === 'GET') {
      const value = await env.BACKUPS.get(name, 'stream')
      if (!value) return json({ error: 'not found' }, 404)
      return new Response(value, { headers: { 'Content-Type': 'application/octet-stream' } })
    }
    return json({ error: 'method' }, 405)
  },
}
