import { DatabaseSync } from 'node:sqlite'
import { chmodSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
export function describeMutation(path, method) {
  const parts = path.split('/').filter(Boolean)
  const root = parts[1] === 'errors' ? 'errors' : parts[1] === 'privacy' ? 'privacy' : parts[2] === 'billing' ? 'billing' : parts[2]
  const resources = { errors: 'Errores', 'payment-commissions': 'Finanzas', users: 'Usuarios', styles: 'Estilos', grades: 'Grados', organizations: 'Organizaciones', dojos: 'Sedes', contents: 'Contenido', billing: 'Planes', privacy: 'Privacidad' }
  let action = { POST: 'Crear', PATCH: 'Actualizar', DELETE: 'Eliminar' }[method] || 'Operación'
  if (root === 'users' && parts[4] === 'assign') action = 'Asignar a sede'
  if (root === 'users' && parts[4] === 'dojos') action = 'Quitar de sede'
  if (root === 'billing') {
    if (parts[3] === 'plans' && parts[5] === 'price') {
      const plan = ['escuela', 'honbu'].includes(parts[4]) ? parts[4] : null
      return { resource: 'Planes', action: 'Editar precio', entityId: plan }
    }
    if (parts[3] === 'payment-fee') return { resource: 'Finanzas', action: 'Editar comisión', entityId: null }
    action = 'Cambiar plan'
  }
  if (root === 'privacy') action = 'Resolver solicitud'
  if (root === 'errors') action = 'Resolver error'
  if (root === 'payment-commissions') action = 'Consultar proveedor'
  if (root === 'dojos' && parts[4] === 'contents') return { resource: 'Contenido', action: 'Crear', entityId: null }
  return { resource: resources[root] || 'Administración', action, entityId: parts.find(value => UUID.test(value)) || null }
}

export class AuditStore {
  constructor(file = ':memory:', clock = Date.now) {
    this.clock = clock
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    this.db = new DatabaseSync(file)
    if (file !== ':memory:') chmodSync(file, 0o600)
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY AUTOINCREMENT, createdAt TEXT NOT NULL,
        actorId TEXT, actorName TEXT, actorEmail TEXT,
        action TEXT NOT NULL, resource TEXT NOT NULL, entityId TEXT,
        outcome TEXT NOT NULL, status INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS events_resource_id ON events(resource, id DESC);
      UPDATE events SET outcome='UNKNOWN' WHERE outcome='PENDING';`)
  }
  begin(user, event) {
    const result = this.db.prepare(`INSERT INTO events(createdAt,actorId,actorName,actorEmail,action,resource,entityId,outcome) VALUES(?,?,?,?,?,?,?,'PENDING')`).run(
      new Date(this.clock()).toISOString(), user?.id || null, user?.name?.slice(0, 120) || null, user?.email?.slice(0, 254) || null,
      event.action, event.resource, event.entityId || null,
    )
    return Number(result.lastInsertRowid)
  }
  finish(id, status, entityId) {
    this.db.prepare('UPDATE events SET status=?,outcome=?,entityId=COALESCE(?,entityId) WHERE id=?').run(
      status, status === 0 ? 'UNKNOWN' : status >= 200 && status < 300 ? 'SUCCESS' : 'FAILED', UUID.test(entityId || '') ? entityId : null, id,
    )
  }
  record(user, event, status = 200) { const id = this.begin(user, event); this.finish(id, status); return id }
  list({ before, resource, outcome } = {}) {
    const clauses = [], args = []
    if (before !== undefined) {
      if (!/^\d+$/.test(String(before)) || !Number.isSafeInteger(Number(before)) || Number(before) < 1) throw Object.assign(new Error('Página inválida'), { status: 400 })
      clauses.push('id < ?'); args.push(Number(before))
    }
    if (resource) { clauses.push('resource = ?'); args.push(String(resource).slice(0, 40)) }
    if (outcome) { clauses.push('outcome = ?'); args.push(String(outcome).slice(0, 20)) }
    const rows = this.db.prepare(`SELECT * FROM events ${clauses.length ? 'WHERE ' + clauses.join(' AND ') : ''} ORDER BY id DESC LIMIT 51`).all(...args)
    const items = rows.slice(0, 50)
    return { items, next: rows.length > 50 ? items.at(-1).id : null }
  }
  close() { this.db.close() }
}
