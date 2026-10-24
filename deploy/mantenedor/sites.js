import { MANTENEDOR } from './config.js?v=8'

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text != null) node.textContent = text
  return node
}

function formatWhen(date) {
  return new Intl.DateTimeFormat('es-CL', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date)
}

function formatNewsDate(value) {
  if (!value || Number.isNaN(new Date(value).getTime())) return ''
  return new Intl.DateTimeFormat('es-CL', {
    day: 'numeric',
    month: 'short',
  }).format(new Date(value))
}

async function probe(url) {
  const started = performance.now()
  try {
    const response = await fetch(`${window.location.origin}${url}`, { signal: AbortSignal.timeout(15000) })
    if (response.status === 401) window.location.replace('/')
    return {
      ok: response.ok,
      ms: Math.round(performance.now() - started),
      status: response.status,
      data: response.ok ? await response.json().catch(() => null) : null,
    }
  } catch {
    return { ok: false, ms: Math.round(performance.now() - started), status: 0, data: null }
  }
}

function renderCard(site) {
  const card = el('article', 'card')
  card.dataset.id = site.id
  const head = el('header', 'card-head')
  const titles = el('div')
  titles.append(el('p', 'kicker', site.kicker), el('h2', null, site.name))
  const lights = el('div', 'lights')
  site.probes.forEach((item) => {
    const pill = el('span', 'pill wait', item.label)
    pill.dataset.probe = item.url
    pill.dataset.label = item.label
    lights.append(pill)
  })
  head.append(titles, lights)
  const actions = el('div', 'actions')
  const siteLink = el('a', 'btn ghost')
  siteLink.href = site.site
  siteLink.textContent = 'Ver sitio'
  const panelLink = el('a', 'btn')
  panelLink.href = site.panel
  panelLink.textContent = site.panelLabel
  actions.append(siteLink, panelLink)
  card.append(head, el('p', 'blurb', site.blurb), actions)
  if (site.news) {
    const news = el('div', 'news')
    news.dataset.news = site.news
    news.append(el('p', 'news-label', 'Últimas noticias'), el('p', 'muted', 'Cargando…'))
    card.append(news)
  }
  return card
}

function setPill(card, url, result) {
  const pill = card.querySelector(`[data-probe="${url}"]`)
  if (!pill) return
  pill.classList.remove('wait', 'up', 'down')
  pill.classList.add(result.ok ? 'up' : 'down')
  const label = pill.dataset.label || 'Check'
  pill.title = result.ok ? `${result.ms} ms` : `Error ${result.status || 'red'}`
  pill.textContent = `${label} · ${result.ok ? result.ms + ' ms' : 'caído'}`
}

function setNews(card, items) {
  const box = card.querySelector('[data-news]')
  if (!box) return
  const label = el('p', 'news-label', 'Últimas noticias')
  box.replaceChildren(label)
  if (!items.length) {
    box.append(el('p', 'muted', 'Sin noticias publicadas.'))
    return
  }
  const list = el('ul', 'news-list')
  items.slice(0, 3).forEach((item) => {
    const li = el('li')
    li.append(el('strong', null, item.title), el('span', null, formatNewsDate(item.createdAt)))
    list.append(li)
  })
  box.append(list)
}

async function refreshCard(site, card) {
  await Promise.all(
    site.probes.map(async (item) => setPill(card, item.url, await probe(item.url))),
  )
  if (!site.news) return
  const result = await probe(site.news)
  if (!result.ok) {
    card.querySelector('[data-news]').replaceChildren(el('p', 'news-label', 'Últimas noticias'), el('p', 'muted', 'No se pudieron consultar las noticias. Intenta actualizar.'))
    return
  }
  setNews(card, Array.isArray(result.data) ? result.data : [])
}

export function mountSites(grid, stamp) {
  grid.replaceChildren()
  MANTENEDOR.sites.forEach((site) => grid.append(renderCard(site)))
  let pending
  function refresh() {
    if (pending) return pending
    pending = update().finally(() => { pending = null })
    return pending
  }
  async function update() {
    stamp.textContent = 'Consultando…'
    await Promise.all(
      MANTENEDOR.sites.map((site) => refreshCard(site, grid.querySelector(`[data-id="${site.id}"]`))),
    )
    stamp.textContent = `Actualizado a las ${formatWhen(new Date())}`
  }
  void refresh()
  return refresh
}
