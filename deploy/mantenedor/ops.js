import { clearTokens, logout, ops, readSession, loadSession, setViewSignal } from './api.js?v=14'
import { mountSites } from './sites.js?v=9'
import { createWorkspace } from './workspace.js?v=15'

const TABS = [
  { id: 'inicio', label: 'Inicio', group: 'Inicio' },
  { id: 'modulos', label: 'Todas las funciones', group: 'Inicio', hiddenInNav: true },
  { id: 'buscar', label: 'Resultados de búsqueda', group: 'Inicio', hiddenInNav: true },
  { id: 'atencion', label: 'Atención', group: 'Operación' },
  { id: 'monitoreo', label: 'Monitoreo', group: 'Operación' },
  { id: 'errores', label: 'Errores', group: 'Operación' },
  { id: 'respaldos', label: 'Respaldos', group: 'Operación' },
  { id: 'integraciones', label: 'Integraciones', group: 'Operación' },
  { id: 'versiones', label: 'Versiones', group: 'Operación' },
  { id: 'informes', label: 'Informes', group: 'Operación' },
  { id: 'visitas', label: 'Visitas', group: 'Operación', hiddenInNav: true },
  { id: 'usuarios', label: 'Usuarios', group: 'Personas y sedes' },
  { id: 'sedes', label: 'Sedes', group: 'Personas y sedes' },
  { id: 'estilos', label: 'Estilos y grados', group: 'Personas y sedes' },
  { id: 'calidad', label: 'Calidad de datos', group: 'Personas y sedes' },
  { id: 'seguridad', label: 'Seguridad', group: 'Acceso y auditoría' },
  { id: 'permisos', label: 'Permisos y alcances', group: 'Acceso y auditoría' },
  { id: 'perfiles', label: 'Perfiles', group: 'Acceso y auditoría' },
  { id: 'privacidad', label: 'Privacidad', group: 'Acceso y auditoría' },
  { id: 'auditoria', label: 'Auditoría de la aplicación', navLabel: 'Auditoría', group: 'Acceso y auditoría' },
  { id: 'historial', label: 'Historial', group: 'Acceso y auditoría', hiddenInNav: true },
  { id: 'planes', label: 'Planes', group: 'Finanzas' },
  { id: 'finanzas', label: 'Pagos y comisiones', group: 'Finanzas' },
  { id: 'sitios', label: 'Sitios', group: 'Sitios y contenidos' },
  { id: 'contenidos', label: 'Contenidos', group: 'Sitios y contenidos' },
  { id: 'afiliaciones-oikka', label: 'Afiliaciones OIKKA', group: 'Sitios y contenidos' },
]

const ROLE_LABEL = {
  ADMIN: 'Administrador',
  GUARDIAN: 'Apoderado',
  PROFESSOR: 'Sensei',
  STUDENT: 'Alumno',
  INSTRUCTOR: 'Instructor',
}

const view = document.querySelector('#view')
const flashEl = document.querySelector('#flash')
const nav = document.querySelector('#nav')
const sessionEl = document.querySelector('#session')
const logoutBtn = document.querySelector('#logout')

const initialTab = new URLSearchParams(window.location.search).get('tab')
let tab = TABS.some(item => item.id === initialTab) ? initialTab : 'inicio'
let cache = {
  users: [],
  dojos: [],
  styles: [],
  orgs: [],
  meta: null,
}
const workspace = createWorkspace({ view, ops, readSession, flash, run, loadBase, cache: () => cache, navigate, sections: TABS, auditNav, isCurrent: id => tab === id, getNavigation: () => navigationRequest })
function navigate(next, filters = {}, state = {}) {
  if (!TABS.some(item => item.id === next)) return
  tab = next
  history.pushState(state, '', `/app?${new URLSearchParams({ tab, ...filters })}`)
  document.body.classList.remove('menu-open')
  document.querySelector('#menu-toggle')?.setAttribute('aria-expanded', 'false')
  void show()
  document.querySelector('#section-title').focus()
}

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text != null) node.textContent = text
  return node
}

function flash(message, kind = 'ok') {
  flashEl.hidden = !message
  flashEl.className = `flash ${kind}`
  flashEl.textContent = message || ''
}

function field(labelText, input) {
  const wrap = el('label')
  wrap.append(labelText, input)
  return wrap
}

function input(type, name, value = '', required = false) {
  const node = document.createElement(type === 'select' || type === 'textarea' ? type : 'input')
  if (type !== 'select' && type !== 'textarea') node.type = type
  node.name = name
  node.value = value
  if (required) node.required = true
  return node
}

function select(name, options, value = '') {
  const node = document.createElement('select')
  node.name = name
  options.forEach((opt) => {
    const o = document.createElement('option')
    o.value = opt.value
    o.textContent = opt.label
    if (opt.value === value) o.selected = true
    node.append(o)
  })
  return node
}

function formData(form) {
  return Object.fromEntries(new FormData(form).entries())
}

let saving = false
async function run(action) {
  if (saving) return
  saving = true
  flash('')
  const buttons = [...document.querySelectorAll('#view button, #nav button, #module-launcher, #global-search button')].map(button => [button, button.disabled])
  buttons.forEach(([button]) => { button.disabled = true })
  view.setAttribute('aria-busy', 'true')
  try {
    await action()
  } catch (err) {
    if (err?.name !== 'AbortError') flash(err instanceof Error ? err.message : 'No se pudo guardar', 'error')
  } finally {
    saving = false
    buttons.forEach(([button, disabled]) => { if (button.isConnected) button.disabled = disabled })
    view.removeAttribute('aria-busy')
  }
}

function addEditor(form, createLabel) {
  const id = input('hidden', 'id')
  form.prepend(id)
  const submit = form.querySelector('button[type="submit"]')
  const cancel = el('button', 'btn ghost', 'Cancelar edición')
  cancel.type = 'button'
  cancel.hidden = true
  const reset = () => { form.reset(); id.value = ''; submit.textContent = createLabel; cancel.hidden = true }
  cancel.addEventListener('click', reset)
  form.append(cancel)
  return {
    reset,
    fill(record) {
      for (const control of form.elements) {
        if (control.name && control.name in record) control.value = record[control.name] ?? ''
      }
      id.value = record.id
      submit.textContent = 'Guardar cambios'
      cancel.hidden = false
      form.scrollIntoView({ behavior: 'smooth', block: 'center' })
      form.querySelector('input:not([type="hidden"])')?.focus({ preventScroll: true })
    },
  }
}

function renderLogin() {
  view.replaceChildren()
  window.location.replace('/')
}

function renderNav() {
  const session = readSession()
  nav.replaceChildren()
  if (session?.role === 'ADMIN') {
    const activeTab = tab === 'historial' ? 'auditoria' : tab
    const groups = new Map()
    for (const item of TABS.filter(item => !item.hiddenInNav)) {
      const btn = el('button', '', item.navLabel || item.label)
      btn.type = 'button'
      if (item.id === activeTab) btn.setAttribute('aria-current', 'page')
      btn.addEventListener('click', () => navigate(item.id))
      if (item.id === 'inicio') { nav.append(btn); continue }
      if (!groups.has(item.group)) {
        const group = el('details', 'nav-area')
        group.append(el('summary', '', item.group))
        groups.set(item.group, group)
        nav.append(group)
      }
      const group = groups.get(item.group)
      group.append(btn)
      if (item.id === activeTab) group.open = true
    }
  }
  if (session) {
    sessionEl.textContent = `${session.name || session.email} · admin`
    logoutBtn.hidden = false
  } else {
    sessionEl.textContent = 'Entrá con un admin de Dojirapp para operar el sistema'
    logoutBtn.hidden = true
  }
}

function auditNav(current) {
  const routes = el('nav', 'section-tabs')
  routes.setAttribute('aria-label', 'Origen de auditoría')
  for (const [id, label] of [['auditoria', 'Dojirapp y permisos'], ['historial', 'Mantenedor y portales']]) {
    const link = el('a', '', label)
    link.href = `/app?tab=${id}`
    if (id === current) link.setAttribute('aria-current', 'page')
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      navigate(id)
    })
    routes.append(link)
  }
  return routes
}

async function viewSitios() {
  const stamp = el('p', 'muted', 'Cargando…')
  stamp.id = 'stamp'
  const refresh = el('button', 'btn', 'Actualizar')
  refresh.type = 'button'
  const tools = el('div', 'top-actions')
  tools.append(stamp, refresh)
  const grid = el('section', 'grid')
  view.replaceChildren(tools, grid)
  const reload = mountSites(grid, stamp)
  refresh.addEventListener('click', async () => {
    refresh.disabled = true
    try { await reload() } finally { refresh.disabled = false }
  })
}

async function loadBase() {
  const [users, dojos, styles, orgs, meta] = await Promise.all([
    ops.users(),
    ops.dojos(),
    ops.styles(),
    ops.organizations(),
    ops.meta(),
  ])
  cache = { users, dojos, styles, orgs, meta }
}

async function viewUsers() {
  await loadBase()
  const query = input('search', 'q')
  query.setAttribute('aria-label', 'Buscar cuentas por nombre, correo o perfil')
  query.className = 'search'
  query.placeholder = 'Buscar por nombre o correo'
  query.value = new URLSearchParams(location.search).get('q') || ''
  const roleFilter = select('filterRole', [{ value: '', label: 'Todos los perfiles' }, ...Object.entries(ROLE_LABEL).map(([value, label]) => ({ value, label }))])
  const tableWrap = el('div', 'table-wrap')
  const form = buildUserForm()
  const assign = buildAssignForm()
  const left = el('div', 'panel')
  const resultCount = el('p', 'muted')
  resultCount.id = 'account-results'
  resultCount.setAttribute('aria-live', 'polite')
  query.setAttribute('aria-describedby', 'account-results')
  left.append(el('h2', '', 'Cuentas'), query, field('Perfil', roleFilter), resultCount, tableWrap)
  const right = el('div', 'stack')
  right.style.display = 'grid'
  right.style.gap = '1rem'
  right.append(form.panel, assign.panel)
  const split = el('div', 'split accounts-layout')
  right.classList.add('account-forms')
  split.append(left, right)
  view.replaceChildren(split)

  let page = 1
  const pageSize = 10
  let items = [], total = 0, requestNumber = 0, searchTimer
  const pager = el('div', 'pager')
  const previous = el('button', 'btn ghost', 'Anterior')
  const next = el('button', 'btn ghost', 'Siguiente')
  previous.type = next.type = 'button'
  const pageLabel = el('span', 'muted')
  pager.append(previous, pageLabel, next)
  left.append(pager)
  const renderTable = () => {
    const rows = items
    const pages = Math.max(1, Math.ceil(total / pageSize))
    previous.disabled = page <= 1
    next.disabled = page >= pages
    pager.hidden = total <= pageSize
    pageLabel.textContent = `Página ${page} de ${pages}`
    resultCount.textContent = `${total} cuentas encontradas · ${rows.length} en esta página`
    if (!rows.length) {
      tableWrap.replaceChildren(el('p', 'empty-state', 'No hay cuentas que coincidan con tu búsqueda.'))
      return
    }
    const table = document.createElement('table')
    table.className = 'accounts-table'
    const head = document.createElement('thead')
    head.innerHTML = '<tr><th>Persona</th><th>Perfil</th><th>Sedes</th><th></th></tr>'
    const body = document.createElement('tbody')
    rows.forEach((user) => {
      const tr = document.createElement('tr')
      const person = el('td')
      person.append(el('strong', '', user.name), el('div', 'muted', user.email))
      const role = el('td', '', ROLE_LABEL[user.role] || user.role)
      const sedes = el('td')
      const chips = el('div', 'chips')
      ;(user.dojoMemberships || []).forEach((m) => {
        const chip = el('span', 'chip', `${m.dojo?.name || 'Sede'} · ${ROLE_LABEL[m.role] || m.role}`)
        const remove = el('button', 'btn ghost', '×')
        remove.type = 'button'
        remove.title = 'Quitar de la sede'
        remove.setAttribute('aria-label', `Quitar a ${user.name} de ${m.dojo?.name || 'la sede'}`)
        remove.addEventListener('click', () =>
          run(async () => {
            if (!window.confirm(`¿Sacar a ${user.name} de ${m.dojo?.name}?`)) return
            await ops.unassign(user.id, m.dojoId)
            flash('Sacado de la sede')
            await viewUsers()
          }),
        )
        chip.append(' ', remove)
        chips.append(chip)
      })
      if (!chips.childElementCount) chips.append(el('span', 'muted', 'Sin sede'))
      sedes.append(chips)
      const actions = el('td')
      const edit = el('button', 'btn ghost', 'Editar')
      edit.type = 'button'
      edit.addEventListener('click', () => form.fill(user))
      const del = el('button', 'btn danger', 'Borrar')
      del.type = 'button'
      del.addEventListener('click', () =>
        run(async () => {
          if (user.email === readSession()?.email) throw new Error('No puedes eliminar tu propia cuenta desde esta sesión.')
          if (!window.confirm(`¿Eliminar a ${user.name}? Esta acción no se puede deshacer.`)) return
          await ops.deleteUser(user.id)
          flash('Usuario eliminado')
          await viewUsers()
        }),
      )
      actions.append(el('div', 'row-actions'))
      const record = el('button', 'btn ghost', 'Ver ficha'); record.type = 'button'; record.addEventListener('click', () => void workspace.userRecord(user))
      actions.firstChild.append(record, edit, del)
      ;[[person, 'Persona'], [role, 'Perfil'], [sedes, 'Sedes'], [actions, 'Acciones']].forEach(([cell, label]) => { cell.dataset.label = label })
      tr.append(person, role, sedes, actions)
      body.append(tr)
    })
    table.append(head, body)
    tableWrap.replaceChildren(table)
  }

  async function load() {
    const request = ++requestNumber
    tableWrap.setAttribute('aria-busy', 'true'); previous.disabled = next.disabled = true
    try {
      const data = await ops.registryUsers({ q: query.value.trim(), ...(roleFilter.value ? { role: roleFilter.value } : {}), page, pageSize })
      if (request !== requestNumber || !left.isConnected) return
      items = data.items; total = data.total; renderTable()
    } finally { if (request === requestNumber) tableWrap.removeAttribute('aria-busy') }
  }
  const reload = () => void load().catch(error => { if (error.name !== 'AbortError') { flash(error.message, 'error'); tableWrap.replaceChildren(el('p', 'empty-state', 'No se pudo consultar la página. Cambia el filtro para reintentar.')) } })
  query.addEventListener('input', () => { page = 1; requestNumber++; clearTimeout(searchTimer); searchTimer = setTimeout(reload, 250) })
  roleFilter.addEventListener('change', () => { page = 1; reload() })
  previous.addEventListener('click', () => { page--; reload() })
  next.addEventListener('click', () => { page++; reload() })
  left.append(workspace.exportButton('users', ['Nombre', 'Correo', 'Perfil', 'Sedes'], () => items.map(u => [u.name, u.email, ROLE_LABEL[u.role] || u.role, (u.dojoMemberships || []).map(m => m.dojo?.name).join(' · ')])))
  await load()
}

function buildUserForm() {
  const panel = el('div', 'panel')
  const title = el('h2', '', 'Crear cuenta')
  const form = el('form', 'form')
  const id = input('hidden', 'id')
  const name = input('text', 'name', '', true)
  const email = input('email', 'email', '', true)
  const password = input('password', 'password', '', true)
  password.minLength = 6
  password.autocomplete = 'new-password'
  const role = select(
    'role',
    [
      { value: 'STUDENT', label: 'Alumno' },
      { value: 'PROFESSOR', label: 'Sensei' },
      { value: 'ADMIN', label: 'Administrador' },
      { value: 'GUARDIAN', label: 'Apoderado' },
    ],
    'STUDENT',
  )
  const hint = el('p', 'muted', 'La contraseña es obligatoria al crear. Vacía al editar = no cambia.')
  const submit = el('button', 'btn', 'Guardar')
  const cancel = el('button', 'btn ghost', 'Nuevo')
  cancel.type = 'button'
  form.append(
    id,
    field('Nombre', name),
    field('Correo', email),
    field('Contraseña', password),
    field('Perfil de la app', role),
    hint,
    el('div', 'row-actions'),
  )
  form.lastChild.append(submit, cancel)
  panel.append(title, form)

  const fill = (user) => {
    id.value = user.id
    name.value = user.name
    email.value = user.email
    password.value = ''
    password.required = false
    role.value = user.role
    title.textContent = `Editar a ${user.name}`
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' })
    name.focus({ preventScroll: true })
  }
  const reset = () => {
    form.reset()
    id.value = ''
    password.required = true
    title.textContent = 'Crear cuenta'
  }
  cancel.addEventListener('click', reset)
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const data = formData(form)
    void run(async () => {
      const body = { name: data.name.trim(), email: data.email.trim().toLowerCase(), role: data.role }
      const current = cache.users.find(user => user.id === data.id)
      if (current?.email === readSession()?.email && data.role !== 'ADMIN') throw new Error('No puedes quitarte el acceso de administrador desde esta sesión.')
      if (data.password) body.password = data.password
      if (data.id) {
        await ops.updateUser(data.id, body)
        flash('Usuario actualizado')
      } else {
        if (!data.password) throw new Error('La contraseña es obligatoria al crear')
        body.password = data.password
        await ops.createUser(body)
        flash('Usuario creado')
      }
      await viewUsers()
    })
  })
  return { panel, fill }
}

function buildAssignForm() {
  const panel = el('div', 'panel')
  panel.append(el('h2', '', 'Asignar a una sede'))
  const form = el('form', 'form')
  const userId = select(
    'userId',
    [{ value: '', label: 'Selecciona una cuenta' }, ...cache.users.map((u) => ({ value: u.id, label: `${u.name} · ${u.email}` }))],
  )
  const userSearch = input('search', 'assignmentSearch'); userSearch.placeholder = 'Buscar en todas las cuentas'; userSearch.maxLength = 120
  let userSearchTimer, userSearchRequest = 0
  userSearch.addEventListener('input', () => {
    clearTimeout(userSearchTimer); const request = ++userSearchRequest
    userSearchTimer = setTimeout(async () => {
      try {
        const data = await ops.registryUsers({ q: userSearch.value.trim(), page: 1, pageSize: 50 })
        if (request !== userSearchRequest || !form.isConnected) return
        userId.replaceChildren(); const placeholder = el('option', '', data.total > 50 ? 'Refina tu búsqueda · primeras 50 cuentas' : 'Selecciona una cuenta'); placeholder.value = ''; placeholder.disabled = true; userId.append(placeholder)
        data.items.forEach(u => { const option = el('option', '', `${u.name} · ${u.email}`); option.value = u.id; userId.append(option) }); userId.value = ''; updateAssignment()
      } catch (error) { if (error.name !== 'AbortError') flash(error.message, 'error') }
    }, 250)
  })
  const dojoId = select(
    'dojoId',
    [{ value: '', label: 'Selecciona una sede' }, ...cache.dojos.map((d) => ({ value: d.id, label: `${d.name} · ${d.style?.name || ''}` }))],
  )
  userId.required = dojoId.required = true
  userId.options[0].disabled = dojoId.options[0].disabled = true
  const dojoRole = select(
    'dojoRole',
    [
      { value: 'STUDENT', label: 'Alumno (ocupa cupo)' },
      { value: 'INSTRUCTOR', label: 'Instructor (no ocupa cupo)' },
      { value: 'PROFESSOR', label: 'Profesor' },
    ],
    'STUDENT',
  )
  const gradeId = select('gradeId', [{ value: '', label: 'Grado inicial del estilo' }])
  const submit = el('button', 'btn', 'Asignar')
  form.append(
    field('Buscar cuenta', userSearch),
    field('Usuario', userId),
    field('Sede', dojoId),
    field('Perfil en el dojo', dojoRole),
    field('Grado (solo alumno)', gradeId),
    submit,
  )
  panel.append(form)

  let gradeRequest = 0
  function updateAssignment() {
    gradeId.closest('label').hidden = dojoRole.value !== 'STUDENT'
    gradeId.required = dojoRole.value === 'STUDENT'
    submit.disabled = !userId.value || !dojoId.value || (dojoRole.value === 'STUDENT' && !gradeId.value)
  }
  dojoRole.addEventListener('change', updateAssignment)
  userId.addEventListener('change', updateAssignment)
  async function fillGrades() {
    const request = ++gradeRequest
    const dojo = cache.dojos.find((d) => d.id === dojoId.value)
    gradeId.replaceChildren()
    const empty = document.createElement('option')
    empty.value = ''
    empty.textContent = 'Grado inicial del estilo'
    gradeId.append(empty)
    submit.disabled = true
    gradeId.disabled = true
    if (!dojo?.styleId) { updateAssignment(); return }
    const grades = await ops.grades(dojo.styleId)
    if (request !== gradeRequest) return
    gradeId.replaceChildren()
    gradeId.disabled = false
    grades.forEach((g) => {
      const o = document.createElement('option')
      o.value = g.id
      o.textContent = `${g.order}. ${g.name}`
      gradeId.append(o)
    })
    if (!grades.length) { empty.textContent = 'Esta sede no tiene grados configurados'; gradeId.append(empty) }
    updateAssignment()
  }
  dojoId.addEventListener('change', () => void fillGrades().catch(error => { if (error.name !== 'AbortError') flash(error.message, 'error') }))
  void fillGrades().catch(error => { if (error.name !== 'AbortError') flash(error.message, 'error') })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const data = formData(form)
    void run(async () => {
      const body = { dojoId: data.dojoId, dojoRole: data.dojoRole }
      if (data.dojoRole === 'STUDENT' && data.gradeId) body.gradeId = data.gradeId
      await ops.assign(data.userId, body)
      flash('Asignado a la sede')
      await viewUsers()
    })
  })
  return { panel }
}

async function viewProfiles() {
  const meta = cache.meta || (await ops.meta())
  cache.meta = meta
  const app = el('div', 'profile-grid')
  const appProfiles = [...meta.appProfiles]
  if (!appProfiles.some(profile => profile.id === 'GUARDIAN')) appProfiles.push({ id: 'GUARDIAN', name: 'Apoderado', blurb: 'Consulta las fichas, asistencia, pagos y actividades de sus hijos vinculados.' })
  appProfiles.forEach((p) => {
    const card = el('article', 'panel')
    card.append(el('p', 'kicker', 'Perfil de la app'), el('h2', '', p.name), el('p', 'blurb', p.blurb))
    app.append(card)
  })
  const dojo = el('div', 'profile-grid')
  meta.dojoProfiles.forEach((p) => {
    const card = el('article', 'panel')
    card.append(
      el('p', 'kicker', p.occupiesStudentSeat ? 'Ocupa cupo' : 'Sin cupo de alumno'),
      el('h2', '', p.name),
      el('p', 'blurb', p.blurb),
    )
    dojo.append(card)
  })
  const intro = el('p', 'lead', 'El perfil de la app define qué ve en Dojirapp. El del dojo define su rol en cada sede. Un alumno puede ser instructor en su escuela.')
  view.replaceChildren(el('h2', '', 'Perfiles de la app'), app, el('h2', '', 'Perfiles en el dojo'), dojo, intro)
  view.querySelectorAll('h2').forEach((h, i) => {
    if (i < 2) h.style.margin = '0.4rem 0 0.8rem'
  })
}

async function viewSedes() {
  await loadBase()
  const orgPanel = el('div', 'panel')
  orgPanel.append(el('h2', '', 'Organizaciones'))
  const orgForm = el('form', 'form')
  orgForm.append(
    field('Nombre', input('text', 'name', '', true)),
    field('Slug (opcional)', input('text', 'slug')),
    field('Nombre largo', input('text', 'fullName')),
    el('button', 'btn', 'Crear organización'),
  )
  orgForm.lastChild.type = 'submit'
  const orgEditor = addEditor(orgForm, 'Crear organización')
  const orgList = el('div', 'table-wrap')
  const orgTable = document.createElement('table')
  const oh = document.createElement('thead')
  oh.innerHTML = '<tr><th>Organización</th><th>Sedes</th><th>Acciones</th></tr>'
  const ob = document.createElement('tbody')
  cache.orgs.forEach((org) => {
    const tr = document.createElement('tr')
    const name = el('td')
    name.append(el('strong', '', org.name), el('div', 'muted', org.slug))
    const edit = el('button', 'btn ghost', 'Editar')
    edit.type = 'button'
    edit.addEventListener('click', () => orgEditor.fill(org))
    const actions = el('td'); actions.append(edit)
    tr.append(name, el('td', '', String(org._count?.dojos ?? 0)), actions)
    ob.append(tr)
  })
  orgTable.append(oh, ob)
  orgList.append(orgTable)
  orgForm.addEventListener('submit', (event) => {
    event.preventDefault()
    const data = formData(orgForm)
    void run(async () => {
      const body = { name: data.name.trim(), slug: data.slug || undefined, fullName: data.fullName || undefined }
      if (data.id) await ops.updateOrganization(data.id, body)
      else await ops.createOrganization(body)
      flash(data.id ? 'Organización actualizada' : 'Organización creada')
      await viewSedes()
    })
  })
  orgPanel.append(orgForm, orgList)

  const dojoPanel = el('div', 'panel')
  dojoPanel.append(el('h2', '', 'Sedes'))
  if (cache.dojos.length >= 200) dojoPanel.append(el('p', 'notice', 'Este catálogo muestra las primeras 200 sedes. El resumen operativo cuenta todas las sedes registradas.'))
  const dojoForm = el('form', 'form')
  dojoForm.append(
    field('Nombre', input('text', 'name', '', true)),
    field(
      'Estilo',
      select(
        'styleId',
        cache.styles.map((s) => ({ value: s.id, label: s.name })),
      ),
    ),
    field(
      'Organización',
      select('organizationId', [
        { value: '', label: 'Sin organización' },
        ...cache.orgs.map((o) => ({ value: o.id, label: o.name })),
      ]),
    ),
    el('button', 'btn', 'Crear sede'),
  )
  dojoForm.lastChild.type = 'submit'
  const dojoEditor = addEditor(dojoForm, 'Crear sede')
  const list = el('div', 'table-wrap')
  const table = document.createElement('table')
  const th = document.createElement('thead')
  th.innerHTML = '<tr><th>Sede</th><th>Estilo</th><th>Org</th><th>Plan</th><th>Integrantes</th><th>Acciones</th></tr>'
  const tb = document.createElement('tbody')
  cache.dojos.forEach((d) => {
    const tr = document.createElement('tr')
    tr.append(
      el('td', '', d.name),
      el('td', '', d.style?.name || ''),
      el('td', '', d.organization?.name || '—'),
      el('td', '', d.subscription?.plan?.name || '—'),
      el('td', '', String(d._count?.memberships ?? 0)),
    )
    const edit = el('button', 'btn ghost', 'Editar')
    edit.type = 'button'
    edit.addEventListener('click', () => dojoEditor.fill({ ...d, organizationId: d.organizationId || d.organization?.id || '' }))
    const record = el('button', 'btn ghost', 'Ver ficha'); record.type = 'button'; record.addEventListener('click', () => void workspace.dojoRecord(d))
    const actions = el('td'); actions.append(edit, record); tr.append(actions)
    tb.append(tr)
  })
  table.append(th, tb)
  list.append(table)
  dojoForm.addEventListener('submit', (event) => {
    event.preventDefault()
    const data = formData(dojoForm)
    void run(async () => {
      if (!data.styleId) throw new Error('Crea un estilo antes de crear una sede.')
      const body = { name: data.name.trim(), styleId: data.styleId, organizationId: data.organizationId || null }
      if (data.id) {
        await ops.updateDojo(data.id, body)
        flash('Sede actualizada')
      } else {
        const created = await ops.createDojo({ name: body.name, styleId: body.styleId })
        if (data.organizationId) {
          try { await ops.updateDojo(created.id, { organizationId: data.organizationId }) }
          catch {
            await viewSedes()
            flash('La sede se creó, pero no se pudo asociar la organización. Usa Editar para completar la asociación.', 'error')
            return
          }
        }
        flash('Sede creada')
      }
      await viewSedes()
    })
  })
  dojoPanel.append(dojoForm, list, workspace.exportButton('dojos', ['Sede', 'Estilo', 'Organización', 'Integrantes'], cache.dojos.map(d => [d.name, d.style?.name, d.organization?.name, d._count?.memberships ?? 0])))

  const split = el('div', 'split')
  split.append(dojoPanel, orgPanel)
  view.replaceChildren(split)
}

async function viewEstilos() {
  await loadBase()
  const stylePanel = el('div', 'panel')
  stylePanel.append(el('h2', '', 'Estilos'))
  const styleForm = el('form', 'form')
  styleForm.append(
    field('Nombre', input('text', 'name', '', true)),
    field('Descripción', input('text', 'description')),
    el('button', 'btn', 'Crear estilo'),
  )
  styleForm.lastChild.type = 'submit'
  const styleEditor = addEditor(styleForm, 'Crear estilo')
  const styleId = select(
    'currentStyle',
    cache.styles.map((s) => ({ value: s.id, label: `${s.name} · ${s._count?.grades ?? 0} grados` })),
  )
  const styleList = el('div', 'chips')
  cache.styles.forEach((s) => {
    const chip = el('span', 'chip', `${s.name} (${s._count?.dojos ?? 0} sedes)`)
    const del = el('button', 'btn ghost', '×')
    del.type = 'button'
    del.setAttribute('aria-label', `Eliminar el estilo ${s.name}`)
    del.addEventListener('click', () =>
      run(async () => {
        if (!window.confirm(`¿Eliminar el estilo ${s.name}? Esta acción no se puede deshacer.`)) return
        await ops.deleteStyle(s.id)
        flash('Estilo eliminado')
        await viewEstilos()
      }),
    )
    const edit = el('button', 'btn ghost', 'Editar')
    edit.type = 'button'
    edit.addEventListener('click', () => styleEditor.fill(s))
    chip.append(' ', edit, del)
    styleList.append(chip)
  })
  styleForm.addEventListener('submit', (event) => {
    event.preventDefault()
    const data = formData(styleForm)
    void run(async () => {
      const body = { name: data.name.trim(), description: data.description || '' }
      if (data.id) await ops.updateStyle(data.id, body)
      else await ops.createStyle(body)
      flash(data.id ? 'Estilo actualizado' : 'Estilo creado')
      await viewEstilos()
    })
  })
  stylePanel.append(styleForm, styleList, field('Ver grados de', styleId))

  const gradePanel = el('div', 'panel')
  gradePanel.append(el('h2', '', 'Grados del estilo'))
  const gradeForm = el('form', 'form')
  gradeForm.append(
    field('Nombre (kyu, dan, cinta…)', input('text', 'name', '', true)),
    field('Orden', input('number', 'order', '1', true)),
    el('button', 'btn', 'Agregar grado'),
  )
  gradeForm.lastChild.type = 'submit'
  const gradeEditor = addEditor(gradeForm, 'Agregar grado')
  gradeForm.elements.order.min = '1'
  gradeForm.elements.order.step = '1'
  const gradeTableWrap = el('div', 'table-wrap')
  gradePanel.append(gradeForm, gradeTableWrap)

  let gradesRequest = 0
  async function renderGrades() {
    const request = ++gradesRequest
    if (!styleId.value) {
      gradeTableWrap.replaceChildren(el('p', 'muted', 'Crea un estilo primero.'))
      return
    }
    const grades = await ops.grades(styleId.value)
    if (request !== gradesRequest) return
    const table = document.createElement('table')
    const th = document.createElement('thead')
    th.innerHTML = '<tr><th>Orden</th><th>Grado</th><th></th></tr>'
    const tb = document.createElement('tbody')
    grades.forEach((g) => {
      const tr = document.createElement('tr')
      const del = el('button', 'btn danger', 'Borrar')
      del.type = 'button'
      del.addEventListener('click', () =>
        run(async () => {
          if (!window.confirm(`¿Borrar ${g.name}?`)) return
          await ops.deleteGrade(g.id)
          flash('Grado eliminado')
          await renderGrades()
        }),
      )
      const actions = el('td')
      const edit = el('button', 'btn ghost', 'Editar')
      edit.type = 'button'
      edit.addEventListener('click', () => gradeEditor.fill(g))
      actions.append(edit, del)
      tr.append(el('td', '', String(g.order)), el('td', '', g.name), actions)
      tb.append(tr)
    })
    table.append(th, tb)
    gradeTableWrap.replaceChildren(table)
  }

  gradeForm.addEventListener('submit', (event) => {
    event.preventDefault()
    const data = formData(gradeForm)
    void run(async () => {
      if (!styleId.value) throw new Error('Selecciona o crea un estilo primero.')
      const body = { name: data.name.trim(), order: Number(data.order) }
      if (data.id) await ops.updateGrade(data.id, body)
      else await ops.createGrade({ ...body, styleId: styleId.value })
      flash(data.id ? 'Grado actualizado' : 'Grado creado')
      gradeEditor.reset()
      await renderGrades()
    })
  })
  styleId.addEventListener('change', () => {
    gradeEditor.reset()
    void renderGrades().catch(error => { if (error.name !== 'AbortError') flash(error.message, 'error') })
  })
  await renderGrades()

  const split = el('div', 'split')
  split.append(stylePanel, gradePanel)
  view.replaceChildren(split)
}

function billingValueForm({ label, value, min, max, step, confirmation, save }) {
  const form = el('form', 'form')
  const amount = input('number', 'amount', value, true)
  amount.min = min
  amount.max = max
  amount.step = step
  const submit = el('button', '', 'Guardar')
  submit.type = 'submit'
  form.append(field(label, amount), submit)
  let saved = value
  form.addEventListener('submit', event => {
    event.preventDefault()
    const next = amount.valueAsNumber
    if (!amount.reportValidity() || next === saved || !window.confirm(confirmation(next))) return
    void run(async () => {
      amount.disabled = submit.disabled = true
      try {
        saved = await save(next)
        amount.value = saved
        flash('Valor actualizado')
      } finally {
        amount.disabled = submit.disabled = false
      }
    })
  })
  return form
}

async function viewPlanes() {
  const [plans, dojos, inquiries, paymentFee] = await Promise.all([
    ops.plans(), ops.billingDojos(), ops.inquiries(), ops.paymentFee(),
  ])
  const planPanel = el('div', 'panel')
  planPanel.append(el('h2', '', 'Planes'), el('p', 'muted', 'El precio publicado se aplica a nuevas suscripciones. Los acuerdos vigentes conservan su monto.'))
  const ptable = document.createElement('table')
  ptable.innerHTML = '<thead><tr><th>Plan</th><th>Cupo</th><th>Precio</th></tr></thead>'
  const pb = document.createElement('tbody')
  plans.forEach((p) => {
    const tr = document.createElement('tr')
    tr.append(
      el('td', '', p.name),
      el('td', '', p.maxActiveStudents == null ? 'A medida' : String(p.maxActiveStudents)),
      el('td', '', p.priceEditable ? null : p.requiresQuote ? 'A convenir' : 'Gratis'),
    )
    if (p.priceEditable) tr.lastChild.append(billingValueForm({
      label: `Precio mensual de ${p.name} (CLP)`,
      value: p.priceCents, min: 1, max: 10000000, step: 1,
      confirmation: value => `¿Publicar ${p.name} a $${value.toLocaleString('es-CL')} al mes?`,
      save: async value => (await ops.updatePlanPrice(p.slug, value)).priceCents,
    }))
    pb.append(tr)
  })
  ptable.append(pb)
  planPanel.append(el('div', 'table-wrap'))
  planPanel.lastChild.append(ptable)

  const commissionPanel = el('div', 'panel')
  commissionPanel.append(
    el('h2', '', 'Comisión de Dojirapp'),
    el('p', 'muted', 'Se aplica a nuevos intentos de pago de mensualidades y a nuevas autorizaciones de cobro automático. Mercado Pago aplica su propia tarifa.'),
    billingValueForm({
      label: 'Comisión de Dojirapp (%)',
      value: paymentFee.feePercent, min: 0, max: 19.99, step: 0.01,
      confirmation: value => `¿Aplicar una comisión de ${value.toLocaleString('es-CL')} % a los nuevos pagos?`,
      save: async value => (await ops.updatePaymentFee(Math.round(value * 100))).feePercent,
    }),
  )

  const assignPanel = el('div', 'panel')
  assignPanel.append(el('h2', '', 'Plan de cada sede'))
  const wrap = el('div', 'table-wrap')
  const table = document.createElement('table')
  table.innerHTML = '<thead><tr><th>Sede</th><th>Alumnos</th><th>Plan</th></tr></thead>'
  const tb = document.createElement('tbody')
  dojos.forEach((d) => {
    const tr = document.createElement('tr')
    const sel = select(
      'plan',
      plans.map((p) => ({ value: p.id, label: p.name })),
      d.subscription?.plan?.id || '',
    )
    const placeholder = el('option', '', 'Seleccionar plan')
    placeholder.value = ''
    placeholder.disabled = true
    sel.prepend(placeholder)
    let savedPlan = d.subscription?.plan?.id || ''
    sel.value = savedPlan
    sel.setAttribute('aria-label', `Plan de ${d.name}`)
    sel.addEventListener('change', () => {
      const nextPlan = sel.value
      if (!window.confirm(`¿Asignar ${plans.find(plan => plan.id === nextPlan)?.name} a ${d.name}?`)) { sel.value = savedPlan; return }
      void run(async () => {
        sel.disabled = true
        try { await ops.assignPlan(d.id, nextPlan); savedPlan = nextPlan; flash(`Plan de ${d.name} actualizado`) }
        catch (error) { sel.value = savedPlan; throw error }
        finally { sel.disabled = false }
      })
    })
    tr.append(
      el('td', '', d.name),
      el('td', '', String(d._count?.memberships ?? 0)),
      el('td'),
    )
    tr.lastChild.append(sel)
    tb.append(tr)
  })
  table.append(tb)
  wrap.append(table)
  assignPanel.append(wrap)

  const inq = el('div', 'panel')
  inq.append(el('h2', '', 'Consultas de planes'))
  if (!inquiries.length) inq.append(el('p', 'muted', 'No hay consultas.'))
  else {
    const list = el('ul', 'news-list')
    inquiries.forEach((item) => {
      const li = el('li')
      li.append(
        el('strong', '', `${item.dojoName} · ${item.planSlug}`),
        el('span', '', item.email),
      )
      list.append(li)
    })
    inq.append(list)
  }

  const split = el('div', 'split')
  split.append(planPanel, commissionPanel)
  view.replaceChildren(split, assignPanel, inq)
}

async function viewPrivacidad() {
  const openOnly = new URLSearchParams(location.search).get('estado') === 'abierta'
  const requests = await ops.privacyRequests()
  const rows = openOnly ? requests.filter(request => request.status === 'OPEN') : requests
  const panel = el('section', 'panel')
  const filter = select('status', [{ value: '', label: 'Todas' }, { value: 'abierta', label: 'Abiertas' }], openOnly ? 'abierta' : '')
  filter.addEventListener('change', () => navigate('privacidad', filter.value ? { estado: filter.value } : {}))
  panel.append(
    el('h2', '', 'Solicitudes ARCO+'),
    el('p', 'muted', 'Pedidos de acceso, rectificación, cancelación y otros derechos (Ley 21.719).'),
    field('Estado', filter),
  )
  if (!rows.length) {
    panel.append(el('p', 'muted', 'No hay solicitudes.'))
    view.replaceChildren(panel)
    return
  }
  const table = el('table', 'table')
  const thead = el('thead')
  const hr = el('tr')
  ;['Fecha', 'Tipo', 'Nombre', 'Correo', 'Estado', ''].forEach((h) => hr.append(el('th', '', h)))
  thead.append(hr)
  table.append(thead)
  const tb = el('tbody')
  rows.forEach((r) => {
    const tr = el('tr')
    const when = r.createdAt ? new Date(r.createdAt).toLocaleString('es-CL') : '—'
    tr.append(
      el('td', '', when),
      el('td', '', r.kind),
      el('td', '', r.name),
      el('td', '', r.email),
      el('td', '', r.status),
    )
    const actions = el('td')
    if (r.status === 'OPEN') {
      const tracking = el('button', 'btn ghost', 'Seguimiento'); tracking.type = 'button'; tracking.addEventListener('click', () => void workspace.privacyRecord(r)); actions.append(tracking)
      const btn = el('button', 'btn ghost', 'Marcar resuelta')
      btn.type = 'button'
      btn.addEventListener('click', () =>
        run(async () => {
          if (!window.confirm(`¿Marcar como resuelta la solicitud de ${r.name}?`)) return
          await ops.resolvePrivacy(r.id)
          flash('Solicitud marcada como resuelta')
          await viewPrivacidad()
        }),
      )
      actions.append(btn)
    }
    tr.append(actions)
    if (r.detail) tr.title = r.detail
    tb.append(tr)
  })
  table.append(tb)
  const wrap = el('div', 'table-wrap')
  wrap.append(table)
  panel.append(wrap)
  view.replaceChildren(panel)
}

async function viewHistory() {
  const panel = el('section', 'panel')
  const filters = el('div', 'history-filters')
  const resource = select('resource', [{ value: '', label: 'Todos los recursos' }, ...['Usuarios', 'Sedes', 'Organizaciones', 'Estilos', 'Grados', 'Planes', 'Contenido', 'Privacidad', 'Acceso', 'Errores', 'Atención', 'Seguridad', 'Informes', 'Finanzas', 'OIKKA · Publicaciones', 'OIKKA · Medios', 'OIKKA · Eventos', 'OIKKA · Cuenta', 'Isshin · Publicaciones', 'Isshin · Medios', 'Isshin · Eventos', 'Isshin · Cuenta'].map(value => ({ value, label: value }))])
  const outcome = select('outcome', [{ value: '', label: 'Todos los resultados' }, { value: 'SUCCESS', label: 'Completadas' }, { value: 'FAILED', label: 'Fallidas' }, { value: 'UNKNOWN', label: 'Sin confirmar' }, { value: 'PENDING', label: 'En curso' }])
  const refresh = el('button', 'btn ghost', 'Actualizar')
  refresh.type = 'button'
  filters.append(field('Recurso', resource), field('Resultado', outcome), refresh)
  const results = el('div', 'table-wrap')
  results.setAttribute('aria-live', 'polite')
  const more = el('button', 'btn ghost', 'Cargar anteriores')
  more.type = 'button'; more.hidden = true
  const count = el('p', 'muted')
  panel.append(filters, el('p', 'muted', 'Si una operación figura «Sin confirmar», revisa el recurso antes de repetirla.'), count, results, more)
  view.replaceChildren(auditNav('historial'), panel)
  let items = [], next, requestNumber = 0
  const render = () => {
    count.textContent = `${items.length} ${items.length === 1 ? 'operación mostrada' : 'operaciones mostradas'} · Hora de Chile`
    more.hidden = !next
    if (!items.length) { results.replaceChildren(el('p', 'empty-state', 'No hay operaciones para estos filtros.')); return }
    const table = el('table')
    table.innerHTML = '<thead><tr><th>Fecha</th><th>Administrador</th><th>Acción</th><th>Recurso</th><th>Resultado</th></tr></thead>'
    const body = el('tbody')
    const outcomes = { SUCCESS: 'Completada', FAILED: 'Fallida', PENDING: 'En curso', UNKNOWN: 'Sin confirmar' }
    for (const item of items) {
      const row = el('tr')
      const when = new Intl.DateTimeFormat('es-CL', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Santiago' }).format(new Date(item.createdAt))
      const actor = el('td')
      actor.append(el('strong', '', item.actorName || 'Administrador'), el('div', 'muted', item.actorEmail || ''))
      const entity = el('td', '', item.resource)
      if (item.entityId) entity.append(el('div', 'muted audit-id', item.entityId))
      const status = el('td')
      status.append(el('span', `pill ${item.outcome === 'SUCCESS' ? 'up' : item.outcome === 'FAILED' ? 'down' : 'wait'}`, outcomes[item.outcome] || item.outcome))
      row.append(el('td', '', when), actor, el('td', '', item.action), entity, status)
      body.append(row)
    }
    table.append(body); results.replaceChildren(table)
  }
  async function load(append = false) {
    const request = ++requestNumber
    refresh.disabled = more.disabled = true
    try {
      const params = { ...(resource.value ? { resource: resource.value } : {}), ...(outcome.value ? { outcome: outcome.value } : {}), ...(append && next ? { before: next } : {}) }
      const data = await ops.history(params)
      if (request !== requestNumber) return
      items = append ? [...items, ...data.items] : data.items
      next = data.next; render()
    } catch (error) {
      if (request !== requestNumber) return
      if (error.name !== 'AbortError') {
        if (!items.length) results.replaceChildren(el('p', 'empty-state', 'No se pudo cargar el historial. Usa Actualizar para reintentar.'))
        flash(error.message, 'error')
      }
    } finally { if (request === requestNumber) refresh.disabled = more.disabled = false }
  }
  resource.addEventListener('change', () => void load())
  outcome.addEventListener('change', () => void load())
  refresh.addEventListener('click', () => void load())
  more.addEventListener('click', () => void load(true))
  await load()
}

let navigationRequest
const sectionDescriptions = {
  inicio: 'Pendientes, registros y estado de los servicios en un mismo lugar.',
  modulos: 'Todas las funciones disponibles del centro de operación.',
  buscar: 'Encuentra cuentas, sedes y pantallas del mantenedor.',
  permisos: 'Permisos académicos por ámbito; sin acceso implícito a gestión.',
  auditoria: 'Cambios de permisos y actividad registrada dentro de Dojirapp.',
  atencion: 'Incidencias y solicitudes con responsables, plazos y evidencia de cierre.',
  monitoreo: 'Disponibilidad observada, latencia y comprobaciones históricas.',
  errores: 'Investiga errores, asigna seguimiento y comprueba recurrencias.',
  respaldos: 'Evidencia de copias cifradas y restauraciones de prueba.',
  finanzas: 'Consulta comisiones y estados de pagos reales de cuotas.',
  seguridad: 'Sesiones del mantenedor y controles de acceso.',
  calidad: 'Observaciones sobre relaciones y datos de demostración.',
  integraciones: 'Infraestructura e instrumentación de servicios conectados.',
  versiones: 'Versión desplegada y seguimiento de mantenimiento.',
  informes: 'Descargas con filtros, alcance explícito y trazabilidad.',
  visitas: 'Visitas estimadas y páginas vistas del sitio público de Dojirapp.',
  contenidos: 'Consulta y crea materiales de las sedes de Dojirapp.',
  sitios: 'Estado de los servicios y acceso directo a cada panel.',
  usuarios: 'Administra cuentas y asigna personas a sus sedes.',
  perfiles: 'Consulta los permisos de cada perfil de la aplicación y del dojo.',
  sedes: 'Organiza las escuelas, sus estilos y organizaciones.',
  estilos: 'Configura los estilos de karate y su progresión de grados.',
  planes: 'Consulta capacidades y administra el plan de cada sede.',
  privacidad: 'Revisa y atiende las solicitudes de privacidad.',
  historial: 'Operaciones del mantenedor y rutas instrumentadas de OIKKA e Isshin. Cada fuente conserva su alcance de registro.',
}
async function show() {
  workspace.close()
  navigationRequest?.abort()
  navigationRequest = new AbortController()
  const currentRequest = navigationRequest
  setViewSignal(currentRequest.signal)
  flash('')
  renderNav()
  if (readSession()?.role !== 'ADMIN') { renderLogin(); return }
  document.title = `${TABS.find(item => item.id === tab)?.label} · Mantenedor`
  document.querySelector('#section-title').textContent = TABS.find(item => item.id === tab)?.label || ''
  document.querySelector('#section-description').textContent = sectionDescriptions[tab]
  view.setAttribute('aria-busy', 'true')
  view.replaceChildren(el('p', 'loading-state', 'Cargando información…'))
  try {
    const render = { modulos: workspace.modules, buscar: workspace.search, permisos: workspace.permissions, auditoria: workspace.applicationAudit, inicio: workspace.overview, atencion: workspace.tickets, 'afiliaciones-oikka': workspace.oikkaAffiliations, monitoreo: workspace.monitor, errores: workspace.errors, respaldos: workspace.backups, finanzas: workspace.finance, seguridad: workspace.security, calidad: workspace.quality, integraciones: workspace.integrations, versiones: workspace.releases, informes: workspace.reports, visitas: workspace.traffic, contenidos: workspace.contents, sitios: viewSitios, usuarios: viewUsers, perfiles: viewProfiles, sedes: viewSedes, estilos: viewEstilos, planes: viewPlanes, privacidad: viewPrivacidad, historial: viewHistory }[tab]
    await render()
  } catch (error) {
    if (currentRequest.signal.aborted) return
    const panel = el('section', 'panel error-state')
    const retry = el('button', 'btn', 'Volver a intentar')
    retry.type = 'button'
    retry.addEventListener('click', () => void show())
    panel.append(el('h2', '', 'No pudimos cargar esta sección'), el('p', 'muted', error.message || 'Comprueba tu conexión e intenta nuevamente.'), retry)
    view.replaceChildren(panel)
  } finally {
    if (!currentRequest.signal.aborted) view.removeAttribute('aria-busy')
  }
}
window.addEventListener('popstate', () => {
  const next = new URLSearchParams(location.search).get('tab')
  tab = TABS.some(item => item.id === next) ? next : 'inicio'
  void show()
})

logoutBtn.addEventListener('click', () => {
  void logout()
  cache = { users: [], dojos: [], styles: [], orgs: [], meta: null }
  view.replaceChildren()
})

const menuToggle = document.querySelector('#menu-toggle')
document.querySelector('#module-launcher')?.addEventListener('click', () => navigate('modulos'))
menuToggle?.addEventListener('click', () => { const open = document.body.classList.toggle('menu-open'); menuToggle.setAttribute('aria-expanded', String(open)) })
document.querySelector('#menu-backdrop')?.addEventListener('click', () => { document.body.classList.remove('menu-open'); menuToggle?.setAttribute('aria-expanded', 'false') })
document.addEventListener('keydown', event => { if (event.key === 'Escape') { document.body.classList.remove('menu-open'); menuToggle?.setAttribute('aria-expanded', 'false') } })
document.querySelector('#global-search')?.addEventListener('submit', event => {
  event.preventDefault()
  if (saving) return
  const query = event.target.elements.q.value.trim()
  if (query) navigate('buscar', {}, { query })
})

await loadSession()
if (readSession()) void show()
else window.location.replace('/')

let lastActivity = Date.now()
for (const type of ['pointerdown', 'keydown']) {
  document.addEventListener(type, () => { lastActivity = Date.now() }, { passive: true })
}
setInterval(() => {
  if (!readSession() || Date.now() - lastActivity > 15 * 60 * 1000) {
    if (readSession()) void logout()
    clearTokens()
    view.replaceChildren()
    renderNav()
    renderLogin()
  }
}, 10000)
