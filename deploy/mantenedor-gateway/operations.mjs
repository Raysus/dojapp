import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, chmodSync } from 'node:fs'
import { dirname } from 'node:path'
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto'
import { lookup } from 'node:dns'
import { request as httpsRequest } from 'node:https'

const invalid = message => Object.assign(new Error(message), { status: 400 })
const text = (value, max, required = false) => {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) throw invalid('Revisa los campos y sus longitudes')
  return value.trim()
}
const enumValue = (value, values) => { if (!values.includes(value)) throw invalid('Valor no permitido'); return value }
const statuses = ['OPEN', 'IN_PROGRESS', 'RESOLVED']
export class OperationsStore {
  constructor(file = ':memory:', clock = Date.now, secret = '') {
    this.clock = clock
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    this.db = new DatabaseSync(file)
    if (file !== ':memory:') chmodSync(file, 0o600)
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS checks(id INTEGER PRIMARY KEY, service TEXT NOT NULL, at INTEGER NOT NULL, ok INTEGER NOT NULL, status INTEGER NOT NULL, ms INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS checks_service_at ON checks(service,at DESC);
      CREATE TABLE IF NOT EXISTS tickets(id TEXT PRIMARY KEY, title TEXT NOT NULL, kind TEXT NOT NULL, priority TEXT NOT NULL, status TEXT NOT NULL, owner TEXT NOT NULL, dueAt TEXT, reference TEXT NOT NULL, description TEXT NOT NULL, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL, createdBy TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS ticket_events(id INTEGER PRIMARY KEY, ticketId TEXT NOT NULL, at TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, note TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS ticket_events_ticket ON ticket_events(ticketId,id);
      CREATE TABLE IF NOT EXISTS annotations(resource TEXT PRIMARY KEY, owner TEXT NOT NULL, note TEXT NOT NULL, updatedAt TEXT NOT NULL, updatedBy TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS oikka_affiliations(id TEXT PRIMARY KEY, status TEXT NOT NULL, assignedTo TEXT, forwardedAt TEXT, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL, nonce TEXT NOT NULL, tag TEXT NOT NULL, payload TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS oikka_affiliations_created ON oikka_affiliations(createdAt DESC);`)
    this.affiliationKey = createHash('sha256').update('dojirapp-oikka-affiliations-v1\0').update(secret).digest()
  }
  check(service, ok, status, ms) {
    this.db.prepare('INSERT INTO checks(service,at,ok,status,ms) VALUES(?,?,?,?,?)').run(service, this.clock(), Number(ok), status, ms)
  }
  monitor(services) {
    const since = this.clock() - 86400000
    return { generatedAt: new Date(this.clock()).toISOString(), intervalSeconds: 60, retentionDays: 30, services: services.map(s => {
      const latest = this.db.prepare('SELECT at,ok,status,ms FROM checks WHERE service=? ORDER BY at DESC,id DESC LIMIT 3').all(s.id)
      const aggregate = this.db.prepare(`SELECT count(*) samples, sum(ok) passed, avg(ms) meanMs,
        count(CASE WHEN status=0 THEN 1 END) noResponse, avg(CASE WHEN status>0 THEN ms END) meanResponseMs
        FROM checks WHERE service=? AND at>=?`).get(s.id, since)
      const recent = this.db.prepare('SELECT at,ok,status,ms FROM checks WHERE service=? AND at>=? ORDER BY at DESC,id DESC LIMIT 120').all(s.id, since).reverse()
      const last = latest[0]
      const hasEvidence = check => !s.public || check.status > 0
      let state = 'UNKNOWN'
      if (last && last.at >= this.clock() - 180000) {
        if (last.ok) state = 'UP'
        else if (!hasEvidence(last)) state = 'UNVERIFIED'
        else state = latest.length === 3 && latest.every(check => !check.ok && hasEvidence(check)) ? 'DOWN' : 'DEGRADED'
      }
      const observed = aggregate.samples - (s.public ? aggregate.noResponse : 0)
      const meanMs = s.public ? aggregate.meanResponseMs : aggregate.meanMs
      return { id: s.id, name: s.name, scope: s.scope, state, last: last || null, samples: aggregate.samples,
        ...(s.public ? { public: true, noResponse: aggregate.noResponse } : {}),
        uptime: observed ? Math.round(10000 * aggregate.passed / observed) / 100 : null,
        meanMs: meanMs == null ? null : Math.round(meanMs), recent }
    }) }
  }
  prune() {
    this.db.prepare('DELETE FROM checks WHERE at<?').run(this.clock() - 30 * 86400000)
    this.db.prepare('DELETE FROM oikka_affiliations WHERE createdAt<?').run(new Date(this.clock() - 180 * 86400000).toISOString())
  }
  encryptAffiliation(data) {
    const nonce = randomBytes(12), cipher = createCipheriv('aes-256-gcm', this.affiliationKey, nonce)
    const payload = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()])
    return { nonce: nonce.toString('base64url'), tag: cipher.getAuthTag().toString('base64url'), payload: payload.toString('base64url') }
  }
  decryptAffiliation(row) {
    const decipher = createDecipheriv('aes-256-gcm', this.affiliationKey, Buffer.from(row.nonce, 'base64url'))
    decipher.setAuthTag(Buffer.from(row.tag, 'base64url'))
    const data = Buffer.concat([decipher.update(Buffer.from(row.payload, 'base64url')), decipher.final()]).toString('utf8')
    return { id: row.id, status: row.status, assignedTo: row.assignedTo || null, forwardedAt: row.forwardedAt || null, createdAt: row.createdAt, updatedAt: row.updatedAt, ...JSON.parse(data) }
  }
  createOikkaAffiliation(data) {
    const id = randomUUID(), at = new Date(this.clock()).toISOString(), encrypted = this.encryptAffiliation(data)
    this.db.prepare('INSERT INTO oikka_affiliations VALUES(?,?,?,?,?,?,?,?,?)').run(id, 'NEW', null, null, at, at, encrypted.nonce, encrypted.tag, encrypted.payload)
    return this.oikkaAffiliation(id)
  }
  oikkaAffiliation(id) {
    const row = this.db.prepare('SELECT * FROM oikka_affiliations WHERE id=?').get(id)
    if (!row) throw Object.assign(new Error('Solicitud no encontrada'), { status: 404 })
    return this.decryptAffiliation(row)
  }
  oikkaAffiliations({ status = '' } = {}) {
    const allowed = ['NEW', 'IN_REVIEW', 'FORWARDED', 'CLOSED']
    if (status && !allowed.includes(status)) throw invalid('Estado inválido')
    const rows = status
      ? this.db.prepare('SELECT * FROM oikka_affiliations WHERE status=? ORDER BY createdAt DESC LIMIT 200').all(status)
      : this.db.prepare('SELECT * FROM oikka_affiliations ORDER BY createdAt DESC LIMIT 200').all()
    return { items: rows.map(row => this.decryptAffiliation(row)), retentionDays: 180 }
  }
  oikkaAffiliationCounts() {
    const counts = Object.fromEntries(this.db.prepare('SELECT status,count(*) count FROM oikka_affiliations GROUP BY status').all().map(row => [row.status, row.count]))
    return Object.fromEntries(['NEW', 'IN_REVIEW', 'FORWARDED', 'CLOSED'].map(status => [status, counts[status] || 0]))
  }
  updateOikkaAffiliation(id, data = {}) {
    const item = this.oikkaAffiliation(id)
    const status = data.status === undefined ? item.status : enumValue(data.status, ['NEW', 'IN_REVIEW', 'FORWARDED', 'CLOSED'])
    const assignedTo = data.assignedTo === undefined ? item.assignedTo : enumValue(data.assignedTo, ['CARLOS', 'CHASE'])
    const forwardedAt = data.forwardedAt === undefined ? item.forwardedAt : data.forwardedAt
    const at = new Date(this.clock()).toISOString()
    this.db.prepare('UPDATE oikka_affiliations SET status=?,assignedTo=?,forwardedAt=?,updatedAt=? WHERE id=?').run(status, assignedTo, forwardedAt, at, id)
    return this.oikkaAffiliation(id)
  }
  tickets({ status, kind, overdue, q = '', page = '1' } = {}) {
    if (!/^\d+$/.test(String(page)) || Number(page) < 1 || Number(page) > 100000) throw invalid('Página inválida')
    if (String(q).length > 120) throw invalid('Búsqueda demasiado larga')
    const clauses = [], args = []
    if (status) { clauses.push('status=?'); args.push(enumValue(status, statuses)) }
    if (kind) { clauses.push('kind=?'); args.push(enumValue(kind, ['INCIDENT', 'SUPPORT', 'PRIVACY', 'TASK'])) }
    if (overdue === '1') {
      clauses.push("status!='RESOLVED' AND dueAt<?")
      args.push(new Date(this.clock()).toISOString())
    }
    if (q) { clauses.push('(title LIKE ? OR owner LIKE ? OR reference LIKE ?)'); const query = '%' + String(q).replace(/[\\%_]/g, '\\$&') + '%'; args.push(query, query, query); clauses[clauses.length - 1] = "(title LIKE ? ESCAPE '\\' OR owner LIKE ? ESCAPE '\\' OR reference LIKE ? ESCAPE '\\')" }
    const where = clauses.length ? 'WHERE ' + clauses.join(' AND ') : ''
    const total = this.db.prepare(`SELECT count(*) total FROM tickets ${where}`).get(...args).total
    const items = this.db.prepare(`SELECT * FROM tickets ${where} ORDER BY CASE priority WHEN 'HIGH' THEN 0 WHEN 'NORMAL' THEN 1 ELSE 2 END,createdAt DESC LIMIT 30 OFFSET ?`).all(...args, (Number(page) - 1) * 30)
    return { items, total, page: Number(page), pageSize: 30 }
  }
  ticket(id) {
    const item = this.db.prepare('SELECT * FROM tickets WHERE id=?').get(id)
    if (!item) throw Object.assign(new Error('Registro no encontrado'), { status: 404 })
    return { ...item, events: this.db.prepare('SELECT at,actor,action,note FROM ticket_events WHERE ticketId=? ORDER BY id').all(id) }
  }
  create(data, actor) {
    const title = text(data.title, 160, true), description = text(data.description ?? '', 4000), owner = text(data.owner ?? '', 100), reference = text(data.reference ?? '', 160)
    const kind = enumValue(data.kind || 'TASK', ['INCIDENT', 'SUPPORT', 'PRIVACY', 'TASK']), priority = enumValue(data.priority || 'NORMAL', ['LOW', 'NORMAL', 'HIGH'])
    const dueAt = this.due(data.dueAt), id = randomUUID(), at = new Date(this.clock()).toISOString()
    this.db.exec('BEGIN IMMEDIATE')
    try {
      this.db.prepare('INSERT INTO tickets VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(id, title, kind, priority, 'OPEN', owner, dueAt, reference, description, at, at, actor)
      this.db.prepare('INSERT INTO ticket_events(ticketId,at,actor,action,note) VALUES(?,?,?,?,?)').run(id, at, actor, 'Creado', '')
      this.db.exec('COMMIT')
    } catch (error) { this.db.exec('ROLLBACK'); throw error }
    return this.ticket(id)
  }
  due(value) {
    if (!value) return null
    if (typeof value !== 'string' || value.length > 35 || !Number.isFinite(Date.parse(value))) throw invalid('Fecha inválida')
    return new Date(value).toISOString()
  }
  update(id, data, actor) {
    const item = this.ticket(id)
    const status = enumValue(data.status ?? item.status, statuses), priority = enumValue(data.priority ?? item.priority, ['LOW', 'NORMAL', 'HIGH'])
    const owner = text(data.owner ?? item.owner, 100), note = text(data.note ?? '', 2000)
    const due = data.dueAt === undefined ? item.dueAt : this.due(data.dueAt)
    if (status === 'RESOLVED' && item.status !== 'RESOLVED' && !note) throw invalid('Agrega evidencia de resolución antes de cerrar')
    const at = new Date(this.clock()).toISOString()
    this.db.exec('BEGIN IMMEDIATE')
    try {
      this.db.prepare('UPDATE tickets SET status=?,priority=?,owner=?,dueAt=?,updatedAt=? WHERE id=?').run(status, priority, owner, due, at, id)
      this.db.prepare('INSERT INTO ticket_events(ticketId,at,actor,action,note) VALUES(?,?,?,?,?)').run(id, at, actor, `${item.status} → ${status}`, note)
      this.db.exec('COMMIT')
    } catch (error) { this.db.exec('ROLLBACK'); throw error }
    return this.ticket(id)
  }
  annotations() { return this.db.prepare('SELECT * FROM annotations ORDER BY updatedAt DESC').all() }
  annotate(resource, data, actor) {
    text(resource, 180, true)
    if (!/^(error|privacy):[a-z0-9-]{1,100}$/.test(resource)) throw invalid('Recurso inválido')
    const owner = text(data.owner ?? '', 100), note = text(data.note ?? '', 2000)
    this.db.prepare('INSERT INTO annotations VALUES(?,?,?,?,?) ON CONFLICT(resource) DO UPDATE SET owner=excluded.owner,note=excluded.note,updatedAt=excluded.updatedAt,updatedBy=excluded.updatedBy').run(resource, owner, note, new Date(this.clock()).toISOString(), actor)
    return { ok: true }
  }
  counts() {
    return this.db.prepare("SELECT count(*) open,sum(CASE WHEN owner='' THEN 1 ELSE 0 END) unassigned,sum(CASE WHEN dueAt IS NOT NULL AND dueAt<? THEN 1 ELSE 0 END) overdue FROM tickets WHERE status!='RESOLVED'").get(new Date(this.clock()).toISOString())
  }
  close() { this.db.close() }
}

function requestAlternateEdge(url, alternateDns, signal) {
  // Change only address resolution. The original URL still determines Host, SNI and certificate validation.
  return new Promise((resolve, reject) => {
    const request = httpsRequest(url, { signal, agent: false, lookup: (_, options, callback) => lookup(alternateDns, options, callback) }, response => {
      const status = response.statusCode
      resolve({ status, ok: status >= 200 && status < 300 })
      response.destroy()
    })
    request.on('error', reject)
    request.end()
  })
}

export function createMonitor({ store, services, request = fetch, alternateRequest = requestAlternateEdge, clock = Date.now, interval = 60000 }) {
  let busy = false, timer, closed = false
  const run = async () => {
    if (busy || closed) return
    busy = true
    try {
      await Promise.all(services.map(async s => {
        const start = clock()
        let ok = false, status = 0
        const deadline = AbortSignal.timeout(10000)
        const signal = s.alternateDns ? AbortSignal.any([deadline, AbortSignal.timeout(4000)]) : deadline
        try {
          const r = await request(s.url, { headers: s.headers || {}, redirect: 'manual', signal })
          status = r.status; ok = r.ok
          // An HTTP 200 with an unhealthy payload is not a successful health check.
          if (ok && s.json) {
            const body = await r.json()
            ok = s.json === 'db' ? body.db === 'connected' : body.status === 'ok' || body.ok === true || body.status === 'healthy'
          } else await r.body?.cancel().catch(() => {})
        } catch {
          ok = false
          if (s.alternateDns && !status && !deadline.aborted) {
            const retry = await alternateRequest(s.url, s.alternateDns, deadline).catch(() => null)
            if (retry) { status = retry.status; ok = retry.ok }
          }
        }
        if (!closed) store.check(s.id, ok, status, Math.max(0, clock() - start))
      }))
      if (!closed) store.prune()
    } finally { busy = false }
  }
  return { run, start() { void run().catch(() => {}); timer = setInterval(() => void run().catch(() => {}), interval); timer.unref() }, stop() { closed = true; clearInterval(timer) } }
}
