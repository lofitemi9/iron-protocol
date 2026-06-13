/* Iron Protocol — Service Worker */
const CACHE_NAME = 'iron-protocol-v3'

// Install — cache static shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache =>
      cache.addAll(['/']).catch(() => {})
    )
  )
  self.skipWaiting()
})

// Activate — clean old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  )
  self.clients.claim()
})

// Fetch — only handle same-origin requests; let cross-origin (TF.js, CDNs, APIs)
// pass through unmodified so the browser uses the page's CSP, not the SW's.
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin) return // pass cross-origin through
  if (event.request.url.includes('/api/')) return  // never cache API routes
  // Large media files must stream directly — caching them causes TypeError when
  // the network fetch rejects and the cache returns undefined (not a Response).
  if (/\.(mp4|webm|mov|ogg|ogv)$/i.test(url.pathname)) return
  event.respondWith(
    fetch(event.request).catch(() =>
      caches.match(event.request).then(cached => cached || new Response('', { status: 408, statusText: 'Offline' }))
    )
  )
})

// Push notification — Anima proactive event
self.addEventListener('push', (event) => {
  if (!event.data) return
  let payload = { title: 'Anima', body: 'Dispatch incoming, sir.', url: '/' }
  try { payload = { ...payload, ...event.data.json() } } catch { /* use defaults */ }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body:  payload.body,
      icon:  '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag:   'alfred-proactive',
      renotify: true,
      data: { url: payload.url },
    })
  )
})

// Notification click — focus or open the app
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = event.notification.data?.url || '/alfred'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
      const match = clients.find(c => c.url.includes(self.location.origin))
      if (match) { match.focus(); match.postMessage({ type: 'alfred:proactive', url }) }
      else self.clients.openWindow(url)
    })
  )
})
