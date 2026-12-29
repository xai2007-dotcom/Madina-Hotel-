// Lets the installed app open without internet. Pages come from the network first, so updates show up
// on the next open. Built files have a hash in their name and never change, so the cache is safe for them.
const CACHE = 'madina-v1'

const SHELL = ['./pulse.js', './manifest.webmanifest', './logo.png', './logo-pot.png', './logo-lid.png', './icon-192.png']

/** Store the page, the script and style it names, and the logo, so one visit is enough to work offline. */
async function precache() {
  const page = await fetch('./', { cache: 'no-cache' })
  const built = [...(await page.clone().text()).matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => m[1])
  const cache = await caches.open(CACHE)
  await cache.put('./', page)
  await cache.addAll([...built, ...SHELL])
}

self.addEventListener('install', (e) => {
  self.skipWaiting()
  e.waitUntil(precache())
})
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

self.addEventListener('fetch', (e) => {
  const { request } = e
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return
  e.respondWith(request.url.includes('/assets/') ? cacheFirst(request) : networkFirst(request))
})

self.addEventListener('push', (e) => {
  const { title, body, tag } = e.data.json()
  const show = async () => {
    // One sound is easy to miss, so it comes again until someone opens it, swipes it away or answers in the app.
    for (let i = 0; i < 5; i++) {
      if (i && !(await self.registration.getNotifications({ tag })).length) return
      // With the app on screen its own bell rings, so the notification stays quiet.
      const open = (await self.clients.matchAll({ type: 'window' })).some((c) => c.visibilityState === 'visible')
      await self.registration.showNotification(title, {
        body, tag, icon: './icon-192.png', badge: './icon-192.png', renotify: !open, silent: open, requireInteraction: true,
        ...(!open && { vibrate: [800, 200, 800, 200, 800, 200, 800] }),
      })
      if (open) return
      await new Promise((done) => setTimeout(done, 5000))
    }
  }
  e.waitUntil(show())
})
self.addEventListener('notificationclick', (e) => {
  const page = e.notification.tag.startsWith('new-') ? './#/kitchen' : './#/waiter'
  e.notification.close()
  const show = async () => {
    const [open] = await self.clients.matchAll({ type: 'window' })
    return open ? open.focus() : self.clients.openWindow(page)
  }
  e.waitUntil(show())
})

async function save(request, response) {
  if (response.ok) await (await caches.open(CACHE)).put(request, response.clone())
  return response
}
async function cacheFirst(request) {
  return (await caches.match(request, { ignoreVary: true })) ?? save(request, await fetch(request))
}
async function networkFirst(request) {
  const fresh = fetch(request).then((response) => save(request, response))
  const saved = await caches.match(request, { ignoreSearch: true, ignoreVary: true })
  if (!saved) return fresh
  // On a slow network open the saved copy. The new one is kept for next time.
  const late = new Promise((done) => setTimeout(done, 1200, saved))
  return Promise.race([fresh.catch(() => saved), late])
}
