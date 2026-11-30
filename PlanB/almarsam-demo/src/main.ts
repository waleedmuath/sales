import { boot, handle, blobUrls, tick, R2put, brandLogo, flush, mediaAll, cacheMedia } from './backend.ts'

/*
  Every page (all screens, or one screen alone) can hold the Salas server. Pages open in the same
  browser elect one leader (Web Locks); only the leader holds the database and the others send it their
  calls over a BroadcastChannel, so a customer tab and a cashier tab see the same orders. When the
  leader closes, another page takes over from the saved copy.
*/
const ROOT = location.href.replace(/[#?].*$/, '').replace(/[^/]*$/, '')
const BASE = 'https://almarsam.salas.demo'
const listeners: (() => void)[] = []
let logoKey = ''
let leader = false
let ready: Promise<void> | null = null
const chan: BroadcastChannel | null = (() => { try { return new BroadcastChannel('almarsam-salas-rpc') } catch { return null } })()
const pending = new Map<string, (m: any) => void>()

async function toInit(input: any, init: any) {
  const src = typeof input === 'object' && input && 'method' in input && !(input instanceof URL) ? input : null
  const method = (init?.method ?? src?.method ?? 'GET').toUpperCase()
  const headers = new Headers()
  new Headers(src?.headers ?? undefined).forEach((v, k) => headers.set(k, v))
  if (init?.headers) new Headers(init.headers).forEach((v, k) => headers.set(k, v))
  let body: any = init?.body ?? null
  if (body == null && src && method !== 'GET' && method !== 'HEAD') body = await src.arrayBuffer()
  if (typeof body === 'string') body = new TextEncoder().encode(body).buffer
  else if (body && typeof body === 'object' && !(body instanceof ArrayBuffer) && typeof body.arrayBuffer === 'function') {
    if (body.type && !headers.has('content-type')) headers.set('content-type', body.type)
    if (!headers.has('content-length') && 'size' in body) headers.set('content-length', String(body.size))
    body = await body.arrayBuffer()
  } else if (body && ArrayBuffer.isView(body)) body = body.slice().buffer
  return { method, headers: [...headers.entries()], body: method === 'GET' || method === 'HEAD' ? undefined : body }
}

async function local(path: string, i: { method: string; headers: [string, string][]; body?: ArrayBuffer }) {
  const res = await handle(new Request(BASE + path, { method: i.method, headers: i.headers, body: i.body } as any))
  if (i.method !== 'GET') { refreshLogo(); flush(); chan?.postMessage({ t: 'changed' }) }
  return res
}

function rpc(msg: any, timeout = 6000): Promise<any> {
  return new Promise((ok, no) => {
    const id = Math.random().toString(36).slice(2)
    const timer = setTimeout(() => { pending.delete(id); no(new Error('no leader')) }, timeout)
    pending.set(id, m => { clearTimeout(timer); ok(m) })
    chan!.postMessage({ ...msg, id })
  })
}

async function syncMedia() {
  if (leader || !chan) return
  try {
    const m = await rpc({ t: 'media' }, 3000)
    for (const o of m.list) cacheMedia(o.key, o.data, o.type)
    if (m.logo !== logoKey) { logoKey = m.logo; listeners.forEach(f => { try { f() } catch {} }) }
  } catch {}
}

const SALAS = {
  root: ROOT,
  introPlaying: false,
  async fetch(input: any, init: any, path: string): Promise<Response> {
    const i = await toInit(input, init)
    if (leader || !chan) { await ready; return local(path, i) }
    for (let a = 0; a < 3; a++) {
      if (leader) return local(path, i)
      try {
        const m = await rpc({ t: 'req', path, req: i })
        if (i.method !== 'GET') syncMedia()
        return new Response(m.status === 204 || m.status === 304 ? null : m.body, { status: m.status, headers: m.headers })
      } catch { await new Promise(r => setTimeout(r, 400)) }
    }
    return new Response('{"error":"offline"}', { status: 503, headers: { 'content-type': 'application/json' } })
  },
  media(name: string): string | null {
    if (name === 'emblem.png') return (logoKey && blobUrls.get(logoKey)) || ROOT + 'seed-media/almarsam-emblem.png'
    const b = blobUrls.get(name); if (b) return b
    if (/^almarsam-/.test(name)) return ROOT + 'seed-media/' + name
    return /\.(png|jpe?g|webp|mp4|svg)$/.test(name) ? ROOT + name : null
  },
  onBrand(f: () => void) { listeners.push(f) },
  onChange(f: () => void) { changeListeners.push(f) }
}
const changeListeners: (() => void)[] = []
;(window as any).SALAS = SALAS

function refreshLogo() {
  const k = brandLogo()
  if (k !== logoKey) { logoKey = k; listeners.forEach(f => { try { f() } catch {} }) }
}

async function becomeLeader(reset: boolean) {
  await boot(ROOT, { reset })
  for (const [key, file, type] of [['almarsam-emblem.png', 'seed-media/almarsam-emblem.png', 'image/png'], ['almarsam-hero.jpg', 'seed-media/almarsam-hero.jpg', 'image/jpeg']]) {
    if (!blobUrls.has(key)) { const r = await fetch(ROOT + file); if (r.ok) await R2put(key, await r.arrayBuffer(), type) }
  }
  logoKey = brandLogo()
  leader = true
  setInterval(tick, 60_000)
}

chan?.addEventListener('message', async e => {
  const m = e.data
  if (m.t === 'res' || m.t === 'mediaRes') { pending.get(m.id)?.(m); pending.delete(m.id); return }
  if (m.t === 'reset' && !leader) { location.reload(); return }
  if (m.t === 'changed') { changeListeners.forEach(f => { try { f() } catch {} }); return }
  if (!leader) return
  await ready
  if (m.t === 'doReset') { await doReset(); chan.postMessage({ t: 'res', id: m.id, status: 200, headers: [], body: new ArrayBuffer(0) }); return }
  if (m.t === 'media') { chan.postMessage({ t: 'mediaRes', id: m.id, list: mediaAll(), logo: logoKey }); return }
  if (m.t === 'req') {
    try {
      const res = await local(m.path, m.req)
      const body = await res.arrayBuffer()
      chan.postMessage({ t: 'res', id: m.id, status: res.status, headers: [...res.headers.entries()], body })
    } catch (err) {
      chan.postMessage({ t: 'res', id: m.id, status: 500, headers: [['content-type', 'application/json']], body: new TextEncoder().encode('{"error":"server error"}').buffer })
    }
  }
})

async function doReset() { await becomeLeader(true); flush(); chan?.postMessage({ t: 'reset' }) }

export async function start(reset = false) {
  if (reset) {
    if (leader) { await doReset(); return }
    try { await rpc({ t: 'doReset' }, 4000) } catch {}
    location.reload(); return
  }
  const locks = (navigator as any).locks
  if (!locks || !chan) { ready = becomeLeader(false); return ready }
  // take the lead if nobody holds it; otherwise follow, and stand in line to take over when the leader closes
  const isLeader = await new Promise<boolean>(res => {
    locks.request('almarsam-salas-leader', { ifAvailable: true }, async (lock: unknown) => {
      if (!lock) { res(false); return }
      ready = becomeLeader(false); await ready; res(true)
      return new Promise(() => {})
    }).catch(() => res(false))
  })
  if (!isLeader) {
    void locks.request('almarsam-salas-leader', async () => { ready = becomeLeader(false); await ready; return new Promise(() => {}) })
    await syncMedia()
  }
}
;(window as any).SALAS_START = start
