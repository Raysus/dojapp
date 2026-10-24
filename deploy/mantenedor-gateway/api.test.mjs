import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const source = await readFile(new URL('../mantenedor/api.js', import.meta.url), 'utf8')
const client = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))

test('GET requests use navigation cancellation; writes remain independent', async t => {
  const original = globalThis.fetch
  t.after(() => { globalThis.fetch = original; client.setViewSignal(undefined) })
  const controller = new AbortController()
  client.setViewSignal(controller.signal)
  const calls = []
  globalThis.fetch = async (url, init) => { calls.push({ url, init }); return Response.json({ ok: true }) }
  await client.api('/admin/users')
  await client.api('/admin/users', { method: 'POST', body: '{}' })
  assert.equal(calls[0].init.signal, controller.signal)
  assert.equal(calls[1].init.signal, undefined)
  assert.equal(calls[1].init.headers['Content-Type'], 'application/json')
})

test('late responses from abandoned sections cannot render stale data', async t => {
  const original = globalThis.fetch
  t.after(() => { globalThis.fetch = original; client.setViewSignal(undefined) })
  const controller = new AbortController()
  client.setViewSignal(controller.signal)
  globalThis.fetch = async () => ({ status: 200, ok: true, json: async () => { controller.abort(); return [{ name: 'old section' }] } })
  await assert.rejects(client.api('/admin/users'), { name: 'AbortError' })
})

test('session rejection returns to login and validation messages remain readable', async t => {
  const oldFetch = globalThis.fetch, oldWindow = globalThis.window
  const redirects = []
  globalThis.window = { location: { replace: path => redirects.push(path) } }
  t.after(() => { globalThis.fetch = oldFetch; globalThis.window = oldWindow })
  globalThis.fetch = async () => Response.json({ error: 'Sesión finalizada' }, { status: 401 })
  await assert.rejects(client.api('/admin/users'), /Sesión finalizada/)
  assert.deepEqual(redirects, ['/'])
  globalThis.fetch = async () => Response.json({ message: ['Nombre obligatorio', 'Correo inválido'] }, { status: 400 })
  await assert.rejects(client.api('/admin/users', { method: 'POST', body: '{}' }), /Nombre obligatorio Correo inválido/)
})
