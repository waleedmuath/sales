import type { Env } from '../env.ts'
import { newToken, safeEqual } from '../lib/crypto.ts'
import { all, first, run } from '../lib/db.ts'
import { fail, json, readJson, text, type Ctx, type Router } from '../lib/http.ts'
import { getSettings } from '../lib/settings.ts'
import { getCustomer } from '../store/customers.ts'
import { appleReady, buildPkpass, pushApple } from './apple.ts'
import { googleReady, googleSaveUrl, updateGoogle } from './google.ts'
import { publicImage } from './images.ts'
import type { PassContext } from './words.ts'

/*
  The loyalty card in the guest's phone wallet. One record per member (passes): the token Apple's web
  service is checked with, when the pass last changed, and the café's latest message. Whenever a
  member's stamps change, or the owner sends a message, `passChanged` brings both wallets up to date.
*/

export const walletReady = (env: Env) => ({ apple: appleReady(env), google: googleReady(env) })

interface PassRow { member_id: string; auth_token: string; updated: number; message: string | null; google: number; apple: number }

async function passOf(env: Env, member: string): Promise<PassRow> {
  const row = await first<PassRow>(env, 'SELECT * FROM passes WHERE member_id = ?', member)
  if (row) return row
  const fresh: PassRow = { member_id: member, auth_token: newToken(), updated: Date.now(), message: null, google: 0, apple: 0 }
  await run(env, 'INSERT OR IGNORE INTO passes (member_id, auth_token, updated) VALUES (?, ?, ?)', member, fresh.auth_token, fresh.updated)
  return (await first<PassRow>(env, 'SELECT * FROM passes WHERE member_id = ?', member)) ?? fresh
}

/** What every pass shows near a branch: the running nearby campaign's words, or the default ones. */
async function locations(env: Env, lang: 'ar' | 'en'): Promise<PassContext['locations']> {
  const s = await getSettings(env)
  const campaign = await first<{ message_ar: string; message_en: string }>(env, `SELECT message_ar, message_en FROM campaigns WHERE kind = 'nearby' AND active = 1 ORDER BY created DESC LIMIT 1`)
  const textFor = campaign ? (lang === 'en' ? campaign.message_en : campaign.message_ar) : lang === 'en' ? s.nearbyEn : s.nearbyAr
  const rows = await all<{ lat: number; lng: number }>(env, 'SELECT lat, lng FROM branches WHERE lat IS NOT NULL AND lng IS NOT NULL ORDER BY created LIMIT 10')
  return rows.map(r => ({ lat: r.lat, lng: r.lng, text: textFor }))
}

async function contextOf(env: Env, member: string, lang: 'ar' | 'en'): Promise<PassContext & { row: PassRow }> {
  const row = await passOf(env, member)
  return { row, authToken: row.auth_token, message: row.message, locations: await locations(env, lang) }
}

/** The guest's "Add to Apple Wallet" and "Add to Google Wallet" links, or null where that wallet is not set up. */
export async function walletLinks(env: Env, member: string): Promise<{ apple: string | null; google: string | null }> {
  const ready = walletReady(env)
  if (!ready.apple && !ready.google) return { apple: null, google: null }
  const row = await passOf(env, member)
  const base = `${env.PUBLIC_URL}/wallet`
  return {
    apple: ready.apple ? `${base}/apple/pass/${member}?k=${row.auth_token}` : null,
    google: ready.google ? `${base}/google/save/${member}?k=${row.auth_token}` : null
  }
}

/**
 * The passes of these members changed (stamps, or a message from the café). Apple phones are pushed
 * to fetch again; Google objects are rewritten. With `notify`, both show it as a notification.
 */
export async function passChanged(env: Env, members: string[], notify?: { title: string; body: string; id: string }): Promise<{ apple: number; google: number; failed: number }> {
  if (!members.length) return { apple: 0, google: 0, failed: 0 }
  const now = Date.now()
  const holders = await all<PassRow>(env, 'SELECT * FROM passes WHERE member_id IN (SELECT value FROM json_each(?))', JSON.stringify(members))
  if (!holders.length) return { apple: 0, google: 0, failed: 0 }
  const ids = holders.map(h => h.member_id)
  const message = notify ? `${notify.title}\n${notify.body}` : null
  await run(env, `UPDATE passes SET updated = ?${message ? ', message = ?' : ''} WHERE member_id IN (SELECT value FROM json_each(?))`, ...(message ? [now, message] : [now]), JSON.stringify(ids))
  let failed = 0
  let apple = 0
  if (appleReady(env)) {
    const pushed = await pushApple(env, holders.filter(h => h.apple).map(h => h.member_id))
    apple = pushed.sent
    failed += pushed.failed
  }
  let google = 0
  if (googleReady(env)) {
    for (const h of holders.filter(x => x.google)) {
      try {
        const c = await getCustomer(env, h.member_id)
        const ctx = await contextOf(env, h.member_id, c.lang)
        if (await updateGoogle(env, c, { ...ctx, message: message ?? ctx.message }, notify)) google++
      } catch (e) {
        failed++
        console.error('google wallet', h.member_id, e instanceof Error ? e.message : e)
      }
    }
  }
  return { apple, google, failed }
}

async function checkPassToken(c: Ctx<Env>, member: string, given: string): Promise<PassRow> {
  const row = await first<PassRow>(c.env, 'SELECT * FROM passes WHERE member_id = ?', member)
  if (!row || !safeEqual(given, row.auth_token)) fail(401, 'unauthorized')
  return row!
}

const appleAuth = (c: Ctx<Env>) => (c.req.headers.get('Authorization') ?? '').replace(/^ApplePass\s+/, '')

async function pkpassResponse(c: Ctx<Env>, member: string, row: PassRow): Promise<Response> {
  const customer = await getCustomer(c.env, member)
  const ctx = await contextOf(c.env, member, customer.lang)
  const file = await buildPkpass(c.env, customer, ctx)
  return new Response(file, {
    headers: { 'Content-Type': 'application/vnd.apple.pkpass', 'Content-Disposition': `attachment; filename="marouf-${member}.pkpass"`, 'Last-Modified': new Date(row.updated).toUTCString(), 'Cache-Control': 'no-store' }
  })
}

export function walletRoutes(r: Router<Env>) {
  /** The guest's "Add to Apple Wallet": the .pkpass itself. */
  r.get('/wallet/apple/pass/:member', async c => {
    if (!appleReady(c.env)) fail(503, 'apple wallet not set up')
    const row = await checkPassToken(c, c.params.member, text(c.url.searchParams.get('k'), 100))
    return pkpassResponse(c, c.params.member, row)
  })

  /** The guest's "Add to Google Wallet": a signed save link. */
  r.get('/wallet/google/save/:member', async c => {
    if (!googleReady(c.env)) fail(503, 'google wallet not set up')
    await checkPassToken(c, c.params.member, text(c.url.searchParams.get('k'), 100))
    const customer = await getCustomer(c.env, c.params.member)
    const ctx = await contextOf(c.env, customer.id, customer.lang)
    await run(c.env, 'UPDATE passes SET google = 1 WHERE member_id = ?', customer.id)
    return Response.redirect(await googleSaveUrl(c.env, customer, ctx), 302)
  })

  /** Pictures Google Wallet loads by address. */
  r.get('/wallet/assets/:file', async c => {
    const data = await publicImage(c.env, c.params.file)
    return data ? new Response(data, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' } }) : fail(404, 'not found')
  })

  /* ---------- Apple's PassKit web service (developer.apple.com/documentation/walletpasses) ---------- */

  r.post('/wallet/apple/v1/devices/:device/registrations/:type/:serial', async c => {
    if (c.params.type !== c.env.APPLE_PASS_TYPE_ID) fail(404, 'unknown pass type')
    await checkPassToken(c, c.params.serial, appleAuth(c))
    const body = await readJson(c.req)
    const pushToken = text(body.pushToken, 200)
    if (!pushToken) fail(400, 'pushToken required')
    const existed = await first(c.env, 'SELECT 1 FROM apple_registrations WHERE device_id = ? AND serial = ?', c.params.device, c.params.serial)
    await run(c.env, 'INSERT INTO apple_registrations (device_id, serial, push_token, created) VALUES (?, ?, ?, ?) ON CONFLICT(device_id, serial) DO UPDATE SET push_token = excluded.push_token', c.params.device, c.params.serial, pushToken, Date.now())
    await run(c.env, 'UPDATE passes SET apple = 1 WHERE member_id = ?', c.params.serial)
    return new Response(null, { status: existed ? 200 : 201 })
  })

  r.del('/wallet/apple/v1/devices/:device/registrations/:type/:serial', async c => {
    await checkPassToken(c, c.params.serial, appleAuth(c))
    await run(c.env, 'DELETE FROM apple_registrations WHERE device_id = ? AND serial = ?', c.params.device, c.params.serial)
    return new Response(null, { status: 200 })
  })

  r.get('/wallet/apple/v1/devices/:device/registrations/:type', async c => {
    const since = Number(c.url.searchParams.get('passesUpdatedSince') ?? 0) || 0
    const rows = await all<{ serial: string; updated: number }>(c.env,
      'SELECT r.serial, p.updated FROM apple_registrations r JOIN passes p ON p.member_id = r.serial WHERE r.device_id = ? AND p.updated > ?', c.params.device, since)
    if (!rows.length) return new Response(null, { status: 204 })
    return json({ serialNumbers: rows.map(x => x.serial), lastUpdated: String(Math.max(...rows.map(x => x.updated))) })
  })

  r.get('/wallet/apple/v1/passes/:type/:serial', async c => {
    if (c.params.type !== c.env.APPLE_PASS_TYPE_ID) fail(404, 'unknown pass type')
    const row = await checkPassToken(c, c.params.serial, appleAuth(c))
    const since = Date.parse(c.req.headers.get('If-Modified-Since') ?? '')
    if (Number.isFinite(since) && Math.floor(row.updated / 1000) * 1000 <= since) return new Response(null, { status: 304 })
    return pkpassResponse(c, c.params.serial, row)
  })

  r.post('/wallet/apple/v1/log', async c => {
    const body = await readJson(c.req)
    console.log('apple wallet log', JSON.stringify(body.logs ?? []).slice(0, 2000))
    return new Response(null, { status: 200 })
  })
}
