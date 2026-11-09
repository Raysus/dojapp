import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { OperationsStore, createMonitor } from './operations.mjs'

test('monitor requires three consecutive failures and distinguishes stale data', () => {
  let now = 1900000000000
  const store = new OperationsStore(':memory:', () => now), services = [{ id: 'api', name: 'API' }]
  assert.equal(store.monitor(services).services[0].state, 'UNKNOWN')
  store.check('api', true, 200, 20)
  assert.equal(store.monitor(services).services[0].state, 'UP')
  for (let i = 0; i < 2; i++) { now += 60000; store.check('api', false, 503, 100) }
  assert.equal(store.monitor(services).services[0].state, 'DEGRADED')
  now += 60000; store.check('api', false, 503, 100)
  assert.equal(store.monitor(services).services[0].state, 'DOWN')
  assert.equal(store.monitor(services).services[0].uptime, 25)
  now += 181000
  assert.equal(store.monitor(services).services[0].state, 'UNKNOWN')
  now += 31 * 86400000; store.prune()
  assert.equal(store.monitor(services).services[0].samples, 0)
  store.close()
})

test('public transport failures are inconclusive while repeated HTTP errors are evidence', () => {
  let now = 1900000000000
  const store = new OperationsStore(':memory:', () => now), services = [{ id: 'site', public: true }]
  const sample = (status, ms = 50) => { now += 60000; store.check('site', status === 200, status, ms) }
  const result = () => store.monitor(services).services[0]
  for (let i = 0; i < 3; i++) sample(0, 10000)
  assert.deepEqual([result().state, result().uptime, result().meanMs, result().noResponse], ['UNVERIFIED', null, null, 3])
  sample(200)
  assert.deepEqual([result().state, result().uptime, result().meanMs], ['UP', 100, 50])
  sample(503); sample(0); sample(503)
  assert.equal(result().state, 'DEGRADED')
  sample(503); sample(503)
  assert.equal(result().state, 'DOWN')
  assert.equal(result().uptime, 20)
  store.close()
})

test('tickets persist, require resolution evidence and preserve their chronology', () => {
  const dir = mkdtempSync(join(tmpdir(), 'maint-ops-')), file = join(dir, 'operations.sqlite')
  try {
    let store = new OperationsStore(file)
    const created = store.create({ title: 'Fallo de entrega', owner: 'Operación', kind: 'INCIDENT', dueAt: '2020-01-01' }, 'admin@example.cl')
    assert.equal(created.events.length, 1)
    assert.throws(() => store.update(created.id, { status: 'RESOLVED' }, 'admin@example.cl'), /evidencia/)
    assert.equal(store.ticket(created.id).status, 'OPEN')
    assert.equal(store.counts().overdue, 1)
    assert.deepEqual(store.tickets({ overdue: '1' }).items.map(row => row.id), [created.id])
    store.update(created.id, { status: 'RESOLVED', note: 'Entrega comprobada con el proveedor' }, 'admin@example.cl')
    store.close(); store = new OperationsStore(file)
    const item = store.ticket(created.id)
    assert.equal(item.status, 'RESOLVED'); assert.equal(item.events.length, 2)
    assert.equal(store.tickets({ q: 'Fallo', status: 'RESOLVED' }).total, 1)
    assert.equal(store.tickets({ overdue: '1' }).total, 0)
    assert.equal(store.tickets({ q: '%' }).total, 0)
    assert.throws(() => store.tickets({ page: 'bad' }), /Página/)
    assert.throws(() => store.create({ title: 'x', priority: 'CRITICAL' }, 'admin'), /permitido/)
    store.close()
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('annotations are limited to known resource types and user-supplied text is not executed', () => {
  const store = new OperationsStore()
  assert.throws(() => store.annotate('../../secrets', {}, 'admin'), /Recurso/)
  store.annotate('error:test-error', { owner: '<img src=x>', note: 'Revisión' }, 'admin')
  assert.equal(store.annotations()[0].owner, '<img src=x>')
  assert.throws(() => store.annotate('error:test', { note: 'a'.repeat(2001) }, 'admin'), /longitudes/)
  store.close()
})

test('monitor validates health payloads, records timeouts and never exposes responses', async () => {
  const store = new OperationsStore(), monitor = createMonitor({ store, services: [{ id: 'api', url: 'http://api/health', json: 'health' }, { id: 'db', url: 'http://api/health/db', json: 'db' }], request: async url => url.endsWith('/db') ? Promise.reject(Error('private-secret')) : Response.json({ status: 'broken', secret: 'private-secret' }) })
  await monitor.run()
  const result = store.monitor([{ id: 'api' }, { id: 'db' }])
  assert.equal(result.services[0].state, 'DEGRADED'); assert.equal(result.services[1].last.status, 0)
  assert.doesNotMatch(JSON.stringify(result), /private-secret|broken|http:/)
  monitor.stop(); store.close()
})

test('monitor retries public transport errors through alternate DNS but preserves real HTTP failures', async () => {
  const store = new OperationsStore()
  const services = [
    { id: 'available', url: 'https://available.invalid', public: true, alternateDns: 'workers.dev' },
    { id: 'http-error', url: 'https://http-error.invalid', public: true, alternateDns: 'workers.dev' },
    { id: 'unverified', url: 'https://unverified.invalid', public: true, alternateDns: 'workers.dev' },
    { id: 'internal', url: 'http://internal/health' },
  ]
  const attempts = []
  const monitor = createMonitor({ store, services,
    request: async url => { if (url.includes('http-error')) return new Response('', { status: 503 }); throw Error('transport failure') },
    alternateRequest: async (url, host, signal) => {
      attempts.push([url, host]); assert.equal(signal.aborted, false)
      if (url.includes('unverified')) throw Error('alternate transport failure')
      return { ok: true, status: 200 }
    },
  })
  await monitor.run()
  assert.deepEqual(attempts.sort(), [['https://available.invalid', 'workers.dev'], ['https://unverified.invalid', 'workers.dev']])
  assert.deepEqual(store.monitor(services).services.map(service => [service.state, service.last.status]), [['UP', 200], ['DEGRADED', 503], ['UNVERIFIED', 0], ['DEGRADED', 0]])
  monitor.stop(); store.close()
})
