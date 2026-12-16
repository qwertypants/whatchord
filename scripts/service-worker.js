const scope = self.registration.scope
const cachePrefix = 'whatchord:' + scope + ':'
const cacheName = cachePrefix + release.version
const assets = new Map(release.assets.map(([path, integrity]) => [new URL(path, scope).href, integrity]))
const index = new URL('index.html', scope).href

self.addEventListener('install', event => {
  // A partial or mixed deployment cannot replace a working offline release.
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName)
    const requests = [...assets].map(([url, integrity]) => new Request(url, {
      cache: 'reload',
      integrity,
    }))
    await cache.addAll(requests)
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    await Promise.all(names
      .filter(name => name.startsWith(cachePrefix) && name !== cacheName)
      .map(name => caches.delete(name)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  const isStart = request.mode === 'navigate' &&
    (url.origin + url.pathname === scope || url.origin + url.pathname === index)
  const key = isStart ? index : request.url
  if (!assets.has(key)) return

  event.respondWith((async () => {
    const cache = await caches.open(cacheName)
    return (await cache.match(key, { ignoreVary: true })) ?? fetch(request)
  })())
})
