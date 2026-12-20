// The production build injects a cache revision and static asset list.
const cacheName = 'shike-__REVISION__'
const assets = ['__ASSETS__']
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.addAll(assets))
      .then(() => self.skipWaiting()),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names.filter((n) => n.startsWith('shike-') && n !== cacheName).map((n) => caches.delete(n)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/'))
    return
  const path = event.request.mode === 'navigate' ? '/index.html' : url.pathname
  if (assets.includes(path))
    event.respondWith(
      caches
        .open(cacheName)
        .then((cache) => cache.match(path))
        .then((r) => r || fetch(event.request)),
    )
})
