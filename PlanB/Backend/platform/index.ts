import { extendBy, subStatus, TRIAL_DAYS, type SubRecord } from '../../Shared/platform/status.ts'
import { newToken, safeEqual, sha256 } from '../src/lib/crypto.ts'
import { fail, HttpError, json, readJson, text } from '../src/lib/http.ts'
import { PANEL_HTML } from './panel.ts'

/*
  The platform: a small Worker of its own (npm run platform:publish), apart from every restaurant.
  Each restaurant runs its own copy of Salas (npm run live:publish -- <name>); this one only keeps the
  list of restaurants, their 14-day trial, what they paid and until when, and serves the panel at /.

    /                         the panel (Arabic), signed in with the platform key
    /api/venues ...           the panel's reads and writes (Authorization: Bearer <PLATFORM_KEY>)
    /api/status               a restaurant's Worker asks for its own status (Authorization: Bearer <slug>:<venue key>)
*/

export interface PlatformEnv { DB: D1Database; PLATFORM_KEY?: string }

const DAY = 86_400_000

interface VenueRow {
  slug: string; name: string; owner_phone: string | null; url: string | null; monthly_price: number
  trial_ends: number; paid_until: number | null; suspended: number; note: string | null; key_hash: string; created: number; last_seen: number | null
}

const record = (v: VenueRow): SubRecord => ({ trialEnds: v.trial_ends, paidUntil: v.paid_until, suspended: !!v.suspended })

const venueOut = (v: VenueRow, now: number) => ({
  slug: v.slug, name: v.name, ownerPhone: v.owner_phone, url: v.url, monthlyPrice: v.monthly_price,
  trialEnds: v.trial_ends, paidUntil: v.paid_until, suspended: !!v.suspended, note: v.note, created: v.created, lastSeen: v.last_seen,
  status: subStatus(record(v), now)
})

const bearer = (req: Request) => (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim()

function requireAdmin(req: Request, env: PlatformEnv) {
  const key = env.PLATFORM_KEY ?? ''
  if (key.length < 16 || !safeEqual(bearer(req), key)) fail(401, 'sign in')
}

const getVenue = (env: PlatformEnv, slug: string) => env.DB.prepare('SELECT * FROM venues WHERE slug = ?').bind(slug).first<VenueRow>()

const SLUG = /^[a-z0-9][a-z0-9-]{1,38}$/

async function handle(req: Request, env: PlatformEnv): Promise<Response> {
  const url = new URL(req.url)
  const now = Date.now()
  const path = url.pathname

  if (req.method === 'GET' && (path === '/' || path === '/index.html')) {
    return new Response(PANEL_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' } })
  }

  // a restaurant asks for its own status; it also tells the platform that copy is alive
  if (req.method === 'GET' && path === '/api/status') {
    const [slug, key] = bearer(req).split(':')
    const v = slug ? await getVenue(env, slug) : null
    if (!v || !key || !safeEqual(await sha256(key), v.key_hash)) fail(401, 'unknown venue')
    await env.DB.prepare('UPDATE venues SET last_seen = ? WHERE slug = ?').bind(now, v!.slug).run()
    return json({ ...subStatus(record(v!), now), name: v!.name })
  }

  if (!path.startsWith('/api/venues')) fail(404, 'not found')
  requireAdmin(req, env)

  if (req.method === 'GET' && path === '/api/venues') {
    const rows = (await env.DB.prepare('SELECT * FROM venues ORDER BY created DESC').all<VenueRow>()).results
    const pays = (await env.DB.prepare('SELECT * FROM payments ORDER BY ts DESC LIMIT 200').all<{ id: number; slug: string; ts: number; amount: number; method: string; months: number; note: string | null }>()).results
    return json({ now, venues: rows.map(v => venueOut(v, now)), payments: pays })
  }

  // a new restaurant: its trial starts today. The key is shown once; the restaurant's Worker keeps it as a secret
  if (req.method === 'POST' && path === '/api/venues') {
    const b = await readJson(req)
    const slug = text(b.slug, 40).toLowerCase()
    if (!SLUG.test(slug)) fail(400, 'bad slug')
    if (await getVenue(env, slug)) fail(409, 'exists')
    const name = text(b.name, 80) || slug
    const days = Math.min(90, Math.max(0, Math.round(Number(b.trialDays ?? TRIAL_DAYS)) || 0))
    const key = newToken()
    await env.DB.prepare('INSERT INTO venues (slug, name, owner_phone, url, monthly_price, trial_ends, suspended, note, key_hash, created) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)')
      .bind(slug, name, text(b.ownerPhone, 20) || null, text(b.url, 200) || null, Math.max(0, Number(b.monthlyPrice) || 0), now + days * DAY, text(b.note, 300) || null, await sha256(key), now).run()
    return json({ venue: venueOut((await getVenue(env, slug))!, now), key }, 201)
  }

  const m = /^\/api\/venues\/([a-z0-9-]+)(\/(payments|key))?$/.exec(path)
  if (!m) fail(404, 'not found')
  const v = (await getVenue(env, m![1])) ?? fail(404, 'unknown venue')

  // a payment the owner made (cash, CliQ, transfer): the paid time grows by whole months
  if (req.method === 'POST' && m![3] === 'payments') {
    const b = await readJson(req)
    const months = Math.round(Number(b.months))
    const amount = Number(b.amount)
    if (!(months >= 1 && months <= 24)) fail(400, 'bad months')
    if (!(amount >= 0 && amount <= 100_000)) fail(400, 'bad amount')
    const until = extendBy(record(v), months, now)
    await env.DB.batch([
      env.DB.prepare('INSERT INTO payments (slug, ts, amount, method, months, note) VALUES (?, ?, ?, ?, ?, ?)').bind(v.slug, now, Math.round(amount * 1000) / 1000, text(b.method, 20) || 'cash', months, text(b.note, 200) || null),
      env.DB.prepare('UPDATE venues SET paid_until = ?, suspended = 0 WHERE slug = ?').bind(until, v.slug)
    ])
    return json({ venue: venueOut((await getVenue(env, v.slug))!, now) })
  }

  // a new key for a restaurant (the old one stops working at once)
  if (req.method === 'POST' && m![3] === 'key') {
    const key = newToken()
    await env.DB.prepare('UPDATE venues SET key_hash = ? WHERE slug = ?').bind(await sha256(key), v.slug).run()
    return json({ key })
  }

  if (req.method === 'PUT' && !m![2]) {
    const b = await readJson(req)
    const set = {
      name: b.name !== undefined ? text(b.name, 80) || v.name : v.name,
      owner_phone: b.ownerPhone !== undefined ? text(b.ownerPhone, 20) || null : v.owner_phone,
      url: b.url !== undefined ? text(b.url, 200) || null : v.url,
      monthly_price: b.monthlyPrice !== undefined ? Math.max(0, Number(b.monthlyPrice) || 0) : v.monthly_price,
      suspended: typeof b.suspended === 'boolean' ? (b.suspended ? 1 : 0) : v.suspended,
      note: b.note !== undefined ? text(b.note, 300) || null : v.note,
      trial_ends: b.trialEnds !== undefined && Number.isFinite(Number(b.trialEnds)) ? Number(b.trialEnds) : v.trial_ends
    }
    await env.DB.prepare('UPDATE venues SET name = ?, owner_phone = ?, url = ?, monthly_price = ?, suspended = ?, note = ?, trial_ends = ? WHERE slug = ?')
      .bind(set.name, set.owner_phone, set.url, set.monthly_price, set.suspended, set.note, set.trial_ends, v.slug).run()
    return json({ venue: venueOut((await getVenue(env, v.slug))!, now) })
  }

  return fail(404, 'not found')
}

export default {
  async fetch(req: Request, env: PlatformEnv): Promise<Response> {
    try {
      return await handle(req, env)
    } catch (e) {
      if (e instanceof HttpError) return json(e.body, e.status)
      console.error(req.method, new URL(req.url).pathname, e instanceof Error ? e.stack : e)
      return json({ error: 'server error' }, 500)
    }
  }
} satisfies ExportedHandler<PlatformEnv>
