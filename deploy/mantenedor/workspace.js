const ROLE = { ADMIN: 'Administrador', PROFESSOR: 'Sensei', INSTRUCTOR: 'Instructor', STUDENT: 'Alumno', GUARDIAN: 'Apoderado' }
const STATE = { OPEN: 'Abierta', IN_PROGRESS: 'En curso', RESOLVED: 'Resuelta', NEW: 'Nueva', FORWARDED: 'Derivada', CLOSED: 'Cerrada', UP: 'Disponible', DOWN: 'Caída confirmada', DEGRADED: 'Fallo reciente', UNVERIFIED: 'Sondeo sin respuesta desde el VPS', UNKNOWN: 'Sin datos recientes', SUCCESS: 'Correcto', FAILED: 'Falló' }
const serviceState = service => service.public && service.state === 'DOWN' ? 'Fallo HTTP repetido desde el VPS' : STATE[service.state]
const KIND = { INCIDENT: 'Incidencia', SUPPORT: 'Soporte', PRIVACY: 'Privacidad', TASK: 'Tarea' }
const PRIORITY = { HIGH: 'Alta', NORMAL: 'Normal', LOW: 'Baja' }
const date = value => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('es-CL', { timeZone: 'America/Santiago', dateStyle: 'medium', timeStyle: 'short' }) : 'Sin registro'
const money = value => value == null ? 'Sin confirmar' : new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(value)
const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n }
const button = (text, action, cls = 'btn ghost') => { const b = node('button', cls, text); b.type = 'button'; b.addEventListener('click', action); return b }
const field = (label, control) => { const n = node('label'); n.append(label, control); return n }
const input = (type, name, value = '') => { const n = node(type === 'textarea' ? 'textarea' : 'input'); if (type !== 'textarea') n.type = type; n.name = name; n.value = value; return n }
const select = (name, values, value = '') => { const n = node('select'); n.name = name; for (const [key, text] of values) { const o = node('option', '', text); o.value = key; n.append(o) } n.value = value; return n }
const status = (state, label = STATE[state] || state) => node('span', `status-tag state-${state}`, label)
const panel = (title, description) => { const n = node('section', 'panel'); n.append(node('h3', '', title)); if (description) n.append(node('p', 'muted', description)); return n }
const empty = text => node('p', 'empty-state', text)
const table = (headers, rows) => {
  const wrap = node('div', 'table-wrap'), t = node('table', 'responsive-table'), head = node('thead'), hr = node('tr'), body = node('tbody')
  headers.forEach(h => hr.append(node('th', '', h))); head.append(hr)
  for (const row of rows) { const tr = node('tr'); row.forEach((value, i) => { const td = node('td'); td.dataset.label = headers[i]; td.append(value instanceof Node ? value : node('span', '', value ?? '—')); tr.append(td) }); body.append(tr) }
  t.append(head, body); wrap.append(t); return wrap
}
const details = pairs => { const dl = node('dl', 'record-fields'); for (const [key, value] of pairs) { const dd = node('dd'); if (value instanceof Node) dd.append(value); else dd.textContent = value ?? '—'; dl.append(node('dt', '', key), dd) } return dl }
const params = () => new URLSearchParams(location.search)
const HOUR = 3600000
const normalize = value => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

function recoveryGroups(data, now = Date.now()) {
  const sql = data?.backup || {}, sqlRestore = data?.restore || {}, full = data?.fullRecovery || {}
  const task = (title, schedule, events, maxAge) => {
    const history = Array.isArray(events) ? events : []
    const last = history.at(-1)
    const success = history.findLast(entry => entry.status === 'SUCCESS' && Number.isFinite(Date.parse(entry.at)))
    const age = now - Date.parse(last?.at)
    let state = 'UNKNOWN', label = data?.stale ? 'Telemetría antigua' : 'Sin evidencia'
    if (data?.available && !data.stale) {
      if (last?.status === 'FAILED') { state = 'FAILED'; label = 'Falló' }
      else if (schedule.scheduled === false) { state = 'DEGRADED'; label = 'Sin programación detectada' }
      else if (age > maxAge) { state = 'DEGRADED'; label = 'Verificación atrasada' }
      else if (last?.status === 'SUCCESS' && age >= 0) { state = 'SUCCESS'; label = 'Correcto' }
    }
    return { title, schedule, last, success, state, label }
  }
  return [
    { id: 'sql', title: 'SQL diario', tasks: [task('Copia externa SQL', sql, sql.events, 36 * HOUR), task('Restauración SQL', sqlRestore, sqlRestore.events, 35 * 24 * HOUR)] },
    { id: 'completo', title: 'Copia completa', tasks: [task('Copia externa completa', full, full.backup, 35 * 24 * HOUR), task('Ensayo completo', full, full.restore, 35 * 24 * HOUR)] },
  ]
}

export function createWorkspace({ view, ops, flash, run, navigate, loadBase, cache, readSession, isCurrent, getNavigation, sections, auditNav }) {
  let dialog, dialogVersion = 0
  const safe = action => () => void run(action)
  const onError = error => { if (error?.name !== 'AbortError') flash(error.message || 'No se pudo completar la operación', 'error') }
  const reload = render => button('Actualizar', safe(render))
  function close() { dialogVersion++; if (dialog?.open) dialog.close ? dialog.close() : dialog.removeAttribute('open') }
  async function drawer(title, render) {
    close()
    if (!dialog) { dialog = node('dialog', 'record-drawer'); dialog.setAttribute('aria-labelledby', 'drawer-title'); document.body.append(dialog) }
    const version = ++dialogVersion, header = node('header', 'drawer-header'), titleNode = node('h2', '', title); titleNode.id = 'drawer-title'
    header.append(titleNode, button('Cerrar', close)); const content = node('div', 'drawer-body'); content.append(node('p', 'loading-state', 'Cargando ficha…')); dialog.replaceChildren(header, content)
    dialog.showModal ? dialog.showModal() : dialog.setAttribute('open', '')
    try { const result = await render(); if (version === dialogVersion && result) content.replaceChildren(result) }
    catch (error) { if (version === dialogVersion && error.name !== 'AbortError') content.replaceChildren(empty(error.message)) }
  }
  async function csv(kind, headers, rows) {
    if (!rows.length) throw Error('No hay registros para exportar con estos filtros.')
    await ops.recordExport(kind, rows.length)
    const escape = v => { let s = String(v ?? ''); if (/^[\s\u0000-\u001f]*[=+@\-]/.test(s)) s = "'" + s; return '"' + s.replaceAll('"', '""') + '"' }
    const data = '\ufeff' + [headers, ...rows].map(r => r.map(escape).join(';')).join('\r\n')
    const url = URL.createObjectURL(new Blob([data], { type: 'text/csv;charset=utf-8' })), a = node('a'); a.href = url; a.download = `mantenedor-${kind}-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
    flash('Exportación registrada y descargada')
  }
  const exportButton = (kind, headers, rows) => button('Exportar CSV', safe(() => csv(kind, headers, typeof rows === 'function' ? rows() : rows)))
  function overviewLink(title, number, text, tab) {
    const b = button('', () => navigate(tab), 'summary-stat'); b.append(node('span', 'muted', title), node('strong', '', number), node('small', 'muted', text)); return b
  }
  async function overview() {
    const navigation = getNavigation()
    const results = await Promise.allSettled([ops.registrySummary(), ops.operationSummary(), ops.telemetry(), ops.history({}), ops.oikkaAffiliationSummary()])
    if (!isCurrent('inicio') || navigation !== getNavigation()) return
    const [summary, operation, telemetry, history, affiliations] = results.map(r => r.status === 'fulfilled' ? r.value : null)
    const top = node('div', 'view-toolbar'); top.append(node('p', 'muted', `Consulta del panel · ${date(new Date())}`), reload(overview))
    const stats = node('section', 'summary-grid'); stats.setAttribute('aria-label', 'Resumen operativo')
    stats.append(overviewLink('Cuentas operativas', summary?.users ?? 'No disponible', 'Excluye identidades de demostración', 'usuarios'), overviewLink('Sedes registradas', summary?.dojos ?? 'No disponible', 'Incluye el entorno demo identificado', 'sedes'), overviewLink('Errores por atender', summary?.unresolvedErrors ?? 'No disponible', 'App y API', 'errores'), overviewLink('Solicitudes abiertas', operation?.tickets?.open ?? 'No disponible', 'Incidencias, soporte y tareas', 'atencion'), overviewLink('Afiliaciones OIKKA', affiliations?.NEW ?? 'No disponible', 'Solicitudes nuevas', 'afiliaciones-oikka'))
    const columns = node('div', 'dashboard-columns'), attention = panel('Requiere atención', 'Los asuntos urgentes aparecen primero.'), list = node('div', 'attention-list')
    const pending = []
    const add = (rank, kind, message, tab, filters) => pending.push({ rank, kind, message, tab, filters })
    const countLabel = (count, singular, plural) => `${count} ${count === 1 ? singular : plural}`
    for (const service of operation?.monitor?.services || []) {
      if (['DOWN', 'DEGRADED', 'UNVERIFIED'].includes(service.state)) add(service.state === 'DOWN' ? 0 : 2, 'Disponibilidad', `${service.name} · ${serviceState(service)}`, 'monitoreo', { servicio: service.id })
    }
    if (telemetry?.available && !telemetry.stale) {
      for (const group of recoveryGroups(telemetry)) {
        for (const task of group.tasks) {
          if (task.state !== 'SUCCESS') add(task.state === 'FAILED' ? 0 : 2, 'Respaldos', `${task.title} · ${task.label}`, 'respaldos', { tipo: group.id })
        }
      }
      const backupFile = telemetry.backup?.files?.[0]
      if (!backupFile || Date.now() - Date.parse(backupFile.at) > 36 * HOUR) add(2, 'Respaldos', 'Sin copia local SQL reciente', 'respaldos', { tipo: 'sql' })
    }
    if (summary?.pendingApprovals) add(1, 'Permisos', countLabel(summary.pendingApprovals, 'solicitud pendiente de decisión', 'solicitudes pendientes de decisión'), 'permisos', { estado: 'pendiente' })
    if (operation?.tickets?.overdue) add(1, 'Plazos', countLabel(operation.tickets.overdue, 'registro de atención vencido', 'registros de atención vencidos'), 'atencion', { plazo: 'vencido' })
    if (summary?.privacy) add(1, 'Privacidad', countLabel(summary.privacy, 'solicitud de privacidad abierta', 'solicitudes de privacidad abiertas'), 'privacidad', { estado: 'abierta' })
    if (summary?.unresolvedErrors) add(2, 'Errores', countLabel(summary.unresolvedErrors, 'error sin resolver', 'errores sin resolver'), 'errores')
    if (summary?.adminsWithoutMfa) add(2, 'Seguridad', countLabel(summary.adminsWithoutMfa, 'administrador sin MFA activado', 'administradores sin MFA activado'), 'seguridad')
    if (affiliations?.NEW) add(2, 'OIKKA', countLabel(affiliations.NEW, 'solicitud de afiliación nueva', 'solicitudes de afiliación nuevas'), 'afiliaciones-oikka', { estado: 'NEW' })
    if (summary?.unassigned) add(2, 'Calidad', countLabel(summary.unassigned, 'cuenta sin una sede asignada', 'cuentas sin una sede asignada'), 'calidad')
    if (!telemetry?.available || telemetry.stale) add(2, 'Instrumentación', 'Sin datos recientes del servidor', 'integraciones')
    if (results.some(r => r.status === 'rejected')) attention.append(node('p', 'notice', 'Resumen parcial. Algunas fuentes no respondieron.'))
    const priorities = ['Urgente', 'Por atender', 'Para revisar']
    if (pending.length) {
      const filter = select('attentionPriority', [['', 'Todas las prioridades'], ...priorities.map((label, rank) => [rank, label])])
      const ordered = pending.sort((a, b) => a.rank - b.rank)
      const render = () => {
        list.replaceChildren()
        for (const { rank, kind, message, tab, filters } of ordered) {
          if (filter.value && Number(filter.value) !== rank) continue
          const item = button('', () => navigate(tab, filters), 'attention-item')
          const priority = node('span', `status-tag state-${['FAILED', 'OPEN', 'UNKNOWN'][rank]}`, priorities[rank])
          const heading = node('span', 'attention-heading'); heading.append(priority, node('small', 'muted', kind))
          item.append(heading, node('strong', '', message), node('span', 'muted', 'Revisar →')); list.append(item)
        }
        if (!list.childElementCount) list.append(empty('No hay pendientes con esta prioridad.'))
      }
      filter.addEventListener('change', render)
      attention.append(field('Prioridad', filter))
      render()
    }
    if (!pending.length && results.every(r => r.status === 'fulfilled')) list.append(empty('No se detectaron pendientes con la información disponible.'))
    attention.append(list)
    const services = panel('Servicios', 'Comprobaciones automáticas cada minuto.'); for (const s of operation?.monitor?.services || []) { const row = node('div', 'service-line'); row.append(node('span', '', s.name), status(s.state, serviceState(s))); services.append(row) }
    if (!operation) services.append(empty('No se pudo consultar el monitor.'))
    services.append(button('Ver monitoreo', () => navigate('monitoreo'))); columns.append(attention, services)
    const activity = panel('Actividad reciente', 'Actividad del mantenedor y de las rutas instrumentadas de OIKKA e Isshin.'); const entries = history?.items?.slice(0, 5) || []
    for (const item of entries) { const row = node('div', 'activity-row'); row.append(node('strong', '', `${item.action} · ${item.resource}`), node('small', 'muted', `${date(item.createdAt)} · ${item.actorName || item.actorEmail || 'Administrador'}`), status(item.outcome)); activity.append(row) }
    if (!entries.length) activity.append(empty('No hay actividad reciente disponible.'))
    activity.append(button('Ver historial', () => navigate('historial')))
    view.replaceChildren(top, columns, stats, activity)
  }
  async function monitor() {
    const navigation = getNavigation(), data = await ops.monitor()
    if (navigation !== getNavigation()) return
    const service = params().get('servicio'), selected = data.services.some(item => item.id === service) ? service : ''
    const filter = select('service', [['', 'Todos los servicios'], ...data.services.map(item => [item.id, item.name])], selected)
    filter.addEventListener('change', () => navigate('monitoreo', filter.value ? { servicio: filter.value } : {}))
    const toolbar = node('div', 'view-toolbar'); toolbar.append(node('p', 'muted', `Última consulta: ${date(data.generatedAt)} · ${data.services.length} comprobaciones`), field('Servicio', filter), reload(monitor))
    const grid = node('div', 'monitor-grid')
    for (const s of data.services.filter(item => !selected || item.id === selected)) {
      const p = panel(s.name), heading = node('div', 'view-toolbar'); heading.append(status(s.state, serviceState(s)), node('small', 'muted', s.scope)); p.append(heading)
      const metrics = [['Última muestra', s.last ? date(s.last.at) : 'Aún no se ha registrado'], ['Disponibilidad observada · 24 h', s.uptime == null ? 'Sin muestras concluyentes' : s.uptime + '%'], ['Tiempo medio · 24 h', s.meanMs == null ? 'Sin muestras concluyentes' : s.meanMs + ' ms'], ['Muestras · 24 h', s.samples]]
      if (s.public) metrics.push(['Sondeos sin respuesta HTTP · 24 h', s.noResponse])
      p.append(details(metrics))
      if (s.recent.length) {
        const timeline = node('div', 'check-timeline')
        timeline.setAttribute('aria-label', 'Últimas ' + s.recent.length + ' comprobaciones, de más antigua a más reciente')
        for (const r of s.recent) {
          const unverified = s.public && r.status === 0
          const bar = node('span', unverified ? 'check-unverified' : r.ok ? 'check-up' : 'check-down')
          const outcome = unverified ? 'Sin respuesta HTTP' : r.ok ? 'Correcta' : 'Falló'
          bar.title = `${date(r.at)} · ${outcome} · ${r.ms} ms`
          timeline.append(bar)
        }
        p.append(node('p', 'muted small', 'Últimas comprobaciones · izquierda: más antigua'), timeline)
      }
      p.append(button('Registrar incidencia', () => ticketForm({ kind: 'INCIDENT', title: `Revisar ${s.name}`, reference: s.id }))); grid.append(p)
    }
    view.replaceChildren(toolbar, node('p', 'notice', 'Los sondeos públicos miden la respuesta desde este VPS. Los intentos sin respuesta HTTP aparecen en gris y se excluyen del porcentaje de disponibilidad. Se alerta como urgente tras tres fallos consecutivos con evidencia. El historial se conserva 30 días.'), grid)
  }
  function annotationForm(resource, values = {}) {
    const form = node('form', 'form'), owner = input('text', 'owner', values.owner || ''), note = input('textarea', 'note', values.note || ''); owner.maxLength = 100; note.maxLength = 2000
    form.append(field('Responsable', owner), field('Nota de seguimiento', note)); const save = node('button', 'btn', 'Guardar seguimiento'); save.type = 'submit'; form.append(save, node('p', 'muted small', 'No incluyas contraseñas, tokens ni información médica en las notas.'))
    form.addEventListener('submit', e => { e.preventDefault(); void run(async () => { await ops.annotate(resource, { owner: owner.value, note: note.value }); flash('Seguimiento guardado'); close() }) }); return form
  }
  async function errors() {
    const wrapper = panel('Errores de la app y la API'), tools = node('div', 'view-toolbar'), all = input('checkbox', 'all'), search = input('search', 'search'); search.placeholder = 'Buscar mensaje, ruta o versión'; search.setAttribute('aria-label', 'Buscar errores'); tools.append(field('Incluir resueltos', all), search, reload(load)); const results = node('div'); wrapper.append(tools, results); view.replaceChildren(wrapper)
    let rows = [], annotations = [], generation = 0
    const render = () => {
      const q = search.value.toLowerCase(), filtered = rows.filter(r => `${r.message} ${r.path} ${r.release}`.toLowerCase().includes(q))
      results.replaceChildren(filtered.length ? table(['Error', 'Apariciones', 'Última vez', 'Estado', 'Responsable', 'Acciones'], filtered.map(r => {
        const title = node('div'); title.append(node('strong', '', r.message), node('div', 'muted small', `${r.source} · ${r.path || 'Sin ruta'} · ${r.release || 'Sin versión'}`))
        return [title, r.count, date(r.lastSeenAt), status(r.resolvedAt ? 'RESOLVED' : 'OPEN'), annotations.find(a => a.resource === 'error:' + r.id)?.owner || 'Sin asignar', button('Ver detalle', () => drawer('Detalle de error', async () => {
          const body = node('div', 'stack'); body.append(details([['Mensaje', r.message], ['Primera aparición', date(r.firstSeenAt)], ['Última aparición', date(r.lastSeenAt)], ['Frecuencia', r.count], ['Versión', r.release], ['Ruta', r.path]]))
          if (r.stack) { const stack = node('details'), summary = node('summary', '', 'Ver detalle técnico saneado'); stack.append(summary, node('pre', 'error-stack', r.stack)); body.append(stack) }
          body.append(annotationForm('error:' + r.id, annotations.find(a => a.resource === 'error:' + r.id)))
          if (!r.resolvedAt) body.append(button('Marcar resuelto', safe(async () => { if (!window.confirm('¿Marcar este error como resuelto? Si vuelve a ocurrir se reabrirá.')) return; await ops.resolveError(r.id); close(); await load(); flash('Error marcado como resuelto') })))
          return body
        }))]
      })) : empty('No hay errores para estos filtros.'))
    }
    async function load() { const current = ++generation; const data = await Promise.all([ops.errors(all.checked), ops.annotations()]); if (current !== generation || !wrapper.isConnected) return; [rows, annotations] = data; render() }
    search.addEventListener('input', render); all.addEventListener('change', () => void load().catch(onError)); await load()
  }
  function ticketForm(prefill = {}) {
    return drawer('Nuevo registro de atención', async () => {
      const form = node('form', 'form'), title = input('text', 'title', prefill.title || ''), description = input('textarea', 'description'), owner = input('text', 'owner'), dueAt = input('datetime-local', 'dueAt'), reference = input('text', 'reference', prefill.reference || ''), kind = select('kind', Object.entries(KIND), prefill.kind || 'TASK'), priority = select('priority', Object.entries(PRIORITY), 'NORMAL')
      title.required = true; title.maxLength = 160; description.maxLength = 4000; owner.maxLength = 100; reference.maxLength = 160
      form.append(field('Título', title), field('Tipo', kind), field('Prioridad', priority), field('Responsable', owner), field('Vencimiento · hora de este dispositivo', dueAt), field('Referencia · ID de sede, solicitud o servicio', reference), field('Descripción', description), node('p', 'muted small', 'Usa referencias en lugar de copiar información personal. No incluyas secretos ni información médica.'))
      const submit = node('button', 'btn', 'Crear registro'); submit.type = 'submit'; form.append(submit)
      form.addEventListener('submit', e => { e.preventDefault(); void run(async () => { await ops.createTicket({ title: title.value, kind: kind.value, priority: priority.value, owner: owner.value, reference: reference.value, description: description.value, dueAt: dueAt.value ? new Date(dueAt.value).toISOString() : null }); close(); navigate('atencion'); flash('Registro creado') }) }); return form
    })
  }
  async function ticketDetail(id, refresh) {
    return drawer('Registro de atención', async () => {
      const item = await ops.ticket(id), body = node('div', 'stack'), form = node('form', 'form'), owner = input('text', 'owner', item.owner), state = select('status', Object.entries(STATE).filter(([key]) => ['OPEN', 'IN_PROGRESS', 'RESOLVED'].includes(key)), item.status), priority = select('priority', Object.entries(PRIORITY), item.priority), dueAt = input('datetime-local', 'dueAt'), note = input('textarea', 'note')
      owner.maxLength = 100; note.maxLength = 2000
      if (item.dueAt) { const d = new Date(item.dueAt); dueAt.value = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) }
      body.append(node('h3', '', item.title), node('p', '', item.description), details([['Tipo', KIND[item.kind]], ['Referencia', item.reference], ['Creado por', item.createdBy], ['Fecha · Chile', date(item.createdAt)]]))
      form.append(field('Estado', state), field('Prioridad', priority), field('Responsable', owner), field('Vencimiento · hora de este dispositivo', dueAt), field('Nota / evidencia de resolución', note)); const submit = node('button', 'btn', 'Guardar cambios'); submit.type = 'submit'; form.append(submit)
      form.addEventListener('submit', e => { e.preventDefault(); void run(async () => { await ops.updateTicket(id, { status: state.value, priority: priority.value, owner: owner.value, dueAt: dueAt.value ? new Date(dueAt.value).toISOString() : null, note: note.value }); close(); await refresh(); flash('Registro actualizado') }) }); body.append(form, node('h3', '', 'Cronología'))
      for (const event of item.events) { const row = node('div', 'activity-row'); row.append(node('strong', '', event.action), node('small', 'muted', `${date(event.at)} · ${event.actor}`)); if (event.note) row.append(node('p', '', event.note)); body.append(row) } return body
    })
  }
  async function tickets() {
    const p = panel('Bandeja de atención', 'Incidencias, soporte, privacidad y tareas con responsable y evidencia de cierre.'), tools = node('div', 'history-filters'), search = input('search', 'q'), state = select('status', [['', 'Todos los estados'], ...['OPEN', 'IN_PROGRESS', 'RESOLVED'].map(k => [k, STATE[k]])]), kind = select('kind', [['', 'Todos los tipos'], ...Object.entries(KIND)]), results = node('div'), pager = node('div', 'pager')
    const due = select('overdue', [['', 'Todos los plazos'], ['1', 'Vencidos']], params().get('plazo') === 'vencido' ? '1' : '')
    search.placeholder = 'Título, responsable o referencia'; tools.append(field('Buscar', search), field('Estado', state), field('Tipo', kind), field('Plazo', due), button('Nuevo registro', () => ticketForm(), 'btn')); p.append(tools, results, pager); view.replaceChildren(p)
    let page = 1, data, generation = 0, debounce
    async function load() {
      const current = ++generation, rows = await ops.tickets({ page, q: search.value, status: state.value, kind: kind.value, overdue: due.value }); if (current !== generation || !p.isConnected) return; data = rows
      results.replaceChildren(rows.items.length ? table(['Registro', 'Prioridad', 'Responsable', 'Vencimiento', 'Estado', 'Acciones'], rows.items.map(r => {
        const title = node('div'); title.append(node('strong', '', r.title), node('small', 'muted', KIND[r.kind])); const due = node('span', r.dueAt && Date.parse(r.dueAt) < Date.now() && r.status !== 'RESOLVED' ? 'overdue' : '', date(r.dueAt))
        return [title, PRIORITY[r.priority], r.owner || 'Sin asignar', due, status(r.status), button('Abrir', () => void ticketDetail(r.id, load))]
      })) : empty('No hay registros para estos filtros.'))
      const prev = button('Anterior', () => { page--; void load().catch(onError) }), next = button('Siguiente', () => { page++; void load().catch(onError) }); prev.disabled = page <= 1; next.disabled = page * rows.pageSize >= rows.total; pager.replaceChildren(prev, node('span', 'muted', `${rows.total} registros · Página ${page}`), next)
    }
    tools.append(button('Exportar página', safe(() => csv('tickets', ['Título', 'Tipo', 'Estado', 'Prioridad', 'Responsable', 'Vencimiento', 'Referencia'], (data?.items || []).map(r => [r.title, KIND[r.kind], STATE[r.status], PRIORITY[r.priority], r.owner, r.dueAt, r.reference])))))
    for (const control of [state, kind, due]) control.addEventListener('change', () => { page = 1; void load().catch(onError) })
    search.addEventListener('input', () => { page = 1; generation++; clearTimeout(debounce); debounce = setTimeout(() => void load().catch(onError), 300) }); await load()
  }
  async function oikkaAffiliations() {
    const p = panel('Solicitudes de afiliación OIKKA', 'Bandeja privada para revisar postulaciones de instructores y sus escuelas. Los datos se cifran en la base del Mantenedor y se eliminan tras 180 días.'), tools = node('div', 'view-toolbar'), filter = select('status', [['', 'Todos los estados'], ['NEW', 'Nuevas'], ['IN_REVIEW', 'En revisión'], ['FORWARDED', 'Derivadas'], ['CLOSED', 'Cerradas']]), results = node('div')
    if ([...filter.options].some(option => option.value === params().get('estado'))) filter.value = params().get('estado')
    tools.append(field('Estado', filter), reload(load)); p.append(tools, results); view.replaceChildren(p)
    let rows = [], generation = 0
    function stateLabel(value) { return ({ NEW: 'Nueva', IN_REVIEW: 'En revisión', FORWARDED: 'Derivada', CLOSED: 'Cerrada' })[value] || value }
    async function detail(item) {
      return drawer('Solicitud de afiliación', async () => {
        const body = node('div', 'stack'), selectStatus = select('status', [['NEW', 'Nueva'], ['IN_REVIEW', 'En revisión'], ['FORWARDED', 'Derivada'], ['CLOSED', 'Cerrada']], item.status), edit = node('form', 'form')
        const email = node('a', '', item.email); email.href = 'mailto:' + item.email
        const publicLink = node('span', '', item.publicLink || 'No informado')
        if (item.publicLink) { try { const url = new URL(item.publicLink); if (['http:', 'https:'].includes(url.protocol)) { const a = node('a', '', item.publicLink); a.href = url.href; a.target = '_blank'; a.rel = 'noopener noreferrer'; publicLink.replaceWith(a) } } catch {} }
        body.append(node('p', 'notice', 'Solicitud de un instructor/a. No contiene fichas ni datos de alumnos.'), details([
          ['Instructor/a', item.instructorName], ['Correo', email], ['Teléfono', item.phone || 'No informado'], ['Escuela', item.schoolName],
          ['Ciudad', item.city], ['Región o país', item.region], ['Arte marcial', item.martialArt], ['Estilo o linaje', item.style],
          ['Grado', item.rank], ['Experiencia docente', item.teachingExperience || 'No informada'], ['Organización actual', item.currentOrganization || 'No informada'],
          ['Enlace público', publicLink], ['Motivación', item.motivation || 'No informada'], ['Recibida', date(item.createdAt)],
          ['Consentimiento', `${date(item.consentAt)} · aviso ${item.privacyNoticeVersion || 'registrado'}`],
          ['Última derivación', item.assignedTo ? `${item.assignedTo === 'CHASE' ? 'Sensei Chase' : 'Sensei Carlos Alvear'} · ${date(item.forwardedAt)}` : 'Aún no derivada'],
        ]))
        edit.append(field('Estado', selectStatus)); const save = node('button', 'btn ghost', 'Guardar estado'); save.type = 'submit'; edit.append(save)
        edit.addEventListener('submit', event => { event.preventDefault(); void run(async () => { await ops.updateOikkaAffiliation(item.id, selectStatus.value); close(); await load(); flash('Estado actualizado') }) })
        body.append(edit)
        const recipient = select('recipient', [['CARLOS', 'Sensei Carlos Alvear · senseialvear@gmail.com'], ['CHASE', 'Sensei Chase · masterchase@oikka.com']])
        const forward = button('Derivar y enviar correo', safe(async () => {
          const label = recipient.value === 'CHASE' ? 'Sensei Chase · masterchase@oikka.com' : 'Sensei Carlos Alvear · senseialvear@gmail.com'
          if (!window.confirm(`Se enviarán los datos de esta solicitud a ${label}. ¿Quieres continuar?`)) return
          await ops.forwardOikkaAffiliation(item.id, recipient.value)
          close(); await load(); flash('Solicitud derivada por correo')
        }), 'btn')
        const route = panel('Derivar a un representante', 'El correo incluye los datos de esta solicitud. La dirección está fijada por el servidor; no se puede cambiar desde el formulario.')
        route.append(field('Destinatario', recipient), forward)
        body.append(route)
        return body
      })
    }
    async function load() {
      const current = ++generation, response = await ops.oikkaAffiliations(filter.value)
      if (current !== generation || !p.isConnected) return
      rows = response.items
      results.replaceChildren(rows.length ? table(['Escuela', 'Instructor/a', 'Ciudad', 'Recibida', 'Estado', 'Representante', 'Acciones'], rows.map(item => [
        item.schoolName, item.instructorName, `${item.city} · ${item.region}`, date(item.createdAt), statusLabel(item.status),
        item.assignedTo ? (item.assignedTo === 'CHASE' ? 'Sensei Chase' : 'Sensei Carlos') : 'Sin derivar',
        button('Abrir', () => void detail(item)),
      ])) : empty('No hay solicitudes para este filtro.'))
    }
    filter.addEventListener('change', () => void load().catch(onError))
    await load()
  }
  async function backups() {
    const navigation = getNavigation(), data = await ops.telemetry()
    if (navigation !== getNavigation()) return
    const groups = recoveryGroups(data)
    const selected = groups.some(group => group.id === params().get('tipo')) ? params().get('tipo') : ''
    const filter = select('backupType', [['', 'Todos los respaldos'], ...groups.map(group => [group.id, group.title])], selected)
    filter.addEventListener('change', () => navigate('respaldos', filter.value ? { tipo: filter.value } : {}))
    const top = node('div', 'view-toolbar'); top.append(node('p', 'muted', `Recopilación · ${date(data.generatedAt)}`), field('Tipo de respaldo', filter), reload(backups))
    view.replaceChildren(top)
    if (!data.available) { view.append(empty('Telemetría de respaldos no disponible. Actualiza para volver a consultar.')); return }
    if (data.stale) view.append(node('p', 'notice', 'La recopilación es antigua. Las fechas muestran la última evidencia disponible.'))
    const columns = node('div', 'recovery-grid')
    for (const group of groups.filter(group => !selected || group.id === selected)) {
      const p = panel(group.title, group.id === 'sql' ? 'Base de datos de Dojirapp.' : 'Base de datos, sitios y configuración del servidor.')
      for (const task of group.tasks) {
        const step = node('section', 'recovery-step'), heading = node('div', 'recovery-step-heading')
        const next = task.schedule.nextAt
        const nextLabel = next && Date.parse(next) > Date.now() ? date(next) : task.schedule.scheduled === false ? 'Sin programación detectada' : 'Sin fecha confirmada'
        heading.append(node('h4', '', task.title), status(task.state, task.label))
        step.append(heading, details([
          ['Último éxito', date(task.success?.at)],
          ['Último intento', task.last ? `${STATE[task.last.status] || task.last.status} · ${date(task.last.at)}` : 'Sin evidencia'],
          [group.id === 'sql' ? 'Próxima ejecución · Chile' : 'Próxima ejecución del ciclo · Chile', nextLabel],
        ]))
        p.append(step)
      }
      p.append(button('Registrar revisión', () => ticketForm({ kind: 'TASK', title: `Revisar respaldo ${group.title}`, reference: group.id === 'sql' ? 'backup-dojirapp' : 'backup-dojirapp-completo' })))
      columns.append(p)
    }
    view.append(columns)
    if (selected === 'completo') return
    const files = data.backup?.files || [], history = panel('Copias SQL locales', 'El SHA-256 identifica la copia local. El resultado de restauración registra la prueba de recuperación.')
    history.append(files.length ? table(['Archivo cifrado', 'Fecha', 'Tamaño', 'SHA-256'], files.map(f => [f.name, date(f.at), (f.bytes / 1048576).toFixed(2) + ' MiB', f.sha256 || '—'])) : empty('Sin copias locales registradas.'))
    view.append(history)
  }
  async function finance() {
    const p = panel('Comisiones de pagos', 'Consulta pagos reales de cuotas procesados por Mercado Pago. Las suscripciones de la plataforma se administran en Planes.'), tools = node('div', 'view-toolbar'), month = input('month', 'month'), results = node('div')
    const now = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit' }).format(new Date()); month.value = now
    const exportBtn = button('Exportar período', safe(async () => { if (!data) return; await csv('finance', ['Sede', 'Concepto', 'Fecha', 'Estado', 'Bruto CLP', 'Comisión esperada CLP', 'Comisión cobrada CLP', 'Devuelta CLP'], data.items.map(i => [i.school, i.title, i.createdAt, i.status, i.gross, i.expected, i.charged, i.returned])) }))
    tools.append(field('Período · Chile', month), reload(load), exportBtn, button('Ver planes', () => navigate('planes'))); p.append(tools, results); view.replaceChildren(p); let data, generation = 0
    async function load() {
      const current = ++generation, report = await ops.finance(month.value); if (current !== generation || !p.isConnected) return; data = report
      const stats = node('div', 'summary-grid'); for (const [title, value] of [['Esperada', money(report.summary.expected)], ['Cobrada confirmada', money(report.summary.charged)], ['Devuelta confirmada', money(report.summary.returned)], ['Pagos sin confirmar', report.summary.unconfirmed]]) { const stat = node('div', 'summary-stat'); stat.append(node('span', 'muted', title), node('strong', '', value)); stats.append(stat) }
      results.replaceChildren(stats, report.items.length ? table(['Sede / pago', 'Estado', 'Bruto', 'Comisión esperada', 'Comisión cobrada', 'Última consulta', 'Acciones'], report.items.map(i => [i.school + ' · ' + i.title, String(i.status), money(i.gross), money(i.expected), money(i.charged), date(i.observedAt), button('Consultar proveedor', safe(async () => { await ops.refreshPayment(i.id); await load(); flash('Estado consultado al proveedor') }))])) : empty('No hay pagos reales de cuotas para este período.'))
    }
    month.addEventListener('change', () => void load().catch(onError)); await load()
  }
  async function security() {
    const [data, summary] = await Promise.all([ops.sessions(), ops.registrySummary()]), p = panel('Sesiones activas', data.scope), tools = node('div', 'view-toolbar'); tools.append(node('p', 'muted', `${data.items.length} sesiones`), reload(security)); p.append(tools)
    p.append(table(['Cuenta', 'Inicio', 'Última actividad', 'Expira', 'Acciones'], data.items.map(s => [s.user.name || s.user.email, date(s.createdAt), date(s.lastAt), date(s.expiresAt), button(s.current ? 'Cerrar mi sesión' : 'Revocar sesión', safe(async () => { if (!window.confirm(s.current ? '¿Cerrar tu sesión actual?' : '¿Revocar esta sesión y su acceso SSO?')) return; const r = await ops.revokeSession(s.id); if (r.current) { window.location.replace('/'); return } await security(); flash('Sesión revocada') }))])))
    const policy = panel('Acceso y protección', 'El acceso a este centro continúa restringido a administradores de Dojirapp.'); policy.append(details([['Administradores sin MFA', summary.adminsWithoutMfa], ['Sesión', 'Cookie segura y HttpOnly; 15 minutos de inactividad y máximo de 2 horas'], ['Credenciales', 'Los tokens permanecen en el servidor'], ['Cambios', 'Origen verificado y auditoría antes de cada escritura'], ['Delegación', 'Los perfiles de alumno/sensei no conceden acceso a este mantenedor']]), node('p', 'notice', 'La activación de MFA se realiza desde la seguridad de la cuenta en Dojirapp. No se modifica automáticamente tu contraseña ni se fuerza MFA sin configurar recuperación. Las sesiones del gateway se invalidan al reiniciarlo.'))
    view.replaceChildren(p, policy)
  }
  async function quality() {
    const [data, dojos] = await Promise.all([ops.registrySummary(), ops.dojos()]), p = panel('Diagnóstico de registros', 'Las observaciones requieren revisión; no producen fusiones ni eliminaciones automáticas.')
    const rows = [['Cuentas sin sede · excluye administradores', data.unassigned, button('Revisar cuentas', () => navigate('usuarios'))], ['Administradores sin MFA', data.adminsWithoutMfa, button('Revisar seguridad', () => navigate('seguridad'))], ['Sedes sin sensei registrado · excluye demo', data.schools.filter(d => !d.systemDemo && d.withoutProfessor).length, button('Revisar sedes', () => navigate('sedes'))]]
    p.append(table(['Comprobación', 'Cantidad', 'Acciones'], rows))
    const normal = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, ''), groups = new Map()
    for (const d of dojos) { const key = normal(d.name); groups.set(key, [...(groups.get(key) || []), d]) }
    const duplicates = [...groups.values()].filter(g => g.length > 1), dupPanel = panel('Posibles nombres duplicados de sedes')
    dupPanel.append(duplicates.length ? table(['Nombre normalizado', 'Sedes para revisar'], duplicates.map(g => [g[0].name, g.map(x => x.name).join(' · ')])) : empty('No se encontraron nombres de sede exactamente equivalentes al normalizar espacios, signos y tildes.'))
    const demo = panel('Datos de demostración y cobertura', 'Las identidades demo reservadas se excluyen de la búsqueda operativa y del conteo de cuentas de este resumen.'); demo.append(details([['Sedes del sistema demo', data.schools.filter(d => d.systemDemo).map(d => d.name).join(', ') || 'Ninguna'], ['Cuentas sin sede', 'Son una observación de relación, no una autorización para eliminarlas'], ['Archivos históricos', 'No se reconstruyen registros anteriores a su instrumentación']]))
    view.replaceChildren(p, dupPanel, demo)
  }
  async function integrations() {
    const [data, operation] = await Promise.all([ops.telemetry(), ops.operationSummary()]), p = panel('Instrumentación e infraestructura'), tools = node('div', 'view-toolbar'); tools.append(node('p', 'muted', `Recopilación: ${date(data.generatedAt)}`), reload(integrations)); p.append(tools)
    if (data.available) {
      const infra = data.infrastructure, disk = Math.round(infra.diskUsedBytes / infra.diskTotalBytes * 100), memory = infra.memoryTotalBytes ? Math.round((1 - infra.memoryAvailableBytes / infra.memoryTotalBytes) * 100) : null
      p.append(status(data.stale ? 'UNKNOWN' : 'SUCCESS'), details([['Disco del servidor', disk + '% utilizado'], ['Memoria del servidor', memory == null ? 'No disponible' : memory + '% utilizada']]), table(['Servicio', 'Proceso', 'Healthcheck'], infra.containers.map(c => [c.service, c.state, c.health || 'No definido'])) )
    } else p.append(empty('No se pudo obtener el estado del servidor.'))
    const scope = panel('Cobertura de integraciones', 'Solo se muestran resultados con una fuente verificable.'); scope.append(table(['Componente', 'Cobertura', 'Acciones'], [['Base / API / sitios', 'Sondeos automáticos e historial de 30 días', button('Ver monitor', () => navigate('monitoreo'))], ['Pagos', 'Consulta al proveedor y comisiones registradas', button('Ver finanzas', () => navigate('finanzas'))], ['Respaldos', 'Copia cifrada, registro de subida externa y prueba de restauración', button('Ver evidencia', () => navigate('respaldos'))], ['Correos y otros procesos', 'Sin bandeja unificada de entregas; registrar seguimiento operativo', button('Registrar tarea', () => ticketForm({ kind: 'TASK', title: 'Revisar integración' }))]]))
    p.append(node('p', 'muted', `${operation.tickets.open} registros operativos abiertos.`)); view.replaceChildren(p, scope)
  }
  async function releases() {
    const data = await ops.telemetry(), p = panel('Versión observada', 'Metadatos de lectura del servicio desplegado.'); p.append(details([['API de Dojirapp', data.release?.api || 'Sin versión informada'], ['Recopilación', date(data.generatedAt)], ['Vigencia de la instrumentación', data.stale ? 'Revisar: no reciente' : 'Reciente']])); const tasks = panel('Mantenimiento y cambios', 'Registra una intervención con responsable, fecha y evidencia.'); tasks.append(button('Registrar mantenimiento', () => ticketForm({ kind: 'TASK', title: 'Mantenimiento de servicio', reference: 'release:' + (data.release?.api || 'sin-version') }), 'btn'), button('Consultar cronología', () => navigate('atencion')), node('p', 'notice', 'El panel no ejecuta despliegues, reinicios ni restauraciones productivas. Las tareas registran su seguimiento y no sustituyen las herramientas de despliegue.')); view.replaceChildren(p, tasks)
  }
  async function reports() {
    const p = panel('Informes y exportaciones', 'Las descargas usan los filtros y las columnas visibles. Cada exportación queda registrada en el historial.'), rows = [['Visitas', 'Tráfico del sitio público de Dojirapp', 'visitas'], ['Cuentas', 'Exportar la página filtrada de cuentas operativas', 'usuarios'], ['Sedes', 'Sedes, estilo, organización y cantidad de integrantes', 'sedes'], ['Comisiones', 'Pagos reales del período seleccionado', 'finanzas'], ['Atención', 'Página filtrada de incidencias, soporte y tareas', 'atencion'], ['Disponibilidad', 'Resultados de los servicios de las últimas 24 horas', 'monitoreo']]
    p.append(table(['Informe', 'Alcance', 'Abrir'], rows.map(([name, desc, tab]) => [name, desc, button('Abrir módulo', () => navigate(tab))])))
    p.append(button('Exportar disponibilidad', safe(async () => { const data = await ops.monitor(); await csv('monitor', ['Servicio', 'Estado', 'Muestras 24h', 'Sondeos sin respuesta HTTP 24h', 'Disponibilidad observada % 24h', 'Tiempo medio ms 24h', 'Última muestra'], data.services.map(s => [s.name, serviceState(s), s.samples, s.noResponse, s.uptime, s.meanMs, s.last ? new Date(s.last.at).toISOString() : ''])) }))); view.replaceChildren(p)
  }
  async function traffic() {
    const navigation = getNavigation()
    const days = params().get('dias') === '30' ? '30' : '7'
    const data = await ops.telemetry()
    if (navigation !== getNavigation()) return
    const report = data.traffic, period = report?.periods?.[days]
    const p = panel('Visitas al sitio público', 'Cuenta las cargas de páginas públicas que llegan al servidor. Una visita agrupa cargas del mismo navegador hasta que pasan 30 minutos sin actividad.')
    const filter = select('dias', [['7', 'Últimos 7 días'], ['30', 'Últimos 30 días']], days)
    filter.addEventListener('change', () => navigate('visitas', { dias: filter.value }))
    const toolbar = node('div', 'view-toolbar')
    toolbar.append(button('Volver a informes', () => navigate('informes')), field('Período', filter), reload(traffic))
    p.append(toolbar)
    if (period) {
      const asNumber = value => new Intl.NumberFormat('es-CL').format(value)
      const collected = Date.parse(report.generatedAt)
      p.append(node('p', 'muted', `Última recopilación · ${date(report.generatedAt)}`))
      if (data.stale || Date.now() - collected > 75 * 60000) {
        p.append(node('p', 'notice', 'La recopilación está atrasada. Se muestra el último recuento disponible.'))
      }
      if (Date.parse(report.availableSince) > collected - Number(days) * 24 * HOUR) {
        p.append(node('p', 'notice', `Período parcial. Hay registros disponibles desde el ${date(report.availableSince)}.`))
      }
      p.append(details([['Visitas estimadas', asNumber(period.visits)], ['Páginas vistas', asNumber(period.pageViews)]]))
      p.append(node('h4', '', 'Páginas más vistas'), period.pages.length
        ? table(['Página', 'Vistas'], period.pages.map(row => [row.name, asNumber(row.views)]))
        : empty('No se registraron cargas de páginas públicas en este período.'))
      p.append(node('p', 'muted', 'Fuente: registros del servidor. Se filtran robots conocidos. El recuento se limita a cargas registradas por el servidor, por lo que puede omitir navegaciones dentro de la aplicación.'))
    } else p.append(empty('La recopilación de visitas aún no tiene datos disponibles.'))
    view.replaceChildren(p)
  }
  async function contents() {
    await loadBase(); const base = cache(), p = panel('Contenidos de Dojirapp', 'Material de las sedes; los portales de noticias de OIKKA e Isshin conservan sus paneles con acceso SSO.'), records = await ops.contents(), search = input('search', 'q'), results = node('div'); search.placeholder = 'Buscar título, tipo o sede'; search.setAttribute('aria-label', 'Buscar contenidos'); p.append(search, results)
    const render = () => { const q = search.value.toLowerCase(), filtered = records.filter(r => `${r.title} ${r.type} ${r.dojo?.name}`.toLowerCase().includes(q)); results.replaceChildren(filtered.length ? table(['Título', 'Tipo', 'Sede / alcance', 'Visibilidad'], filtered.map(r => [r.title, r.type, r.dojo?.name || 'Catálogo compartido', r.staffOnly ? 'Equipo' : 'Según grado y permisos'])) : empty('No hay contenidos para esta búsqueda.')) }; search.addEventListener('input', render); render()
    const create = panel('Agregar material'), form = node('form', 'form'), dojo = select('dojoId', [['', 'Selecciona una sede'], ...base.dojos.map(d => [d.id, d.name])]), type = select('type', [['TEXT', 'Texto'], ['LINK', 'Enlace'], ['VIDEO', 'Video'], ['PDF', 'PDF']], 'TEXT'), title = input('text', 'title'), url = input('url', 'url'), body = input('textarea', 'body'), staff = input('checkbox', 'staffOnly'); title.required = dojo.required = true
    form.append(field('Sede', dojo), field('Tipo', type), field('Título', title), field('URL · PDF, enlace o video', url), field('Texto', body), field('Solo equipo docente', staff)); const submit = node('button', 'btn', 'Crear material'); submit.type = 'submit'; form.append(submit)
    form.addEventListener('submit', e => { e.preventDefault(); void run(async () => { if (!dojo.value) throw Error('Selecciona una sede'); if (type.value !== 'TEXT' && !url.value) throw Error('Ingresa una URL válida'); if (url.value && !/^https?:\/\//i.test(url.value)) throw Error('Usa una URL HTTP o HTTPS'); await ops.createContent(dojo.value, { type: type.value, title: title.value.trim(), body: body.value || undefined, url: url.value || undefined, staffOnly: staff.checked }); await contents(); flash('Material creado') }) }); create.append(form); view.replaceChildren(p, create)
  }
  async function userRecord(user) {
    return drawer('Ficha de cuenta', async () => {
      const r = await ops.registryUser(user.id), body = node('div', 'stack'); body.append(node('h3', '', r.name), details([['Correo', r.email], ['Perfil', ROLE[r.role] || r.role], ['Identificador', r.id], ['Creación', date(r.createdAt)], ['MFA', r.mfaEnabled ? 'Activado' : 'No activado'], ['Asistencias registradas', r._count?.attendances ?? 0], ['Materiales creados', r._count?.contentsCreated ?? 0]]))
      body.append(node('h3', '', 'Sedes y grados'), r.dojoMemberships.length ? table(['Sede', 'Rol', 'Grado'], r.dojoMemberships.map(m => [m.dojo?.name, ROLE[m.role] || m.role, r.studentGrades.find(g => g.dojoId === m.dojoId)?.grade?.name || 'No aplica / sin grado'])) : empty('Esta cuenta no tiene sedes asignadas.'))
      body.append(button('Registrar seguimiento', () => ticketForm({ kind: 'SUPPORT', title: 'Seguimiento de cuenta', reference: r.id }))); return body
    })
  }
  async function dojoRecord(r) {
    return drawer('Ficha de sede', async () => {
      const body = node('div', 'stack'); body.append(node('h3', '', r.name), details([['Identificador', r.id], ['Slug', r.slug], ['Estilo', r.style?.name], ['Organización', r.organization?.name], ['Plan', r.subscription?.plan?.name], ['Integrantes', r._count?.memberships ?? 0], ['Entorno demo del sistema', r.slug === 'demo-kaizen' ? 'Sí' : 'No']]), button('Registrar seguimiento', () => ticketForm({ kind: 'SUPPORT', title: 'Seguimiento de sede', reference: r.id }))); return body
    })
  }
  async function privacyRecord(r) {
    return drawer('Seguimiento de privacidad', async () => {
      const annotations = await ops.annotations(), body = node('div', 'stack'); body.append(details([['Solicitante', r.name], ['Referencia', r.id], ['Tipo', r.kind], ['Estado', r.status], ['Creación', date(r.createdAt)], ['Detalle', r.detail]]), annotationForm('privacy:' + r.id, annotations.find(a => a.resource === 'privacy:' + r.id)), button('Crear tarea con plazo', () => ticketForm({ kind: 'PRIVACY', title: 'Atender solicitud de privacidad', reference: r.id }))); return body
    })
  }
  function modules() {
    const p = panel('Todas las funciones', 'Abre cualquier módulo desde aquí. El menú lateral también permite recorrerlos.'), search = input('search', 'moduleSearch'), grid = node('div', 'module-directory'); search.placeholder = 'Buscar una función'; search.setAttribute('aria-label', 'Buscar una función'); p.append(search, grid)
    const render = () => { grid.replaceChildren(); for (const s of sections.filter(s => !['modulos', 'buscar'].includes(s.id) && normalize(`${s.label} ${s.group}`).includes(normalize(search.value)))) { const b = button('', () => navigate(s.id), 'module-link'); b.append(node('small', 'muted', s.group), node('strong', '', s.label), node('span', 'muted', 'Abrir →')); grid.append(b) } }; search.addEventListener('input', render); render(); view.replaceChildren(p)
  }
  async function search() {
    const query = typeof history.state?.query === 'string' ? history.state.query.trim().slice(0, 120) : ''
    if (!query) { view.replaceChildren(empty('Escribe una búsqueda en la barra superior.')); return }
    const navigation = getNavigation()
    const [accounts, schools] = await Promise.allSettled([ops.registryUsers({ q: query, page: 1, pageSize: 5 }), ops.dojos()])
    if (navigation !== getNavigation()) return
    const matches = value => normalize(value).includes(normalize(query))
    const headings = node('div', 'view-toolbar'); headings.append(node('p', 'muted', `Búsqueda · ${query}`), reload(search))
    const screenPanel = panel('Pantallas'), schoolPanel = panel('Sedes'), accountsPanel = panel('Cuentas')
    const results = (target, entries) => {
      const list = node('div', 'search-results')
      for (const [title, context, open] of entries) {
        const item = button('', open, 'module-link')
        item.append(node('strong', '', title), node('small', 'muted', context))
        list.append(item)
      }
      target.append(entries.length ? list : empty('Sin coincidencias.'))
    }
    results(screenPanel, sections.filter(s => !['modulos', 'buscar'].includes(s.id) && matches(`${s.label} ${s.group}`)).slice(0, 6).map(s => [s.label, s.group, () => navigate(s.id)]))
    if (schools.status === 'fulfilled') {
      results(schoolPanel, schools.value.filter(s => matches(`${s.name} ${s.slug || ''} ${s.organization?.name || ''}`)).slice(0, 5).map(s => [s.name, s.organization?.name || s.style?.name || 'Sede', () => void dojoRecord(s)]))
    } else schoolPanel.append(empty('No se pudieron consultar las sedes.'))
    if (accounts.status === 'fulfilled') {
      results(accountsPanel, accounts.value.items.map(a => [a.name, a.email, () => void userRecord(a)]))
      if (accounts.value.total > accounts.value.items.length) accountsPanel.append(button('Ver todas las coincidencias', () => navigate('usuarios', { q: query })))
    } else accountsPanel.append(empty('No se pudieron consultar las cuentas.'))
    view.replaceChildren(headings, screenPanel, schoolPanel, accountsPanel)
  }
  async function permissions() {
    const navigation = getNavigation(), pending = params().get('estado') === 'pendiente'
    const [catalog, grants, people, dojos, organizations, alerts] = await Promise.all([ops.accessCatalog(), ops.accessGrants({ pending }), ops.registryUsers({ page: 1, pageSize: 50 }), ops.dojos(), ops.organizations(), ops.accessAlerts()])
    if (navigation !== getNavigation()) return
    const p = panel('Permisos adicionales por ámbito', 'Los checks conceden solo las capacidades seleccionadas. Los accesos sensibles requieren aprobación de otro administrador. No sustituyen los permisos propios de un sensei en su dojo ni conceden acceso al mantenedor.'), form = node('form', 'form'), user = select('userId', [['', 'Selecciona una cuenta'], ...people.items.filter(u => u.role !== 'ADMIN').map(u => [u.id, u.name + ' · ' + u.email])]), profile = select('profile', Object.entries(catalog.profiles).map(([id,p]) => [id,p.name]), 'DIRECTOR'), scope = select('scope', [['', 'Selecciona el ámbito'], ...organizations.map(o => ['org:' + o.id, 'Organización · ' + o.name]), ...dojos.map(d => ['dojo:' + d.id, 'Dojo · ' + d.name])]), expires = input('datetime-local', 'expires'), reason = input('textarea', 'reason'), search = input('search', 'personSearch'), checks = node('fieldset', 'permission-checks')
    user.required = scope.required = true; reason.required = true; reason.minLength = 5; reason.maxLength = 300; search.placeholder = 'Buscar cuenta en toda la base'; search.setAttribute('aria-label', 'Buscar cuenta para permisos')
    checks.append(node('legend', '', 'Acciones permitidas'))
    const controls = catalog.permissions.map(p => { const c = input('checkbox', p.id); checks.append(field(p.label + (p.sensitive ? ' · segunda aprobación' : ''), c)); return { ...p, control: c } })
    for (const item of controls) item.control.addEventListener('change', () => {
      if(item.control.checked) for(const required of item.requires || []) { const c=controls.find(p=>p.id===required);if(c)c.control.checked=true }
      else {let changed=true;while(changed){changed=false;for(const other of controls)if(other.control.checked&&(other.requires||[]).some(id=>!controls.find(p=>p.id===id)?.control.checked)){other.control.checked=false;changed=true}}}
    })
    const preset = () => { const values = catalog.profiles[profile.value].permissions; controls.forEach(p => { p.control.checked = values.includes(p.id) }) }; profile.addEventListener('change', preset); preset()
    let generation = 0, timer
    search.addEventListener('input', () => { const current = ++generation; clearTimeout(timer); timer = setTimeout(async () => { try { const rows = await ops.registryUsers({ q: search.value.trim(), page: 1, pageSize: 50 }); if (current !== generation || !p.isConnected) return; user.replaceChildren(); const empty = node('option', '', 'Selecciona una cuenta'); empty.value = ''; user.append(empty); for (const u of rows.items.filter(u => u.role !== 'ADMIN')) { const o = node('option', '', u.name + ' · ' + u.email); o.value = u.id; user.append(o) } } catch (e) { onError(e) } }, 250) })
    const exam = select('examCallId',[['','Todas las convocatorias del ámbito']]);let scopeGeneration=0;
    scope.addEventListener('change',()=>{const current=++scopeGeneration;exam.replaceChildren();const all=node('option','','Todas las convocatorias del ámbito');all.value='';exam.append(all);if(!scope.value.startsWith('dojo:'))return;void ops.accessExamCalls(scope.value.slice(5)).then(rows=>{if(current!==scopeGeneration||!p.isConnected)return;for(const row of rows){const o=node('option','',row.user.name+' · '+(row.targetGrade?.name||'Examen'));o.value=row.id;exam.append(o)}}).catch(onError)});
    form.append(field('Buscar cuenta', search), field('Cuenta', user), field('Perfil de referencia', profile), field('Ámbito', scope), field('Convocatoria específica · solo ámbito dojo; requiere vencimiento', exam), checks, field('Vence · hora del dispositivo; vacío = sin vencimiento', expires), field('Motivo de la asignación', reason), node('p', 'notice', 'Quedan excluidos: ' + catalog.excludes.join(', ') + '. No se cambia el rol global ni se crea una membresía docente.'))
    const submit = node('button', 'btn', 'Solicitar asignación'); submit.type = 'submit'; form.append(submit)
    form.addEventListener('submit', e => { e.preventDefault(); void run(async () => { const selected = controls.filter(c => c.control.checked).map(c => c.id); if (!selected.length) throw Error('Selecciona al menos un permiso'); if (!window.confirm('¿Guardar esta solicitud de permisos? Los accesos sensibles necesitan la aprobación de otro administrador.')) return; const [kind,id] = scope.value.split(':'); await ops.createAccessGrant({ userId: user.value, profile: profile.value, permissions: selected, ...(kind === 'org' ? { organizationId: id } : { dojoId: id }), ...(expires.value ? { expiresAt: new Date(expires.value).toISOString() } : {}), reason: reason.value.trim(), ...(exam.value?{examCallId:exam.value}:{}) }); await permissions(); flash('Solicitud guardada y auditada. Si es sensible, falta una segunda aprobación.') }) })
    const simulate = panel('Comprobar permisos efectivos', 'La comprobación consulta el servidor; no guarda cambios ni concede permisos.'), target = select('dojoId', [['', 'Selecciona un dojo'], ...dojos.map(d => [d.id, d.name])]), outcome = node('div')
    simulate.append(field('Dojo para comprobar con la cuenta seleccionada', target), button('Comprobar', safe(async () => { if (!target.value || !user.value) throw Error('Selecciona cuenta y dojo'); const result = await ops.accessCheck(user.value, target.value); outcome.replaceChildren(table(['Acción', 'Permitida'], catalog.permissions.map(p => [p.label, result.permissions[p.id] ? 'Sí' : 'No'])), node('p', 'notice', result.explanation)) })), outcome)
    const list = panel('Asignaciones, aprobaciones y revocaciones', 'Últimas 200 asignaciones. El solicitante no puede aprobar su propia solicitud. Una solicitud pendiente no concede acceso.')
    const filter = select('grantStatus', [['', 'Todas las asignaciones'], ['pendiente', 'Pendientes vigentes']], pending ? 'pendiente' : '')
    filter.addEventListener('change', () => navigate('permisos', filter.value ? { estado: filter.value } : {}))
    list.append(field('Estado', filter))
    function grantActions(g){const wrap=node('div','actions');wrap.append(node('p','muted','Solicitante: '+g.createdById+' · Motivo: '+g.reason));if(g.approvalStatus==='PENDING'){
      for(const [decision,label] of [['approve','Aprobar'],['reject','Rechazar']]){const b=button(label,safe(async()=>{const reason=window.prompt('Motivo de la decisión (mínimo 5 caracteres)');if(reason===null)return;if(reason.trim().length<5)throw Error('Explica la decisión');await ops.decideAccessGrant(g.id,decision,reason.trim());await permissions();flash('Decisión registrada')}));if(decision==='approve'&&g.createdById===readSession()?.id){b.disabled=true;b.title='Debe aprobar otro administrador'}wrap.append(b)}
    }wrap.append(button('Revocar',safe(async()=>{if(!window.confirm('¿Revocar esta asignación?'))return;await ops.revokeAccessGrant(g.id);await permissions();flash('Asignación revocada')})));if(g.examCallId)wrap.append(node('small','muted','Convocatoria '+g.examCallId));return wrap}
    const securityAlerts=panel('Alertas de acceso', 'Cinco denegaciones de una misma cuenta, ruta y dojo en una ventana fija de diez minutos generan una alerta. Se conserva el historial aunque se reconozca la alerta.');
    securityAlerts.append(alerts.length?table(['Fecha','Cuenta / ámbito','Ruta','Denegaciones','Estado','Acción'],alerts.map(a=>[date(a.createdAt),a.actorId+' · '+(a.dojoId||'Cuenta'),a.route,a.count,a.state==='OPEN'?'Abierta':'Reconocida',a.state==='OPEN'?button('Reconocer',safe(async()=>{await ops.acknowledgeAccessAlert(a.id);await permissions();flash('Alerta reconocida')})):'—'])):empty('Sin alertas registradas.'));
    const listed = pending ? grants.filter(g => g.approvalStatus === 'PENDING' && !g.revokedAt && (!g.expiresAt || Date.parse(g.expiresAt) > Date.now())) : grants
    list.append(listed.length ? table(['Cuenta', 'Perfil / ámbito', 'Acciones', 'Vence', 'Estado', 'Acción'], listed.map(g => [g.user.name+' · '+g.user.email, (catalog.profiles[g.profile]?.name || g.profile) + ' · ' + (g.organization?.name || g.dojo?.name), g.permissions.map(id => catalog.permissions.find(p => p.id === id)?.label || id).join(' · '), date(g.expiresAt), g.revokedAt ? 'Revocada' : g.approvalStatus === 'PENDING' ? 'Pendiente de segunda aprobación' : g.approvalStatus === 'REJECTED' ? 'Rechazada' : g.expiresAt && Date.parse(g.expiresAt) <= Date.now() ? 'Vencida' : 'Activa', g.revokedAt ? '—' : grantActions(g)])) : empty(pending ? 'Sin solicitudes pendientes vigentes.' : 'Todavía no hay asignaciones adicionales.'))
    p.append(node('p', 'notice', 'Las asignaciones se suman. Para quitar una acción, revoca la asignación que la concede. Crear otra con menos checks no retira los permisos anteriores.'), form)
    view.replaceChildren(...(pending ? [list, p, simulate, securityAlerts] : [p, simulate, list, securityAlerts]))
  }
  async function applicationAudit() {
    const p = panel('Auditoría de Dojirapp y permisos', 'Decisiones de acceso, cambios de dominio y diario HTTP de escrituras autenticadas y lecturas sensibles. Un registro pendiente no confirma éxito.'), results = node('div'), more = button('Cargar anteriores', safe(() => load(true))); let items = [], next, generation = 0
    p.append(results, more); view.replaceChildren(auditNav('auditoria'), p)
    async function load(append = false) { const current = ++generation, response = await ops.accessAudit(append && next ? { before: next } : {}); if (current !== generation || !p.isConnected) return; items = append ? [...items,...response.items] : response.items; next = response.next; more.hidden = !next; results.replaceChildren(items.length ? table(['Fecha · Chile', 'Origen', 'Actor / referencia', 'Acción', 'Ámbito / recurso'], items.map(e => [date(e.createdAt),e.source,e.actorId,e.action,e.scope || `${e.dojoId} · ${e.entity}`])) : empty('No hay eventos registrados en estas fuentes.')) }
    await load()
  }
  return { modules, search, permissions, applicationAudit, overview, monitor, errors, tickets, oikkaAffiliations, backups, finance, security, quality, integrations, releases, reports, traffic, contents, userRecord, dojoRecord, privacyRecord, annotationForm, exportButton, close }
}
