// The real unified Salas Worker, running inside the browser page: D1 on sql.js, R2 in memory, assets from the page's folder.
import initSqlJs from 'sql.js/dist/sql-asm.js'
import worker from '../../unified/Backend/src/index.ts'

declare const __SEED_SQL__: string
type P = string | number | null | Uint8Array
const clean = (a: unknown[]): P[] => a.map(v => v === undefined ? null : typeof v === 'boolean' ? Number(v) : v as P)

let db: any
let dirty = false
const markDirty = () => { dirty = true }

class Stmt {
  constructor(public sql: string, public args: P[] = []) {}
  bind(...a: unknown[]) { return new Stmt(this.sql, clean(a)) }
  rows(): Record<string, unknown>[] {
    const s = db.prepare(this.sql); s.bind(this.args as any)
    const out: Record<string, unknown>[] = []
    while (s.step()) out.push(s.getAsObject())
    s.free(); return out
  }
  async first<T>(col?: string): Promise<T | null> { const r = this.rows()[0]; if (!r) return null; return (col ? r[col] : r) as T }
  async all<T>() { const r = this.rows(); if (!/^\s*select/i.test(this.sql)) markDirty(); return { results: r as T[], success: true, meta: {} } }
  async run() {
    this.rows(); markDirty()
    const changes = db.getRowsModified()
    const last = db.exec('SELECT last_insert_rowid() AS id')[0]?.values[0][0] ?? 0
    return { results: [], success: true, meta: { changes, last_row_id: Number(last) } }
  }
  async raw() { const s = db.prepare(this.sql); s.bind(this.args as any); const o: unknown[][] = []; while (s.step()) o.push(s.get()); s.free(); return o }
}
const D1 = {
  prepare: (sql: string) => new Stmt(sql),
  async batch(list: Stmt[]) {
    db.exec('BEGIN')
    try { const out = []; for (const s of list) out.push(await s.all()); db.exec('COMMIT'); markDirty(); return out }
    catch (e) { db.exec('ROLLBACK'); throw e }
  },
  async exec(sql: string) { db.exec(sql); markDirty(); return { count: 1, duration: 0 } }
}

// R2 in memory; each object also gets a blob: address so <img src> can show it at once
const objects = new Map<string, { data: Uint8Array; type: string; etag: string }>()
export const blobUrls = new Map<string, string>()
const r2obj = (key: string, o: { data: Uint8Array; type: string; etag: string }, range?: { offset: number; length: number }) => {
  const data = range ? o.data.slice(range.offset, range.offset + range.length) : o.data
  return {
    key, size: o.data.byteLength, etag: o.etag, httpEtag: `"${o.etag}"`, range,
    httpMetadata: { contentType: o.type },
    body: new Blob([data]).stream(),
    writeHttpMetadata(h: Headers) { h.set('Content-Type', o.type) },
    arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
    text: async () => new TextDecoder().decode(data)
  }
}
async function toBytes(v: any): Promise<Uint8Array> {
  if (v == null) return new Uint8Array()
  if (typeof v === 'string') return new TextEncoder().encode(v)
  if (v instanceof Uint8Array) return v
  if (v instanceof ArrayBuffer) return new Uint8Array(v)
  if (ArrayBuffer.isView(v)) return new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
  if (typeof v.arrayBuffer === 'function') return new Uint8Array(await v.arrayBuffer())
  return new Uint8Array(await new Response(v).arrayBuffer())
}
const R2 = {
  async put(key: string, value: any, opts?: any) {
    const data = await toBytes(value)
    const type = opts?.httpMetadata?.contentType ?? 'application/octet-stream'
    const o = { data, type, etag: Math.random().toString(36).slice(2) }
    objects.set(key, o)
    const old = blobUrls.get(key); if (old) URL.revokeObjectURL(old)
    blobUrls.set(key, URL.createObjectURL(new Blob([data], { type })))
    saveMedia(key, o)
    return r2obj(key, o)
  },
  async get(key: string, opts?: any) {
    const o = objects.get(key); if (!o) return null
    let range: any
    const h = opts?.range?.get?.('Range')
    const m = h && /bytes=(\d+)-(\d*)/.exec(h)
    if (m) { const s = +m[1], e = m[2] ? +m[2] : o.data.byteLength - 1; range = { offset: s, length: e - s + 1 } }
    return r2obj(key, o, range)
  },
  async head(key: string) { const o = objects.get(key); return o ? r2obj(key, o) : null },
  async delete(keys: string | string[]) { for (const k of [keys].flat()) { objects.delete(k); delMedia(k) } },
  async list() { return { objects: [...objects.keys()].map(key => ({ key, size: objects.get(key)!.data.byteLength })), truncated: false } }
}

let ROOT = ''
const ASSETS = { fetch: (req: Request | string) => { const u = new URL(typeof req === 'string' ? req : req.url); return fetch(ROOT + u.pathname.replace(/^\//, '')) } }

const env: any = {
  DB: D1, MEDIA: R2, ASSETS,
  PUBLIC_URL: 'https://almarsam.salas.demo', ENVIRONMENT: 'development', SMS_PROVIDER: 'console', SMS_SENDER: 'Almarsam',
  COUNTRY_CODE: '962', OWNER_PHONES: '+962790000001', DEV_OTP: '123456', TABLE_CHECK: 'on',
  APPLE_PASS_TYPE_ID: '', APPLE_TEAM_ID: '', GOOGLE_WALLET_ISSUER_ID: ''
}
const exec = { waitUntil: (p: Promise<unknown>) => { Promise.resolve(p).catch(e => console.warn('bg', e)) }, passThroughOnException() {} }

// ---- keeping this viewer's state between visits (IndexedDB; works without it too)
const IDB = 'almarsam-salas-v4'
let idb: IDBDatabase | null = null
const openIdb = () => new Promise<IDBDatabase | null>(ok => {
  try { const r = indexedDB.open(IDB, 1); r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('media') }; r.onsuccess = () => ok(r.result); r.onerror = () => ok(null) } catch { ok(null) }
})
const idbGet = (store: string, key: string) => new Promise<any>(ok => { if (!idb) return ok(undefined); try { const q = idb.transaction(store).objectStore(store).get(key); q.onsuccess = () => ok(q.result); q.onerror = () => ok(undefined) } catch { ok(undefined) } })
const idbAll = (store: string) => new Promise<[string, any][]>(ok => { if (!idb) return ok([]); try { const out: [string, any][] = []; const c = idb.transaction(store).objectStore(store).openCursor(); c.onsuccess = () => { const cur = c.result; if (cur) { out.push([cur.key as string, cur.value]); cur.continue() } else ok(out) }; c.onerror = () => ok([]) } catch { ok([]) } })
const idbPut = (store: string, key: string, v: any) => { try { idb?.transaction(store, 'readwrite').objectStore(store).put(v, key) } catch {} }
function saveMedia(k: string, o: any) { idbPut('media', k, o) }
function delMedia(k: string) { try { idb?.transaction('media', 'readwrite').objectStore('media').delete(k) } catch {} }
export function flush() { if (dirty && db) { dirty = false; idbPut('kv', 'db', db.export()) } }
setInterval(flush, 400)
addEventListener('pagehide', flush)

export async function boot(root: string, opts: { reset?: boolean } = {}) {
  ROOT = root
  const SQL = await initSqlJs()
  idb = await openIdb()
  const saved = opts.reset ? null : await idbGet('kv', 'db')
  if (saved) {
    db = new SQL.Database(saved)
    for (const [k, o] of await idbAll('media')) { objects.set(k, o); blobUrls.set(k, URL.createObjectURL(new Blob([o.data], { type: o.type }))) }
  } else {
    db = new SQL.Database()
    db.exec(__SEED_SQL__)
    objects.clear(); for (const u of blobUrls.values()) URL.revokeObjectURL(u); blobUrls.clear()
    if (idb) { try { const t = idb.transaction(['media'], 'readwrite'); t.objectStore('media').clear() } catch {} }
    dirty = true
  }
  db.exec('PRAGMA foreign_keys = ON')
}

export async function handle(req: Request): Promise<Response> {
  return worker.fetch(req, env, exec as any)
}
export async function tick() { try { await (worker as any).scheduled({}, env, exec) } catch (e) { console.warn(e) } }
export const R2put = (k: string, data: ArrayBuffer, type: string) => R2.put(k, data, { httpMetadata: { contentType: type } })
export function brandLogo(): string {
  try { const r = db.exec("SELECT value FROM settings WHERE key = 'brand'")[0]; const b = JSON.parse(r.values[0][0]); return String(b.logo || '').replace('/media/', '') } catch { return '' }
}

export function mediaAll() { return [...objects.entries()].map(([key, o]) => ({ key, type: o.type, data: o.data })) }
export function cacheMedia(key: string, data: Uint8Array, type: string) {
  if (blobUrls.has(key)) return
  blobUrls.set(key, URL.createObjectURL(new Blob([data], { type })))
}
