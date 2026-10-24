/** Real HTTP + PostgreSQL integration, only in the dedicated disposable Docker network. */
import assert from 'node:assert/strict'
const api = process.env.QA_API_ORIGIN
const gateway = 'http://127.0.0.1:3010'
if (process.env.QA_DISPOSABLE !== 'yes' || api !== 'http://qa-api:3000') throw Error('Requires isolated disposable QA containers')
const email = 'maintainer-admin@qa.invalid', password = 'Disposable-QA-only-NotARealAccount-3615'
let cookie, checks = 0
async function request(path, { method = 'GET', body, expected = 200, direct = false, origin = 'https://qa.invalid', authenticated = true } = {}) {
  const response = await fetch((direct ? api : gateway) + path, {
    method, headers: { Origin: origin, ...(authenticated && cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined, redirect: 'manual', signal: AbortSignal.timeout(20000),
  })
  const data = await response.json().catch(() => null)
  assert.equal(response.status, expected, `${method} ${path}: expected ${expected}; got ${response.status}; ${JSON.stringify(data)}`)
  checks++
  return { data, response }
}
async function login() {
  const { response } = await request('/session/login', { method: 'POST', body: { email, password } })
  cookie = response.headers.get('set-cookie').split(';')[0]
  assert.match(response.headers.get('set-cookie'), /HttpOnly/)
}
await login()
if (process.env.QA_PHASE === 'verify-persistence') {
  const { data } = await request('/api/admin/history?resource=Usuarios')
  assert.ok(data.items.some(row => row.action === 'Eliminar' && row.outcome === 'SUCCESS'), 'History must survive a gateway restart')
  const ticket = await request('/api/admin/operations/tickets?q=QA%20persistent')
  assert.equal(ticket.data.items[0].status, 'RESOLVED', 'Operational records survive gateway restart')
  console.log(JSON.stringify({ phase: 'persistence', checks, persistentEvents: data.items.length }))
  process.exit(0)
}
await request('/api/admin/history', { authenticated: false, expected: 401 })
await request('/api/admin/styles', { method: 'POST', body: { name: 'Rejected-CSRF' }, origin: 'https://attacker.invalid', expected: 403 })
const call = async (path, method, body, expected = 200) => (await request('/api' + path, { method, body, expected })).data
for (const path of ['/admin/meta', '/admin/users', '/admin/dojos', '/admin/styles', '/admin/organizations', '/admin/billing/plans', '/admin/billing/inquiries', '/privacy/requests']) await call(path)
const registry = await call('/admin/registry/users?page=12&pageSize=20')
assert.ok(registry.total >= 225 && registry.items.length > 0)
assert.ok(registry.items.every(u => !u.email.endsWith('@demo.dojirapp.cl') && !u.email.startsWith('demo.')))
assert.equal((await call('/admin/registry/users?q=demo.qa')).total, 0)
assert.equal((await call('/admin/registry/users?q=bulk224')).total, 1)
await call('/admin/registry/users?page=-1', 'GET', undefined, 400)
await call('/admin/registry/users?pageSize=10000', 'GET', undefined, 400)
const firstRecord = registry.items[0]
const record = await call('/admin/registry/users/' + firstRecord.id)
assert.equal(record.id, firstRecord.id)
assert.equal(typeof record.mfaEnabled, 'boolean')
assert.doesNotMatch(JSON.stringify(record), /password|mfaSecret|tokenHash/)
await call('/admin/registry/summary')
await call('/errors')
await call('/admin/payment-commissions?month=2026-10')
const ticket = await call('/admin/operations/tickets', 'POST', { title: 'QA persistent incident', kind: 'INCIDENT', priority: 'HIGH', owner: 'QA Operator', dueAt: '2026-10-01T10:00:00Z' })
await call('/admin/operations/tickets/' + ticket.id, 'PATCH', { status: 'RESOLVED' }, 400)
await call('/admin/operations/tickets/' + ticket.id, 'PATCH', { status: 'RESOLVED', note: 'Revisión aislada completada' })
await call('/admin/operations/annotations/error:' + firstRecord.id, 'PATCH', { owner: 'QA', note: 'Dato sintético' })
await call('/admin/operations/annotations')
await call('/admin/operations/monitor')
await call('/admin/operations/summary')
await call('/admin/operations/sessions')
await call('/admin/operations/telemetry')
await call('/admin/operations/exports', 'POST', { kind: 'users', rows: 20 })
const style = await call('/admin/styles', 'POST', { name: 'QA Karate', description: 'Disposable test data' }, 201)
await call('/admin/styles/' + style.id, 'PATCH', { name: 'QA Karate Updated' })
await call('/admin/styles', 'POST', { name: 'QA Karate Updated' }, 400)
const grade = await call('/admin/grades', 'POST', { styleId: style.id, name: 'QA Initial', order: 1 }, 201)
await call('/admin/grades/' + grade.id, 'PATCH', { name: 'QA White', order: 1 })
const grades = await call('/admin/styles/' + style.id + '/grades')
assert.ok(grades.some(item => item.id === grade.id && item.name === 'QA White'))
const org = await call('/admin/organizations', 'POST', { name: 'QA Organization', slug: 'qa-organization' }, 201)
await call('/admin/organizations/' + org.id, 'PATCH', { name: 'QA Organization Updated' })
const dojo = await call('/admin/dojos', 'POST', { name: 'QA Dojo', styleId: style.id }, 201)
await call('/admin/dojos/' + dojo.id, 'PATCH', { name: 'QA Dojo Updated', organizationId: org.id })
const schools = await call('/admin/dojos')
assert.ok(schools.some(item => item.id === dojo.id && item.organization?.id === org.id))
const user = await call('/admin/users', 'POST', { name: 'QA Student', email: 'student@qa.invalid', password: 'Disposable-QA-only-Student-4916', role: 'STUDENT' }, 201)
await call('/admin/users/' + user.id, 'PATCH', { name: 'QA Student Updated', role: 'STUDENT' })
await call('/admin/users/' + user.id + '/assign', 'POST', { dojoId: dojo.id, dojoRole: 'STUDENT', gradeId: grade.id }, 201)
const people = await call('/admin/users')
assert.ok(people.find(item => item.id === user.id).dojoMemberships.some(item => item.dojoId === dojo.id))
const plans = await call('/admin/billing/plans')
await call('/admin/billing/dojos/' + dojo.id, 'PATCH', { planId: plans.find(plan => plan.slug === 'escuela').id })
const subscriptions = await call('/admin/billing/dojos')
assert.equal(subscriptions.find(item => item.id === dojo.id).subscription.plan.slug, 'escuela')
const privacy = (await request('/privacy/requests', { direct: true, method: 'POST', body: { name: 'QA Privacy', email: 'privacy@qa.invalid', kind: 'acceso' }, expected: 201 })).data
await call('/privacy/requests/' + privacy.id + '/resolve', 'PATCH', {})
const requests = await call('/privacy/requests')
assert.equal(requests.find(item => item.id === privacy.id).status, 'RESOLVED')
await call('/admin/users/' + user.id + '/dojos/' + dojo.id, 'DELETE')
await call('/admin/users/' + user.id, 'DELETE')
const detached = await call('/admin/styles', 'POST', { name: 'QA Temporary Style' }, 201)
const temporaryGrade = await call('/admin/grades', 'POST', { styleId: detached.id, name: 'QA Temporary Grade', order: 1 }, 201)
await call('/admin/grades/' + temporaryGrade.id, 'DELETE')
await call('/admin/styles/' + detached.id, 'DELETE')
await call('/admin/users', 'POST', { name: 'Invalid' }, 400)
const me = (await request('/users/me', { direct: true, authenticated: false, expected: 401 }))
assert.ok(me)
const { data: history } = await request('/api/admin/history')
assert.ok(history.items.length >= 20)
assert.ok(history.items.some(row => row.outcome === 'FAILED'))
assert.ok(history.items.some(row => row.resource === 'Privacidad' && row.outcome === 'SUCCESS'))
assert.doesNotMatch(JSON.stringify(history), /Disposable-QA|access_token|refresh_token|password/)
assert.ok(history.items.every(row => row.actorEmail === email))
await request('/api/admin/history?before=invalid', { expected: 400 })
console.log(JSON.stringify({ phase: 'writes', checks, historyEvents: history.items.length, database: 'disposable-only', externalNetwork: 'disabled' }))
