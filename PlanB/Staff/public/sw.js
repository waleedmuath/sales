/*
  Keeps the staff screens opening when the internet drops. The app itself (its page, scripts, styles,
  fonts and the logo) is kept on the device the first time it loads; with no connection the screen still
  opens from that copy, and the till keeps orders on the device until the connection is back
  (shared/outbox.ts). Nothing from /api is kept here: live data always comes from the Backend.
*/
const CACHE = 'salas-staff-v1'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k)
  await self.clients.claim()
})()))

const keep = async (req, res) => {
  if (res && res.ok && (res.type === 'basic' || res.type === 'cors')) (await caches.open(CACHE)).put(req, res.clone())
  return res
}

self.addEventListener('fetch', e => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.pathname.startsWith('/api/')) return
  const page = req.mode === 'navigate'
  const asset = url.pathname.startsWith('/staff/assets/') || url.hostname.endsWith('fonts.gstatic.com') || url.hostname.endsWith('fonts.googleapis.com') || url.pathname === '/media/emblem.png'
  if (page) {
    // the page: the newest when online, the kept copy when not
    e.respondWith(fetch(req).then(res => keep(new Request(url.origin + '/staff/'), res)).catch(async () =>
      (await caches.match(new Request(url.origin + '/staff/'))) ?? new Response('Offline', { status: 503 })))
  } else if (asset) {
    // scripts and styles have their content in their name, so a kept copy is always right
    e.respondWith(caches.match(req).then(hit => hit ?? fetch(req).then(res => keep(req, res))))
  }
})
