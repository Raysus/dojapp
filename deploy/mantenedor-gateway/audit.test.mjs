import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AuditStore, describeMutation } from './audit.mjs'
const user = { id: 'admin-id', name: 'Admin QA', email: 'admin@qa.invalid', password: 'must-not-be-saved', token: 'must-not-be-saved' }

test('audit persists after reopening and excludes arbitrary payloads', t => {
  const dir = mkdtempSync(join(tmpdir(), 'maintainer-audit-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'audit.sqlite')
  let audit = new AuditStore(file)
  const id = audit.begin(user, { resource: 'Usuarios', action: 'Crear', password: 'must-not-be-saved' })
  audit.finish(id, 201, '0c774497-e30e-4be6-b883-62d6426f6260')
  audit.begin(user, { resource: 'Sedes', action: 'Crear' })
  audit.close()
  audit = new AuditStore(file)
  const entries = audit.list().items
  assert.equal(entries[0].outcome, 'UNKNOWN')
  assert.equal(entries[1].outcome, 'SUCCESS')
  assert.equal(entries[1].entityId, '0c774497-e30e-4be6-b883-62d6426f6260')
  assert.doesNotMatch(JSON.stringify(entries), /must-not-be-saved|password|token/)
  assert.equal(statSync(file).mode & 0o777, 0o600)
  audit.close()
})

test('filters, cursor pages, failures and invalid cursors are handled safely', () => {
  const audit = new AuditStore()
  for (let i = 0; i < 55; i++) audit.record(user, { resource: 'Usuarios', action: 'Actualizar' }, i % 2 ? 200 : 400)
  const first = audit.list()
  assert.equal(first.items.length, 50)
  const last = audit.list({ before: first.next })
  assert.equal(last.items.length, 5)
  assert.ok(last.items[0].id < first.items.at(-1).id)
  assert.equal(audit.list({ outcome: 'FAILED' }).items.length, 28)
  assert.equal(audit.list({ resource: "Usuarios' OR 1=1 --" }).items.length, 0)
  assert.throws(() => audit.list({ before: '-1;DROP TABLE events' }), /Página inválida/)
  audit.close()
})

test('route descriptions never record arbitrary URI values or query secrets', () => {
  assert.deepEqual(describeMutation('/api/admin/users/secret-password/assign', 'POST'), { resource: 'Usuarios', action: 'Asignar a sede', entityId: null })
  assert.equal(describeMutation('/api/admin/billing/dojos/0c774497-e30e-4be6-b883-62d6426f6260', 'PATCH').resource, 'Planes')
  assert.deepEqual(describeMutation('/api/admin/billing/plans/honbu/price', 'PATCH'), { resource: 'Planes', action: 'Editar precio', entityId: 'honbu' })
  assert.equal(describeMutation('/api/admin/billing/plans/secret-password/price', 'PATCH').entityId, null)
  assert.equal(describeMutation('/api/privacy/requests/0c774497-e30e-4be6-b883-62d6426f6260/resolve', 'PATCH').action, 'Resolver solicitud')
})
