import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
const require = createRequire(new URL('../../frontend/package.json', import.meta.url))
const { JSDOM } = require('jsdom')
const tick = () => new Promise(resolve => setImmediate(resolve))

async function setup(t, overrides = {}, path = '/app') {
  const html = await readFile(new URL('../mantenedor/index.html', import.meta.url), 'utf8')
  const dom = new JSDOM(html, { url: 'https://mantenedor.dojirapp.cl' + path, runScripts: 'outside-only', pretendToBeVisual: true })
  t.after(() => dom.window.close())
  const w = dom.window
  w.HTMLElement.prototype.scrollIntoView = () => {}
  if (w.HTMLDialogElement) { w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }; w.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') } }
  w.confirm = () => true
  w.setInterval = () => 0
  const users = [{ id: 'admin', name: 'Admin Test', email: 'admin@test.cl', role: 'ADMIN' }, { id: 'guardian', name: 'Apoderado Test', email: 'guardian@test.cl', role: 'GUARDIAN' }]
  const ops = {
    oikkaAffiliationSummary: async () => ({ NEW: 0, IN_REVIEW: 0, FORWARDED: 0, CLOSED: 0 }),
    oikkaAffiliations: async () => ({ items: [] }),
    accessCatalog: async () => ({ profiles: { DIRECTOR: { name: "Director", permissions: ["dojo.directory.read", "exam.board.read", "exam.result.write"] } }, permissions: [{ id: "dojo.directory.read", label: "Ver directorio", requires:[] }, { id: "exam.board.read", label: "Ver mesa",requires:["dojo.directory.read"] }, { id: "exam.result.write", label: "Evaluar",requires:["dojo.directory.read","exam.board.read"],sensitive:true }], excludes: ["Caja"] }),
    accessAlerts: async () => [], accessExamCalls:async()=>[],
    accessGrants: async () => [], accessAudit: async () => ({ items: [], next: null }),
    registryUsers: async ({ page = 1, pageSize = 10, q = '', role } = {}) => { const values = await ops.users(); const rows = values.filter(u => (!q || `${u.name} ${u.email}`.toLowerCase().includes(q.toLowerCase())) && (!role || u.role === role)); return { items: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length, page, pageSize } },
    registryUser: async id => ({ ...(await ops.users()).find(u => u.id === id), dojoMemberships: [], studentGrades: [], mfaEnabled: false, _count: {} }),
    registrySummary: async () => ({ users: 2, dojos: 1, unassigned: 1, adminsWithoutMfa: 1, unresolvedErrors: 0, privacy: 0, schools: [] }),
    monitor: async () => ({ services: [], generatedAt: new Date().toISOString() }),
    operationSummary: async () => ({ tickets: { open: 0, overdue: 0 }, monitor: { services: [] } }),
    telemetry: async () => ({ available: false, stale: true }),
    tickets: async () => ({ items: [], total: 0, page: 1, pageSize: 30 }),
    sessions: async () => ({ items: [], scope: 'Sesiones del mantenedor' }),
    annotations: async () => [], errors: async () => [],
    finance: async () => ({ items: [], summary: { expected: 0, charged: 0, returned: 0, unconfirmed: 0 } }),
    contents: async () => [],
    history: async () => ({ items: [], next: null }),
    users: async () => users,
    dojos: async () => [{ id: 'dojo', name: 'Sede Test', styleId: 'style' }],
    styles: async () => [{ id: 'style', name: 'Estilo Test' }],
    organizations: async () => [], meta: async () => ({ appProfiles: [], dojoProfiles: [] }),
    grades: async () => [{ id: 'grade', name: 'Inicial', order: 1 }],
    plans: async () => [], billingDojos: async () => [], inquiries: async () => [], privacyRequests: async () => [],
    paymentFee: async () => ({ feePercent: 0 }),
    ...overrides,
  }
  w.__ops = ops
  let source = await readFile(new URL('../mantenedor/ops.js', import.meta.url), 'utf8')
  source = source.replace(/^import .*\n/gm, '')
  const bootstrap = `const ops = window.__ops; const readSession = () => ({email:'admin@test.cl',name:'Admin Test',role:'ADMIN'}); const loadSession=async()=>readSession();const clearTokens=()=>{}; const logout=async()=>{}; const setViewSignal=()=>{};const mountSites=()=>async()=>{};`
  const workspace = (await readFile(new URL('../mantenedor/workspace.js', import.meta.url), 'utf8')).replace('export function createWorkspace', 'function createWorkspace')
  await w.eval(`(async()=>{ ${bootstrap}\nconst createWorkspace=(()=>{${workspace};return createWorkspace})();\n${source}\n})()`)
  const clickTab = async label => {
    const navLabel = ['Auditoría de la aplicación', 'Historial'].includes(label) ? 'Auditoría' : label
    const button = label === 'Todas las funciones' ? w.document.querySelector('#module-launcher') : [...w.document.querySelectorAll('#nav button')].find(button => button.textContent === navLabel)
    const area = button.closest('details')
    if (area && !area.open) area.querySelector('summary').click()
    button.click()
    await tick(); await tick()
    if (label === 'Historial') w.document.querySelector('.section-tabs a[href$="tab=historial"]').click()
    await tick(); await tick()
  }
  return { w, ops, clickTab, doc: w.document }
}

test('all operations center sections render and navigation preserves the URL', async t => {
  const f = await setup(t)
  assert.deepEqual([...f.doc.querySelectorAll('#nav > .nav-area > summary')].map(item => item.textContent), ['Operación', 'Personas y sedes', 'Acceso y auditoría', 'Finanzas', 'Sitios y contenidos'])
  assert.equal(f.doc.querySelectorAll('#nav details[open]').length, 0)
  for (const label of ['Inicio', 'Afiliaciones OIKKA', 'Todas las funciones', 'Permisos y alcances', 'Auditoría de la aplicación', 'Atención', 'Monitoreo', 'Errores', 'Respaldos', 'Usuarios', 'Perfiles', 'Sedes', 'Estilos y grados', 'Planes', 'Pagos y comisiones', 'Privacidad', 'Historial', 'Sitios', 'Calidad de datos', 'Seguridad', 'Integraciones', 'Versiones', 'Informes', 'Contenidos']) {
    await f.clickTab(label)
    assert.equal(f.doc.querySelector('#section-title').textContent, label)
    assert.ok(f.doc.querySelector('#view').children.length > 0)
    assert.equal(f.doc.querySelector('.error-state'), null, label)
    assert.ok(f.w.location.search.includes('tab='))
  }
})

test('old history links open the correct audit source and its navigation area', async t => {
  const f = await setup(t, {}, '/app?tab=historial')
  await tick()
  assert.equal(f.doc.querySelector('#nav details[open] summary').textContent, 'Acceso y auditoría')
  assert.equal(f.doc.querySelector('.section-tabs a[aria-current]').textContent, 'Mantenedor y portales')
  f.doc.querySelector('.section-tabs a[href$="tab=auditoria"]').click()
  await tick()
  assert.equal(f.w.location.search, '?tab=auditoria')
  assert.equal(f.doc.querySelector('.section-tabs a[aria-current]').textContent, 'Dojirapp y permisos')
})

test('billing shows editable prices and saves the commission in hundredths of a percent', async t => {
  const edits = []
  const f = await setup(t, {
    plans: async () => [
      { slug: 'dojo', name: 'Hajime', priceCents: 0, maxActiveStudents: 10, priceEditable: false },
      { slug: 'honbu', name: 'Honbu', priceCents: 32900, maxActiveStudents: 100, priceEditable: true },
    ],
    updatePlanPrice: async (slug, priceCents) => { edits.push([slug, priceCents]); return { priceCents } },
    updatePaymentFee: async feeBasisPoints => { edits.push(feeBasisPoints); return { feePercent: feeBasisPoints / 100 } },
  })
  await f.clickTab('Planes')
  const [price, commission] = f.doc.querySelectorAll('#view input[type="number"]')
  assert.equal(price.value, '32900')
  assert.equal(commission.value, '0')
  price.value = '31900'
  price.form.requestSubmit(price.form.querySelector('button'))
  await tick()
  commission.value = '1.25'
  commission.form.requestSubmit(commission.form.querySelector('button'))
  await tick()
  assert.deepEqual(edits, [['honbu', 31900], 125])
  assert.equal(f.doc.querySelector('#flash').textContent, 'Valor actualizado')
})

test('reports links to public traffic and switches between seven and thirty days', async t => {
  const f = await setup(t, {
    telemetry: async () => ({ traffic: {
      generatedAt: new Date().toISOString(),
      availableSince: new Date(Date.now() - 15 * 86400000).toISOString(),
      periods: {
        7: { visits: 31, pageViews: 44, pages: [{ name: 'Inicio', views: 25 }] },
        30: { visits: 61, pageViews: 88, pages: [{ name: 'Planes', views: 50 }] },
      },
    } }),
  })
  await f.clickTab('Informes')
  const row = [...f.doc.querySelectorAll('#view tr')].find(tr => tr.textContent.includes('Visitas'))
  row.querySelector('button').click()
  await tick()
  assert.equal(f.w.location.search, '?tab=visitas')
  assert.match(f.doc.querySelector('#view').textContent, /Visitas estimadas31Páginas vistas44/)
  assert.match(f.doc.querySelector('#view tbody').textContent, /Inicio25/)
  const period = f.doc.querySelector('select[name="dias"]')
  period.value = '30'
  period.dispatchEvent(new f.w.Event('change'))
  await tick()
  assert.equal(f.w.location.search, '?tab=visitas&dias=30')
  assert.match(f.doc.querySelector('#view').textContent, /Período parcial/)
  assert.match(f.doc.querySelector('#view tbody').textContent, /Planes50/)
})

test('home puts urgent items before totals and opens the exact filtered workflows', async t => {
  const now = new Date().toISOString(), nextAt = new Date(Date.now() + 86400000).toISOString(), ticketCalls = [], grantCalls = []
  const events = [{ status: 'SUCCESS', at: now }]
  const service = { id: 'api', name: 'API de Dojirapp', state: 'DOWN', recent: [] }
  const f = await setup(t, {
    registrySummary: async () => ({ users: 2, dojos: 1, pendingApprovals: 1, unresolvedErrors: 1 }),
    operationSummary: async () => ({ tickets: { open: 2, overdue: 1 }, monitor: { services: [service] } }),
    monitor: async () => ({ generatedAt: now, services: [service, { id: 'web', name: 'Sitio web', state: 'UP', recent: [] }] }),
    telemetry: async () => ({ available: true, generatedAt: now, backup: { scheduled: true, files: [{ at: now }], events }, restore: { scheduled: true, events }, fullRecovery: { scheduled: true, nextAt, backup: events, restore: [...events, { status: 'FAILED', at: now }] } }),
    tickets: async params => { ticketCalls.push(params); return { items: [], total: 0, pageSize: 30 } },
    accessGrants: async options => { grantCalls.push(options); return [] },
  })
  await tick()
  const alerts = () => [...f.doc.querySelectorAll('.attention-item')]
  assert.equal(f.doc.querySelector('#view').children[1].className, 'dashboard-columns')
  assert.match(alerts()[0].textContent, /Urgente.*API de Dojirapp/)
  assert.match(alerts()[1].textContent, /Urgente.*Ensayo completo/)
  const filter = f.doc.querySelector('[name="attentionPriority"]')
  filter.value = '0'; filter.dispatchEvent(new f.w.Event('change'))
  assert.equal(alerts().length, 2)
  alerts()[0].click(); await tick()
  assert.equal(f.doc.querySelector('[name="service"]').value, 'api')
  assert.doesNotMatch(f.doc.querySelector('.monitor-grid').textContent, /Sitio web/)
  await f.clickTab('Inicio')
  alerts()[1].click(); await tick()
  assert.equal(f.doc.querySelector('[name="backupType"]').value, 'completo')
  assert.equal(f.doc.querySelectorAll('.recovery-grid > .panel').length, 1)
  assert.match(f.doc.querySelector('.recovery-grid').textContent, /Ensayo completo.*Falló.*Último éxito.*Próxima ejecución/)
  assert.doesNotMatch(f.doc.querySelector('.recovery-grid').textContent, /Sin fecha confirmada/)
  await f.clickTab('Inicio')
  alerts().find(item => item.textContent.includes('1 registro de atención vencido')).click(); await tick()
  assert.equal(ticketCalls.at(-1).overdue, '1')
  await f.clickTab('Inicio')
  alerts().find(item => item.textContent.includes('1 solicitud pendiente de decisión')).click(); await tick()
  assert.equal(grantCalls.at(-1).pending, true)
  assert.match(f.doc.querySelector('#view').firstElementChild.textContent, /Asignaciones, aprobaciones y revocaciones/)
})

test('public probes without an HTTP response appear as a diagnostic in Inicio and Monitoreo', async t => {
  const now = new Date().toISOString()
  const service = { id: 'public-dojirapp', name: 'Dojirapp · sitio público', public: true, state: 'UNVERIFIED', noResponse: 3, recent: [{ at: now, ok: 0, status: 0, ms: 25 }] }
  const f = await setup(t, {
    operationSummary: async () => ({ tickets: {}, monitor: { services: [service] } }),
    monitor: async () => ({ generatedAt: now, services: [service] }),
  })
  await tick()
  const alert = [...f.doc.querySelectorAll('.attention-item')].find(item => item.textContent.includes(service.name))
  assert.match(alert.textContent, /Para revisar.*Sondeo sin respuesta desde el VPS/)
  assert.doesNotMatch(f.doc.querySelector('#view').textContent, /Caída confirmada/)
  alert.click(); await tick()
  const grid = f.doc.querySelector('.monitor-grid')
  assert.match(grid.textContent, /Sin muestras concluyentes.*Sondeos sin respuesta HTTP/)
  assert.match(grid.querySelector('.check-unverified').title, /Sin respuesta HTTP/)
})

test('backup view handles legacy telemetry without certifying the complete copy', async t => {
  const now = new Date().toISOString(), events = [{ at: now, status: 'SUCCESS' }]
  const f = await setup(t, { telemetry: async () => ({ available: true, generatedAt: now, backup: { files: [], events }, restore: { events } }) }, '/app?tab=respaldos')
  await tick()
  const [sql, full] = f.doc.querySelectorAll('.recovery-grid > .panel')
  assert.match(sql.textContent, /SQL diario.*Correcto/)
  assert.match(full.textContent, /Copia completa.*Sin evidencia/)
  assert.equal(full.querySelector('.state-SUCCESS'), null)
})

test('global search finds screens, schools and accounts and opens a matching record', async t => {
  const f = await setup(t, {
    users: async () => [{ id: 'admin', name: 'Acceso Sedes', email: 'admin@test.cl', role: 'ADMIN' }],
    dojos: async () => [{ id: 'dojo', name: 'Sedes Norte', slug: 'sedes-norte' }],
  })
  const form = f.doc.querySelector('#global-search')
  form.elements.q.value = 'Sedes'
  form.dispatchEvent(new f.w.Event('submit', { cancelable: true })); await tick()
  assert.equal(f.w.location.search, '?tab=buscar')
  const [screens, schools, accounts] = f.doc.querySelectorAll('#view > .panel')
  assert.match(screens.textContent, /Sedes/)
  assert.match(schools.textContent, /Sedes Norte/)
  assert.match(accounts.textContent, /Acceso Sedes/)
  schools.querySelector('button').click(); await tick()
  assert.match(f.doc.querySelector('dialog[open]').textContent, /Ficha de sede.*Sedes Norte/)
})

test('search empty state, Guardian role and usable initial grade', async t => {
  const f = await setup(t); await f.clickTab('Usuarios')
  const forms = f.doc.querySelectorAll('#view form')
  assert.ok([...forms[0].elements.role.options].some(option => option.value === 'GUARDIAN'))
  assert.equal(forms[0].elements.password.required, true)
  assert.equal(forms[1].querySelector('button').disabled, true)
  forms[1].elements.userId.value = 'guardian'
  forms[1].elements.userId.dispatchEvent(new f.w.Event('change'))
  forms[1].elements.dojoId.value = 'dojo'
  forms[1].elements.dojoId.dispatchEvent(new f.w.Event('change'))
  await tick(); await tick()
  assert.equal(forms[1].elements.gradeId.value, 'grade')
  assert.equal(forms[1].querySelector('button').disabled, false)
  const search = f.doc.querySelector('.search')
  search.value = 'does-not-exist'; search.dispatchEvent(new f.w.Event('input'))
  await new Promise(resolve => setTimeout(resolve, 300))
  assert.ok(f.doc.querySelector('.empty-state'))
  assert.match(f.doc.querySelector('#account-results').textContent, /0 cuentas/)
})

test('failed section requests display retry instead of blank UI', async t => {
  const f = await setup(t, { users: async () => { throw Error('Conexión temporalmente no disponible') } })
  await f.clickTab('Usuarios')
  assert.match(f.doc.querySelector('.error-state').textContent, /Volver a intentar/)
  assert.match(f.doc.querySelector('.error-state').textContent, /Conexión/)
})

test('duplicate submits create only one request and buttons recover', async t => {
  let calls = 0, finish
  const f = await setup(t, { createUser: () => { calls++; return new Promise(resolve => { finish = resolve }) } })
  await f.clickTab('Usuarios')
  const form = f.doc.querySelector('#view form')
  form.elements.name.value = 'Test'; form.elements.email.value = 'test@example.cl'; form.elements.password.value = 'temporary-test-only'
  form.dispatchEvent(new f.w.Event('submit', { cancelable: true }))
  form.dispatchEvent(new f.w.Event('submit', { cancelable: true }))
  assert.equal(calls, 1)
  assert.equal(f.doc.querySelector('#nav button').disabled, true)
  finish(); await tick(); await tick()
  assert.equal(f.doc.querySelector('#nav button').disabled, false)
})

test('self deletion is blocked without sending delete request', async t => {
  let deletes = 0
  const f = await setup(t, { deleteUser: async () => { deletes++ } }); await f.clickTab('Usuarios')
  const row = f.doc.querySelector('tbody tr')
  ;[...row.querySelectorAll('button')].find(button => button.textContent === 'Borrar').click()
  await tick()
  assert.equal(deletes, 0)
  assert.match(f.doc.querySelector('#flash').textContent, /propia cuenta/)
})

test('existing schools and organizations can be edited through update endpoints', async t => {
  const updates = []
  const f = await setup(t, {
    organizations: async () => [{ id: 'org', name: 'Org Test', slug: 'org-test' }],
    updateDojo: async (id, body) => { updates.push({ type: 'dojo', id, body }) },
    updateOrganization: async (id, body) => { updates.push({ type: 'org', id, body }) },
  })
  await f.clickTab('Sedes')
  let panels = f.doc.querySelectorAll('#view .split > .panel')
  panels[0].querySelector('tbody button').click()
  let form = panels[0].querySelector('form')
  assert.equal(form.elements.id.value, 'dojo')
  form.elements.name.value = 'Sede actualizada'
  form.dispatchEvent(new f.w.Event('submit', { cancelable: true }))
  await tick(); await tick()
  assert.equal(updates[0].type, 'dojo')
  assert.equal(updates[0].body.name, 'Sede actualizada')
  panels = f.doc.querySelectorAll('#view .split > .panel')
  panels[1].querySelector('tbody button').click()
  form = panels[1].querySelector('form')
  assert.equal(form.elements.id.value, 'org')
  form.elements.name.value = 'Org actualizada'
  form.dispatchEvent(new f.w.Event('submit', { cancelable: true }))
  await tick(); await tick()
  assert.equal(updates[1].type, 'org')
})

test('style and grade edits preserve IDs and call update instead of create', async t => {
  const updates = []
  const f = await setup(t, { updateStyle: async (id, body) => updates.push({ type: 'style', id, body }), updateGrade: async (id, body) => updates.push({ type: 'grade', id, body }) })
  await f.clickTab('Estilos y grados')
  ;[...f.doc.querySelectorAll('.chips button')].find(b => b.textContent === 'Editar').click()
  let form = f.doc.querySelector('#view form')
  assert.equal(form.elements.id.value, 'style')
  form.elements.name.value = 'Estilo actualizado'
  form.dispatchEvent(new f.w.Event('submit', { cancelable: true }))
  await tick(); await tick()
  const gradePanel = f.doc.querySelectorAll('#view .split > .panel')[1]
  ;[...gradePanel.querySelectorAll('tbody button')].find(b => b.textContent === 'Editar').click()
  form = gradePanel.querySelector('form')
  assert.equal(form.elements.id.value, 'grade')
  form.elements.order.value = '2'
  form.dispatchEvent(new f.w.Event('submit', { cancelable: true }))
  await tick(); await tick()
  assert.equal(updates[0].id, 'style')
  assert.equal(updates[1].id, 'grade')
  assert.equal(updates[1].body.order, 2)
})

test('pagination shows remaining accounts and searching resets the page', async t => {
  const users = Array.from({ length: 12 }, (_, i) => ({ id: String(i), name: `Persona ${i}`, email: `persona${i}@test.cl`, role: 'STUDENT' }))
  const f = await setup(t, { users: async () => users }); await f.clickTab('Usuarios')
  assert.equal(f.doc.querySelectorAll('.table-wrap tbody tr').length, 10)
  const next = [...f.doc.querySelectorAll('.pager button')].find(b => b.textContent === 'Siguiente')
  next.click()
  await tick(); await tick()
  assert.equal(f.doc.querySelectorAll('.table-wrap tbody tr').length, 2)
  const search = f.doc.querySelector('.search'); search.value = 'persona0@test.cl'; search.dispatchEvent(new f.w.Event('input'))
  await new Promise(resolve => setTimeout(resolve, 300))
  assert.equal(f.doc.querySelectorAll('.table-wrap tbody tr').length, 1)
  assert.equal(f.doc.querySelector('.pager').hidden, true)
})

test('history filters and cursor append work and actor content is rendered as text', async t => {
  const calls = []
  const event = { id: 2, createdAt: '2026-10-22T12:00:00Z', actorName: '<img src=x>', actorEmail: 'qa@test.cl', action: 'Crear', resource: 'Usuarios', outcome: 'SUCCESS' }
  const f = await setup(t, { history: async params => { calls.push(params); return { items: [{ ...event, id: params.before ? 1 : 2 }], next: params.before ? null : 2 } } })
  await f.clickTab('Historial')
  assert.equal(f.doc.querySelectorAll('#view tbody tr').length, 1)
  assert.equal(f.doc.querySelector('#view img'), null)
  ;[...f.doc.querySelectorAll('#view button')].find(b => b.textContent === 'Cargar anteriores').click()
  await tick(); await tick()
  assert.equal(f.doc.querySelectorAll('#view tbody tr').length, 2)
  assert.ok(calls.some(params => params.before === 2))
  const filter = f.doc.querySelector('[name="resource"]')
  filter.value = 'Usuarios'; filter.dispatchEvent(new f.w.Event('change'))
  await tick(); await tick()
  assert.equal(calls.at(-1).resource, 'Usuarios')
  assert.equal(f.doc.querySelectorAll('#view tbody tr').length, 1)
})


test('module launcher exposes every section and academic checks enforce their UI dependencies', async t => {
 const f=await setup(t);f.doc.querySelector('#module-launcher').click();await tick();await tick();assert.equal(f.doc.querySelector('#section-title').textContent,'Todas las funciones');assert.ok(f.doc.querySelectorAll('.module-link').length>=22);await f.clickTab('Permisos y alcances');const directory=f.doc.querySelector('[name="dojo.directory.read"]'),board=f.doc.querySelector('[name="exam.board.read"]'),result=f.doc.querySelector('[name="exam.result.write"]');directory.checked=false;directory.dispatchEvent(new f.w.Event('change'));assert.equal(board.checked,false);assert.equal(result.checked,false);result.checked=true;result.dispatchEvent(new f.w.Event('change'));assert.equal(directory.checked,true);assert.equal(board.checked,true);assert.match(f.doc.querySelector('#view').textContent,/asignaciones se suman/);
})

test('sensitive assignments show pending approval and denial alerts can be acknowledged',async t=>{
 let acknowledged=false,decision;
 const grants=[{id:'pending',user:{name:'Cuenta receptora'},profile:'DIRECTOR',dojo:{name:'Escuela'},permissions:['exam.result.write'],createdById:'someone-else',approvalStatus:'PENDING'}];
 const f=await setup(t,{accessGrants:async()=>grants,accessAlerts:async()=>acknowledged?[]:[{id:'alert',actorId:'actor',route:'/authorization/dojos/:dojoId/management/finance',count:5,state:'OPEN'}],acknowledgeAccessAlert:async()=>{acknowledged=true},decideAccessGrant:async(id,action,reason)=>{decision={id,action,reason};grants[0].approvalStatus='APPROVED'}});
 f.w.prompt=()=> 'Revisión independiente';await f.clickTab('Permisos y alcances');assert.match(f.doc.querySelector('#view').textContent,/Pendiente de segunda aprobación/);
 [...f.doc.querySelectorAll('#view button')].find(b=>b.textContent==='Aprobar').click();await tick();await tick();assert.deepEqual(decision,{id:'pending',action:'approve',reason:'Revisión independiente'});
 [...f.doc.querySelectorAll('#view button')].find(b=>b.textContent==='Reconocer').click();await tick();await tick();assert.equal(acknowledged,true);assert.match(f.doc.querySelector('#view').textContent,/Sin alertas registradas/);
})
