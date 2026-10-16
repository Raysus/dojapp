/* Dojirapp 1.0.1 (2) */
const CACHE = 'dojirapp-static-2'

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
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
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

  const freshFirst =
    request.mode === 'navigate' ||
    url.pathname === '/mobile-release.json' ||
    url.pathname === '/sw.js'

  if (freshFirst) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && response.type === 'basic' && request.mode === 'navigate') {
            const copy = response.clone()
            caches.open(CACHE).then((cache) => cache.put(request, copy))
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

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone()
          caches.open(CACHE).then((cache) => cache.put(request, copy))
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
  const target = new URL(event.notification.data?.url || '/', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      for (const client of windows) {
        if (!client.url.startsWith(self.location.origin)) continue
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
      if (route.origin !== self.location.origin || !(route.pathname === '/avisos' || route.pathname === '/sincronizacion' || /^\/dojos\/[^/]+\/(attendance|exams)$/.test(route.pathname)) || route.search) throw new Error('route')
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
