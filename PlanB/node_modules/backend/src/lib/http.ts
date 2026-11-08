/** A refusal with its HTTP status. Thrown anywhere in a handler, it becomes the answer. */
export class HttpError extends Error {
  status: number
  body: Record<string, unknown>
  constructor(status: number, error: string, extra: Record<string, unknown> = {}) {
    super(error)
    this.status = status
    this.body = { error, ...extra }
  }
}

export const fail = (status: number, error: string, extra?: Record<string, unknown>): never => { throw new HttpError(status, error, extra) }

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } })
}

/**
 * An answer the screens poll for. `rev` names the version of what it shows: a screen that sends it back
 * in If-None-Match gets a bodiless 304, so polling an unchanged branch costs one row read.
 */
export function versioned(req: Request, rev: string | number, body: () => Promise<unknown> | unknown): Promise<Response> | Response {
  const etag = `"${rev}"`
  if (req.headers.get('If-None-Match') === etag) return new Response(null, { status: 304, headers: { ETag: etag, 'Cache-Control': 'no-cache' } })
  return Promise.resolve(body()).then(b => json(b, 200, { ETag: etag, 'Cache-Control': 'no-cache' }))
}

export async function readJson(req: Request, max = 64_000): Promise<Record<string, unknown>> {
  const text = await req.text()
  if (text.length > max) fail(413, 'too large')
  if (!text) return {}
  try {
    const v = JSON.parse(text) as unknown
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : fail(400, 'bad request')
  } catch {
    return fail(400, 'bad request')
  }
}

/* ---------- reading what a request sent ---------- */

export const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
export const num = (v: unknown, min: number, max: number): number | null => {
  const n = typeof v === 'string' && v.trim() === '' ? NaN : Number(v)
  return Number.isFinite(n) && n >= min && n <= max ? n : null
}
export const list = (v: unknown, allowed?: readonly string[], max = 50): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && (!allowed || allowed.includes(x))))].slice(0, max) : []

/* ---------- routing ---------- */

export interface Ctx<E> {
  req: Request
  env: E
  url: URL
  params: Record<string, string>
  exec: ExecutionContext
}

type Handler<E> = (c: Ctx<E>) => Promise<Response> | Response

export class Router<E> {
  private routes: { method: string; parts: string[]; handler: Handler<E> }[] = []

  on(method: string, path: string, handler: Handler<E>) {
    this.routes.push({ method, parts: path.split('/').filter(Boolean), handler })
    return this
  }
  get(path: string, h: Handler<E>) { return this.on('GET', path, h) }
  post(path: string, h: Handler<E>) { return this.on('POST', path, h) }
  put(path: string, h: Handler<E>) { return this.on('PUT', path, h) }
  del(path: string, h: Handler<E>) { return this.on('DELETE', path, h) }

  /** The handler for a request, or null when no route matches. `:name` matches one part, `*name` the rest. */
  match(method: string, pathname: string): { handler: Handler<E>; params: Record<string, string> } | null {
    const parts = pathname.split('/').filter(Boolean).map(p => { try { return decodeURIComponent(p) } catch { return p } })
    for (const r of this.routes) {
      if (r.method !== method && !(method === 'HEAD' && r.method === 'GET')) continue
      const params: Record<string, string> = {}
      let ok = true
      for (let i = 0; i < r.parts.length; i++) {
        const p = r.parts[i]
        if (p.startsWith('*')) { params[p.slice(1)] = parts.slice(i).join('/'); ok = parts.length > i; break }
        if (i >= parts.length) { ok = false; break }
        if (p.startsWith(':')) params[p.slice(1)] = parts[i]
        else if (p !== parts[i]) { ok = false; break }
        if (i === r.parts.length - 1 && parts.length !== r.parts.length) ok = false
      }
      if (ok) return { handler: r.handler, params }
    }
    return null
  }
}
