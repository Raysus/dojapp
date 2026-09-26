import { clearTokens, login, ops, readSession } from './api.js'
import { mountSites } from './sites.js'

const TABS = [
  { id: 'sitios', label: 'Sitios' },
  { id: 'usuarios', label: 'Usuarios' },
  { id: 'perfiles', label: 'Perfiles' },
  { id: 'sedes', label: 'Sedes' },
  { id: 'estilos', label: 'Estilos y grados' },
  { id: 'planes', label: 'Planes' },
  { id: 'privacidad', label: 'Privacidad' },
]

const ROLE_LABEL = {
  ADMIN: 'Admin',
  PROFESSOR: 'Sensei',
  STUDENT: 'Alumno',
  INSTRUCTOR: 'Instructor',
}

const view = document.querySelector('#view')
const flashEl = document.querySelector('#flash')
const nav = document.querySelector('#nav')
const sessionEl = document.querySelector('#session')
const logoutBtn = document.querySelector('#logout')
const loginBox = document.querySelector('#login')

let tab = 'sitios'
let cache = {
  users: [],
  dojos: [],
  styles: [],
  orgs: [],
  meta: null,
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

function needsAdmin(id) {
  return id !== 'sitios'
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

async function run(action) {
  flash('')
  try {
    await action()
  } catch (err) {
    flash(err instanceof Error ? err.message : 'No se pudo guardar', 'error')
  }
}

function renderLogin() {
  loginBox.hidden = false
  view.replaceChildren()
}

function renderNav() {
  const session = readSession()
  nav.replaceChildren()
  TABS.forEach((item) => {
    const btn = el('button', '', item.label)
    btn.type = 'button'
    if (item.id === tab) btn.setAttribute('aria-current', 'page')
    btn.addEventListener('click', () => {
      tab = item.id
      void show()
    })
    nav.append(btn)
  })
  if (session) {
    sessionEl.textContent = `${session.name || session.email} · admin`
    logoutBtn.hidden = false
  } else {
    sessionEl.textContent = 'Entrá con un admin de Dojirapp para operar el sistema'
    logoutBtn.hidden = true
  }
}

async function viewSitios() {
  loginBox.hidden = true
  const stamp = el('p', 'muted', 'Cargando…')
  stamp.id = 'stamp'
  const refresh = el('button', 'btn', 'Actualizar')
  refresh.type = 'button'
  const tools = el('div', 'top-actions')
  tools.append(stamp, refresh)
  const grid = el('section', 'grid')
  view.replaceChildren(tools, grid)
  const reload = mountSites(grid, stamp)
  refresh.addEventListener('click', () => void reload())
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
  query.className = 'search'
  query.placeholder = 'Buscar por nombre o correo'
  const tableWrap = el('div', 'table-wrap')
  const form = buildUserForm()
  const assign = buildAssignForm()
  const left = el('div', 'panel')
  left.append(el('h2', '', 'Cuentas'), query, tableWrap)
  const right = el('div', 'stack')
  right.style.display = 'grid'
  right.style.gap = '1rem'
  right.append(form.panel, assign.panel)
  const split = el('div', 'split')
  split.append(left, right)
  view.replaceChildren(split)

  const renderTable = () => {
    const q = query.value.trim().toLowerCase()
    const rows = cache.users.filter(
      (u) => !q || `${u.name} ${u.email} ${u.role}`.toLowerCase().includes(q),
    )
    const table = document.createElement('table')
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
        remove.title = 'Sacar de la sede'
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
          if (!window.confirm(`¿Eliminar a ${user.name}?`)) return
          await ops.deleteUser(user.id)
          flash('Usuario eliminado')
          await viewUsers()
        }),
      )
      actions.append(el('div', 'row-actions'))
      actions.firstChild.append(edit, del)
      tr.append(person, role, sedes, actions)
      body.append(tr)
    })
    table.append(head, body)
    tableWrap.replaceChildren(table)
  }

  query.addEventListener('input', renderTable)
  renderTable()
}

function buildUserForm() {
  const panel = el('div', 'panel')
  const title = el('h2', '', 'Alta / edición')
  const form = el('form', 'form')
  const id = input('hidden', 'id')
  const name = input('text', 'name', '', true)
  const email = input('email', 'email', '', true)
  const password = input('password', 'password')
  password.autocomplete = 'new-password'
  const role = select(
    'role',
    [
      { value: 'STUDENT', label: 'Alumno' },
      { value: 'PROFESSOR', label: 'Sensei' },
      { value: 'ADMIN', label: 'Admin' },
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
    role.value = user.role
    title.textContent = 'Editar cuenta'
  }
  const reset = () => {
    form.reset()
    id.value = ''
    title.textContent = 'Alta / edición'
  }
  cancel.addEventListener('click', reset)
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const data = formData(form)
    void run(async () => {
      const body = { name: data.name, email: data.email, role: data.role }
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
    cache.users.map((u) => ({ value: u.id, label: `${u.name} · ${u.email}` })),
  )
  const dojoId = select(
    'dojoId',
    cache.dojos.map((d) => ({ value: d.id, label: `${d.name} · ${d.style?.name || ''}` })),
  )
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
    field('Usuario', userId),
    field('Sede', dojoId),
    field('Perfil en el dojo', dojoRole),
    field('Grado (solo alumno)', gradeId),
    submit,
  )
  panel.append(form)

  async function fillGrades() {
    const dojo = cache.dojos.find((d) => d.id === dojoId.value)
    gradeId.replaceChildren()
    const empty = document.createElement('option')
    empty.value = ''
    empty.textContent = 'Grado inicial del estilo'
    gradeId.append(empty)
    if (!dojo?.styleId) return
    const grades = await ops.grades(dojo.styleId)
    grades.forEach((g) => {
      const o = document.createElement('option')
      o.value = g.id
      o.textContent = `${g.order}. ${g.name}`
      gradeId.append(o)
    })
  }
  dojoId.addEventListener('change', () => void fillGrades())
  void fillGrades()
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
  meta.appProfiles.forEach((p) => {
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
  const orgList = el('div', 'table-wrap')
  const orgTable = document.createElement('table')
  const oh = document.createElement('thead')
  oh.innerHTML = '<tr><th>Organización</th><th>Sedes</th></tr>'
  const ob = document.createElement('tbody')
  cache.orgs.forEach((org) => {
    const tr = document.createElement('tr')
    const name = el('td')
    name.append(el('strong', '', org.name), el('div', 'muted', org.slug))
    tr.append(name, el('td', '', String(org._count?.dojos ?? 0)))
    ob.append(tr)
  })
  orgTable.append(oh, ob)
  orgList.append(orgTable)
  orgForm.addEventListener('submit', (event) => {
    event.preventDefault()
    const data = formData(orgForm)
    void run(async () => {
      await ops.createOrganization({
        name: data.name,
        slug: data.slug || undefined,
        fullName: data.fullName || undefined,
      })
      flash('Organización creada')
      await viewSedes()
    })
  })
  orgPanel.append(orgForm, orgList)

  const dojoPanel = el('div', 'panel')
  dojoPanel.append(el('h2', '', 'Sedes'))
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
  const list = el('div', 'table-wrap')
  const table = document.createElement('table')
  const th = document.createElement('thead')
  th.innerHTML = '<tr><th>Sede</th><th>Estilo</th><th>Org</th><th>Plan</th><th>Lista</th></tr>'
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
    tb.append(tr)
  })
  table.append(th, tb)
  list.append(table)
  dojoForm.addEventListener('submit', (event) => {
    event.preventDefault()
    const data = formData(dojoForm)
    void run(async () => {
      const created = await ops.createDojo({ name: data.name, styleId: data.styleId })
      if (data.organizationId) {
        await ops.updateDojo(created.id, { organizationId: data.organizationId })
      }
      flash('Sede creada')
      await viewSedes()
    })
  })
  dojoPanel.append(dojoForm, list)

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
  const styleId = select(
    'currentStyle',
    cache.styles.map((s) => ({ value: s.id, label: `${s.name} · ${s._count?.grades ?? 0} grados` })),
  )
  const styleList = el('div', 'chips')
  cache.styles.forEach((s) => {
    const chip = el('span', 'chip', `${s.name} (${s._count?.dojos ?? 0} sedes)`)
    const del = el('button', 'btn ghost', '×')
    del.type = 'button'
    del.addEventListener('click', () =>
      run(async () => {
        if (!window.confirm(`¿Borrar estilo ${s.name}?`)) return
        await ops.deleteStyle(s.id)
        flash('Estilo eliminado')
        await viewEstilos()
      }),
    )
    chip.append(' ', del)
    styleList.append(chip)
  })
  styleForm.addEventListener('submit', (event) => {
    event.preventDefault()
    const data = formData(styleForm)
    void run(async () => {
      await ops.createStyle({ name: data.name, description: data.description || undefined })
      flash('Estilo creado')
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
  const gradeTableWrap = el('div', 'table-wrap')
  gradePanel.append(gradeForm, gradeTableWrap)

  async function renderGrades() {
    if (!styleId.value) {
      gradeTableWrap.replaceChildren(el('p', 'muted', 'Crea un estilo primero.'))
      return
    }
    const grades = await ops.grades(styleId.value)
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
      actions.append(del)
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
      await ops.createGrade({
        styleId: styleId.value,
        name: data.name,
        order: Number(data.order),
      })
      flash('Grado creado')
      gradeForm.reset()
      await renderGrades()
    })
  })
  styleId.addEventListener('change', () => void renderGrades())
  await renderGrades()

  const split = el('div', 'split')
  split.append(stylePanel, gradePanel)
  view.replaceChildren(split)
}

async function viewPlanes() {
  const [plans, dojos, inquiries] = await Promise.all([ops.plans(), ops.billingDojos(), ops.inquiries()])
  const planPanel = el('div', 'panel')
  planPanel.append(el('h2', '', 'Planes'), el('p', 'muted', 'Todas las funciones van en todos los planes. Cambia el cupo de la sede.'))
  const ptable = document.createElement('table')
  ptable.innerHTML = '<thead><tr><th>Plan</th><th>Cupo</th><th>Precio</th></tr></thead>'
  const pb = document.createElement('tbody')
  plans.forEach((p) => {
    const tr = document.createElement('tr')
    tr.append(
      el('td', '', p.name),
      el('td', '', p.maxActiveStudents == null ? 'A medida' : String(p.maxActiveStudents)),
      el('td', '', p.requiresQuote ? 'A convenir' : `$${p.priceCents.toLocaleString('es-CL')}`),
    )
    pb.append(tr)
  })
  ptable.append(pb)
  planPanel.append(el('div', 'table-wrap'))
  planPanel.lastChild.append(ptable)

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
    sel.addEventListener('change', () =>
      run(async () => {
        await ops.assignPlan(d.id, sel.value)
        flash(`Plan de ${d.name} actualizado`)
      }),
    )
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
  split.append(assignPanel, planPanel)
  view.replaceChildren(split, inq)
}

async function viewPrivacidad() {
  const rows = await ops.privacyRequests()
  const panel = el('section', 'panel')
  panel.append(
    el('h2', '', 'Solicitudes ARCO+'),
    el('p', 'muted', 'Pedidos de acceso, rectificación, cancelación y otros derechos (Ley 21.719).'),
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
      const btn = el('button', 'btn ghost', 'Marcar resuelta')
      btn.type = 'button'
      btn.addEventListener('click', () =>
        run(async () => {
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
  panel.append(table)
  view.replaceChildren(panel)
}

async function show() {
  flash('')
  renderNav()
  const session = readSession()
  if (needsAdmin(tab) && !session) {
    renderLogin()
    return
  }
  loginBox.hidden = true
  if (tab === 'sitios') return viewSitios()
  if (tab === 'usuarios') return viewUsers()
  if (tab === 'perfiles') return viewProfiles()
  if (tab === 'sedes') return viewSedes()
  if (tab === 'estilos') return viewEstilos()
  if (tab === 'planes') return viewPlanes()
  if (tab === 'privacidad') return viewPrivacidad()
}

document.querySelector('#login-form').addEventListener('submit', (event) => {
  event.preventDefault()
  const data = formData(event.currentTarget)
  void run(async () => {
    await login(data.email, data.password)
    flash('Sesión admin lista')
    tab = 'usuarios'
    await show()
  })
})

logoutBtn.addEventListener('click', () => {
  clearTokens()
  tab = 'sitios'
  void show()
})

void show()
