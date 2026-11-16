import type { Env } from '../env.ts'
import { fail, json, type Ctx, type Router } from '../lib/http.ts'
import { getSettings } from '../lib/settings.ts'
import { customBrand, initialEmblem } from '../../../Shared/brand/types.ts'

/*
  Pictures, videos and music the café uploads (screens, menu photos, the sound system), kept in R2 and served at /media/<name>.
  A name that is not in R2 falls back to the built apps' own files, so /media/banner.mp4 is the brand
  film that ships with Client until someone uploads a newer one under the same name.
*/

const TYPES: Record<string, string> = {
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  glb: 'model/gltf-binary',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', wav: 'audio/wav'
}
const MAX_BYTES = 200 * 1024 * 1024

const safeName = (raw: string) => {
  const base = raw.split(/[\\/]/).pop() ?? ''
  const dot = base.lastIndexOf('.')
  const ext = dot > 0 ? base.slice(dot + 1).toLowerCase() : ''
  const stem = (dot > 0 ? base.slice(0, dot) : base).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'file'
  return TYPES[ext] ? { name: `${stem}-${Date.now().toString(36)}.${ext}`, type: TYPES[ext] } : null
}

/** Stores the request's raw body (a file, up to 200 MB). SVG and anything that is not a picture, video or song is refused. */
export async function saveUpload(c: Ctx<Env>): Promise<Response> {
  const file = safeName(c.url.searchParams.get('name') ?? '')
  if (!file) return fail(415, 'only pictures, videos and music')
  const size = Number(c.req.headers.get('Content-Length') ?? 0)
  if (size > MAX_BYTES) fail(413, 'too large')
  if (!c.req.body) fail(400, 'empty')
  await c.env.MEDIA.put(file.name, c.req.body, { httpMetadata: { contentType: file.type } })
  return json({ ok: true, src: `/media/${file.name}` })
}

export function mediaRoutes(r: Router<Env>) {
  r.get('/media/:name', async c => {
    const name = c.params.name
    if (!/^[\w.-]+$/.test(name)) fail(404, 'not found')
    // the venue's logo: every app asks for /media/emblem.png and gets what the owner uploaded, or the built-in one
    if (name === 'emblem.png') {
      const brand = (await getSettings(c.env)).brand
      const logo = brand.logo.replace('/media/', '')
      const own = logo ? await c.env.MEDIA.get(logo) : null
      if (own) {
        const h = new Headers()
        own.writeHttpMetadata(h)
        h.set('Cache-Control', 'no-cache')
        h.set('ETag', own.httpEtag)
        return new Response(own.body, { headers: h })
      }
      // a venue of its own with no logo yet gets its initial, not the demo venue's emblem
      if (customBrand(brand)) return new Response(initialEmblem(brand), { headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-cache' } })
      return c.env.ASSETS.fetch(new Request(new URL('/emblem.png', c.url), c.req))
    }
    const range = c.req.headers.get('Range')
    const obj = await c.env.MEDIA.get(name, range ? { range: c.req.headers } : undefined)
    if (!obj) return c.env.ASSETS.fetch(new Request(new URL(`/${name}`, c.url), c.req))
    const headers = new Headers()
    obj.writeHttpMetadata(headers)
    headers.set('ETag', obj.httpEtag)
    headers.set('Accept-Ranges', 'bytes')
    headers.set('Cache-Control', 'public, max-age=86400')
    if (range && obj.range && 'offset' in obj.range) {
      const offset = obj.range.offset ?? 0
      const length = obj.range.length ?? obj.size - offset
      headers.set('Content-Range', `bytes ${offset}-${offset + length - 1}/${obj.size}`)
      return new Response(obj.body, { status: 206, headers })
    }
    return new Response(obj.body, { headers })
  })
}
