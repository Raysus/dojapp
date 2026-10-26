/* Dojirapp __VERSION__ (__VERSION_CODE__) */
const CACHE = 'dojirapp-static-__VERSION_CODE__-v4'

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add('/offline.html'))
      .catch(() => undefined),
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key.startsWith('dojirapp-static-') && key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return
  if (url.pathname.startsWith('/descargas/')) return

  const shellRoute = /^\/(?:dojos\/[^/]+\/(?:attendance|exams)|avisos|evaluacion|sincronizacion|login|professor|student|familia)?$/.test(url.pathname)
  const staticAsset = url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')
  const freshFirst =
    request.mode === 'navigate' ||
    url.pathname === '/mobile-release.json' ||
    url.pathname === '/sw.js'

  if (freshFirst) {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (response.ok && response.type === 'basic' && request.mode === 'navigate' && shellRoute) {
            // Shell cache keys never retain tokens or other query parameters.
            await caches.open(CACHE).then((cache) => cache.put(url.origin + url.pathname, response.clone())).catch(() => undefined)
          }
          return response
        })
        .catch(async () => {
          const cached = await caches.match(request)
          if (cached) return cached
          const canonical = await caches.match(url.origin + url.pathname)
          if (canonical) return canonical
          const offline = await caches.match('/offline.html')
          if (offline) return offline
          return new Response('Sin conexión', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          })
        }),
    )
    return
  }

  if (!staticAsset) return

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached
      return fetch(request).then(async (response) => {
        if (response.ok) {
          await caches.open(CACHE).then((cache) => cache.put(request, response.clone())).catch(() => undefined)
        }
        return response
      })
    }),
  )
})

self.addEventListener('push', (event) => {
  let payload = { title: 'Dojirapp', body: '', url: '/' }
  try {
    if (event.data) payload = { ...payload, ...event.data.json() }
  } catch {
    payload.body = event.data ? event.data.text() : ''
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: payload.url || '/' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  let target = self.location.origin + '/'
  try {
    const candidate = new URL(event.notification.data?.url || '/', self.location.origin)
    if (candidate.origin === self.location.origin) target = candidate.href
  } catch { /* Invalid notification links reopen home. */ }
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      for (const client of windows) {
        if (new URL(client.url).origin !== self.location.origin) continue
        await client.focus()
        if ('navigate' in client) await client.navigate(target)
        return
      }
      await self.clients.openWindow(target)
    }),
  )
})

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting()
  if (event.data?.type !== 'PREPARE_ATTENDANCE_SHELL') return
  const port = event.ports[0]
  event.waitUntil((async () => {
    try {
      const route = new URL(event.data.route, self.location.origin)
      if (route.origin !== self.location.origin || !(route.pathname === '/evaluacion' || route.pathname === '/avisos' || route.pathname === '/sincronizacion' || /^\/dojos\/[^/]+\/(attendance|exams)$/.test(route.pathname)) || route.search) throw new Error('route')
      const urls = (event.data.assets ?? []).map(value => new URL(value, self.location.origin))
      if (urls.some(url => url.origin !== self.location.origin || !url.pathname.startsWith('/assets/'))) throw new Error('asset')
      const cache = await caches.open(CACHE)
      await cache.addAll([...urls.map(url => url.href), route.href, self.location.origin + '/'])
      port?.postMessage({ ok: true })
    } catch {
      port?.postMessage({ ok: false })
    }
  })())
})
