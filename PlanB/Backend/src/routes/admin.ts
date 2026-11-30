import { subscription } from '../lib/subscription.ts'
import { isBranchId, timeId } from '../../../Shared/ids.ts'
import { audit, auditLines } from '../store/audit.ts'
import { maskPhone } from '../../../Shared/customers/logic.ts'
import { parseMenu } from '../../../Shared/menu/logic.ts'
import { UNITS } from '../../../Shared/inventory/types.ts'
import { STARTING_TABLES, type BranchTable } from '../../../Shared/tables/types.ts'
import { buildSummary } from '../../../Shared/branch/summary.ts'
import { MAX_SUMMARY_DAYS } from '../../../Shared/branch/types.ts'
import { CAMERA_FRESH_MS } from '../../../Shared/cameras/types.ts'
import type { Env } from '../env.ts'
import { requireOwner } from '../lib/auth.ts'
import { newToken } from '../lib/crypto.ts'
import { all, batch, first, parse, run, stmt } from '../lib/db.ts'
import { fail, json, list, num, readJson, text, type Ctx, type Router } from '../lib/http.ts'
import { clockOf, getSettings, saveSettings } from '../lib/settings.ts'
import { smsReady } from '../messaging/sms.ts'
import { bump, getBranch, listBranches, modeOf, publicBranch, tablesOf, type BranchRow } from '../store/branch.ts'
import { toCustomer, type CustomerRow } from '../store/customers.ts'
import { getIngredients, getMenu, getRetired, menuFor, menuIndex, saveMenu, soldOutOf, stockOf } from '../store/menu.ts'
import { ordersBetween } from '../store/orders.ts'
import { walletReady } from '../wallet/index.ts'
import { suggestReport } from '../store/suggest.ts'
import { cancelPurchase, checkBranch, placeOrder, receiveOrder, restockState, saveRestock, saveSuppliers } from '../store/restock.ts'
import { flushFotara, fotaraList, fotaraView, getFotara, resendFotara, saveFotara } from '../store/fotara.ts'
import { updateGoogleClass } from '../wallet/google.ts'
import { audienceOf, AUDIENCES } from '../jobs/audience.ts'
import { branchStaff, newPairingCode, saveStaff } from './staff.ts'
import { saveUpload } from './media.ts'

/*
  The owner's console (Admin). Everything here needs an owner session: a phone listed in OWNER_PHONES
  (or the owners table) that signed in with an SMS code.
*/

const DAY = 86_400_000

const ownerBranch = (b: BranchRow) => ({ ...publicBranch(b), callKey: b.call_key, created: b.created, modeState: modeOf(b) })

function parseTables(raw: unknown): BranchTable[] {
  if (!Array.isArray(raw) || raw.length > 99) fail(400, 'bad tables')
  const out: BranchTable[] = []
  for (const x of raw as Record<string, unknown>[]) {
    const id = String(Math.floor(Number(x?.id))).padStart(2, '0')
    const seats = num(x?.seats, 1, 30)
    if (!/^\d{2}$/.test(id) || id === '00' || seats === null || out.some(t => t.id === id)) fail(400, 'bad table', { table: x?.id })
    out.push({ id, seats: Math.round(seats!) })
  }
  return out.sort((a, b) => a.id.localeCompare(b.id))
}

/** The locations on the wallet passes follow the branches. */
async function refreshPassLocations(c: Ctx<Env>) {
  const rows = await all<{ lat: number; lng: number }>(c.env, 'SELECT lat, lng FROM branches WHERE lat IS NOT NULL AND lng IS NOT NULL')
  c.exec.waitUntil(updateGoogleClass(c.env, { locations: rows.map(r => ({ ...r, text: '' })) }).catch(e => console.error('google class', e)))
}

function branchFields(body: Record<string, unknown>) {
  const lat = body.lat === null || body.lat === '' ? null : num(body.lat, -90, 90)
  const lng = body.lng === null || body.lng === '' ? null : num(body.lng, -180, 180)
  return {
    name_ar: text(body.ar, 60), name_en: text(body.en, 60), address: text(body.address, 200) || null, phone: text(body.phone, 30) || null,
    lat: lat ?? null, lng: lng ?? null, wifi_ssid: text(body.wifiSsid, 60) || null, wifi_password: text(body.wifiPassword, 60) || null
  }
}

export function adminRoutes(r: Router<Env>) {
  r.get('/api/admin/me', async c => {
    const phone = await requireOwner(c)
    return json({ phone, services: { sms: smsReady(c.env), ...walletReady(c.env), apns: !!c.env.APNS, publicUrl: c.env.PUBLIC_URL } })
  })

  /** The restaurant's subscription with the platform, for the banner in Admin; null when this copy has none. */
  r.get('/api/admin/subscription', async c => { await requireOwner(c); return json({ subscription: await subscription(c.env, true) }) })

  /*
    The national e-invoicing link (store/fotara.ts): the restaurant's tax details and keys, and the
    documents sent so far. The secret key is never sent back; `hasSecret` says one is saved.
  */
  const fotaraState = async (env: Env) => ({ config: fotaraView(await getFotara(env), (await getSettings(env)).taxRate), ...(await fotaraList(env)) })
  r.get('/api/admin/fotara', async c => { await requireOwner(c); return json(await fotaraState(c.env)) })
  r.put('/api/admin/fotara', async c => {
    const owner = await requireOwner(c)
    const body = await readJson(c.req)
    const saved = await saveFotara(c.env, body)
    await audit(c.env, null, owner, null, 'fotara.saved', { enabled: saved.enabled, track: saved.track, taxNumber: saved.taxNumber, keyChanged: typeof body.secretKey === 'string' && !!body.secretKey.trim() }).run()
    // what waited for the details to be complete goes now
    c.exec.waitUntil(flushFotara(c.env, 20).then(() => {}, e => console.error('fotara', e)))
    return json(await fotaraState(c.env))
  })
  r.post('/api/admin/fotara/:n/resend', async c => {
    await requireOwner(c)
    const doc = await resendFotara(c.env, Number(c.params.n))
    if (!doc) return fail(404, 'unknown document')
    return json(await fotaraState(c.env))
  })
  /** One document as it was sent, and the system's answer to it, for sorting out a refusal with the accountant. */
  r.get('/api/admin/fotara/:n', async c => {
    await requireOwner(c)
    const d = await first<{ id: string; xml: string; raw: string | null; error: string | null; status: string }>(c.env, 'SELECT id, xml, raw, error, status FROM fotara_docs WHERE n = ?', Number(c.params.n))
    return d ? json(d) : fail(404, 'unknown document')
  })

  /** "Goes well with your order": what goes together at a branch and what the offers brought in. */
  r.get('/api/admin/suggest', async c => {
    await requireOwner(c)
    const branch = await getBranch(c.env, text(c.url.searchParams.get('branch'), 40))
    return json(await suggestReport(c.env, branch.id))
  })

  /* ---------- running low: warnings and orders to suppliers (store/restock.ts) ---------- */

  r.get('/api/admin/restock', async c => {
    await requireOwner(c)
    const branch = await getBranch(c.env, text(c.url.searchParams.get('branch'), 40))
    return json(await restockState(c.env, branch.id))
  })
  /** Looks at the stock now instead of waiting for the next check (and warns as the check would). */
  r.post('/api/admin/restock/check', async c => {
    await requireOwner(c)
    const branch = await getBranch(c.env, text((await readJson(c.req)).branch, 40))
    const r = await checkBranch(c.env, branch.id)
    return json({ ...(await restockState(c.env, branch.id)), told: r.told, sentTo: r.sentTo })
  })
  /* ---------- "sold out today": the owner's quick switch, the same one the manager has on the staff screen ---------- */
  r.get('/api/admin/soldout', async c => {
    await requireOwner(c)
    const branch = await getBranch(c.env, text(c.url.searchParams.get('branch'), 40))
    return json({ soldOut: await soldOutOf(c.env, branch.id) })
  })
  r.put('/api/admin/soldout', async c => {
    await requireOwner(c)
    const p = await readJson(c.req)
    const branch = await getBranch(c.env, text(p.branch, 40))
    const id = text(p.id, 40)
    const { items } = await menuIndex(c.env)
    if (!items.has(id)) fail(404, 'unknown item')
    await batch(c.env, [
      p.soldOut === true ? stmt(c.env, 'INSERT OR IGNORE INTO sold_out (branch_id, item_id) VALUES (?, ?)', branch.id, id) : stmt(c.env, 'DELETE FROM sold_out WHERE branch_id = ? AND item_id = ?', branch.id, id),
      bump(c.env, branch.id)
    ])
    return json({ soldOut: await soldOutOf(c.env, branch.id) })
  })
  r.put('/api/admin/restock/config', async c => {
    const owner = await requireOwner(c)
    const body = await readJson(c.req)
    const cfg = await saveRestock(c.env, body)
    await audit(c.env, null, owner, null, 'restock.saved', { sms: cfg.sms, auto: cfg.auto, phones: cfg.phones.length }).run()
    return json({ config: cfg })
  })
  r.put('/api/admin/suppliers', async c => {
    const owner = await requireOwner(c)
    const body = await readJson(c.req, 200_000)
    const suppliers = await saveSuppliers(c.env, body.suppliers, body.assign)
    await audit(c.env, null, owner, null, 'suppliers.saved', { count: suppliers.length }).run()
    return json({ suppliers })
  })
  r.post('/api/admin/purchases', async c => {
    const owner = await requireOwner(c)
    const body = await readJson(c.req, 100_000)
    const branch = await getBranch(c.env, text(body.branch, 40))
    return json(await placeOrder(c.env, branch.id, body, owner, { sms: body.sms === true }))
  })
  r.post('/api/admin/purchases/:id/receive', async c => {
    const owner = await requireOwner(c)
    return json({ order: await receiveOrder(c.env, text(c.params.id, 64), (await readJson(c.req)).lines, owner) })
  })
  r.post('/api/admin/purchases/:id/cancel', async c => {
    const owner = await requireOwner(c)
    return json({ order: await cancelPurchase(c.env, text(c.params.id, 64), owner) })
  })

  r.get('/api/admin/settings', async c => { await requireOwner(c); return json(await getSettings(c.env)) })
  r.put('/api/admin/settings', async c => {
    const owner = await requireOwner(c)
    const body = await readJson(c.req)
    const saved = await saveSettings(c.env, body)
    await audit(c.env, null, owner, null, 'settings.saved', { keys: Object.keys(body).slice(0, 30) }).run()
    return json(saved)
  })

  /** Who did what: cancelled orders, changes to the menu, the settings, the team and the devices. Newest first. */
  r.get('/api/admin/audit', async c => {
    await requireOwner(c)
    const branch = c.url.searchParams.get('branch')
    const before = num(c.url.searchParams.get('before'), 1, Number.MAX_SAFE_INTEGER)
    return json({ lines: await auditLines(c.env, branch && branch !== 'all' ? branch : null, 100, before) })
  })

  /* ---------- branches ---------- */

  r.get('/api/admin/branches', async c => {
    await requireOwner(c)
    const branches = await listBranches(c.env)
    return json({ branches: await Promise.all(branches.map(async b => ({ ...ownerBranch(b), tables: await tablesOf(c.env, b.id) }))) })
  })

  r.post('/api/admin/branches', async c => {
    await requireOwner(c)
    const body = await readJson(c.req)
    const id = text(body.id, 40).toLowerCase()
    if (!isBranchId(id)) fail(400, 'bad id')
    if (await first(c.env, 'SELECT 1 FROM branches WHERE id = ?', id)) fail(409, 'id taken')
    const f = branchFields(body)
    if (!f.name_ar && !f.name_en) fail(400, 'name required')
    const tables = body.tables ? parseTables(body.tables) : [...STARTING_TABLES]
    const now = Date.now()
    await batch(c.env, [
      stmt(c.env, 'INSERT INTO branches (id, name_ar, name_en, address, phone, lat, lng, wifi_ssid, wifi_password, mode, mode_ts, call_key, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        id, f.name_ar || f.name_en, f.name_en || f.name_ar, f.address, f.phone, f.lat, f.lng, f.wifi_ssid, f.wifi_password, 'open', now, newToken(), now),
      ...tables.map(t => stmt(c.env, 'INSERT INTO branch_tables (branch_id, id, seats, link_key) VALUES (?, ?, ?, lower(hex(randomblob(4))))', id, t.id, t.seats))
    ])
    await refreshPassLocations(c)
    return json({ ok: true, branch: ownerBranch(await getBranch(c.env, id)) })
  })

  r.put('/api/admin/branches/:id', async c => {
    await requireOwner(c)
    const b = await getBranch(c.env, c.params.id)
    const f = branchFields(await readJson(c.req))
    await run(c.env, 'UPDATE branches SET name_ar = ?, name_en = ?, address = ?, phone = ?, lat = ?, lng = ?, wifi_ssid = ?, wifi_password = ?, rev = rev + 1 WHERE id = ?',
      f.name_ar || b.name_ar, f.name_en || b.name_en, f.address, f.phone, f.lat, f.lng, f.wifi_ssid, f.wifi_password, b.id)
    await refreshPassLocations(c)
    return json({ ok: true, branch: ownerBranch(await getBranch(c.env, b.id)) })
  })

  r.del('/api/admin/branches/:id', async c => {
    const owner = await requireOwner(c)
    const b = await getBranch(c.env, c.params.id)
    const confirm = c.url.searchParams.get('confirm')
    if (confirm !== b.id) fail(400, 'confirm with the branch id')
    await batch(c.env, [
      stmt(c.env, 'DELETE FROM sessions WHERE branch_id = ?', b.id),
      stmt(c.env, 'DELETE FROM branches WHERE id = ?', b.id),
      audit(c.env, null, owner, null, 'branch.deleted', { id: b.id, ar: b.name_ar, en: b.name_en })
    ])
    await refreshPassLocations(c)
    return json({ ok: true })
  })

  r.put('/api/admin/branches/:id/tables', async c => {
    await requireOwner(c)
    const b = await getBranch(c.env, c.params.id)
    const tables = parseTables((await readJson(c.req)).tables)
    await batch(c.env, [
      stmt(c.env, 'DELETE FROM branch_tables WHERE branch_id = ?', b.id),
      ...tables.map(t => stmt(c.env, 'INSERT INTO branch_tables (branch_id, id, seats, link_key) VALUES (?, ?, ?, lower(hex(randomblob(4))))', b.id, t.id, t.seats)),
      bump(c.env, b.id)
    ])
    return json({ ok: true, tables })
  })

  /** A code that pairs a new screen or camera with this branch. */
  r.post('/api/admin/branches/:id/pair', async c => {
    await requireOwner(c)
    const b = await getBranch(c.env, c.params.id)
    const body = await readJson(c.req)
    return json({ ok: true, ...(await newPairingCode(c.env, b.id, body.purpose === 'camera' ? 'camera' : 'screen')) })
  })

  r.get('/api/admin/branches/:id/devices', async c => {
    await requireOwner(c)
    const rows = await all<{ subject: string; label: string | null; created: number; last_seen: number }>(c.env, `SELECT subject, label, created, last_seen FROM sessions WHERE kind = 'device' AND branch_id = ? ORDER BY created`, c.params.id)
    return json({ devices: rows.map(d => ({ id: d.subject, purpose: (d.label ?? 'screen').split(':')[0], label: (d.label ?? '').split(':').slice(1).join(':'), created: d.created, lastSeen: d.last_seen })) })
  })

  r.del('/api/admin/branches/:id/devices/:device', async c => {
    const owner = await requireOwner(c)
    await run(c.env, `DELETE FROM sessions WHERE kind = 'device' AND branch_id = ? AND subject = ?`, c.params.id, c.params.device)
    await audit(c.env, c.params.id, owner, null, 'device.removed', { device: c.params.device }).run()
    return json({ ok: true })
  })

  /* ---------- the team of a branch ---------- */

  r.get('/api/admin/branches/:id/staff', async c => {
    await requireOwner(c)
    return json({ staff: await branchStaff(c.env, c.params.id) })
  })

  r.post('/api/admin/branches/:id/staff', async c => {
    const owner = await requireOwner(c)
    const b = await getBranch(c.env, c.params.id)
    const body = await readJson(c.req)
    const staff = await saveStaff(c.env, b.id, body)
    await audit(c.env, b.id, owner, null, 'staff.saved', { id: staff.id, name: staff.name, role: staff.role, pinChanged: body.pin !== undefined && body.pin !== '' }).run()
    return json({ ok: true, staff })
  })

  r.del('/api/admin/branches/:id/staff/:staff', async c => {
    const owner = await requireOwner(c)
    await batch(c.env, [stmt(c.env, 'UPDATE staff SET active = 0 WHERE id = ? AND branch_id = ?', c.params.staff, c.params.id), bump(c.env, c.params.id),
      audit(c.env, c.params.id, owner, null, 'staff.removed', { id: c.params.staff })])
    return json({ ok: true })
  })

  /* ---------- a branch's numbers, for the branches page ---------- */

  r.get('/api/admin/branches/:id/summary', async c => {
    await requireOwner(c)
    const b = await getBranch(c.env, c.params.id)
    const q = (k: string) => Number(c.url.searchParams.get(k))
    const [from, to] = [q('from'), q('to')]
    if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || to - from > MAX_SUMMARY_DAYS * DAY) fail(400, 'bad period')
    const [pfrom, pto] = [q('pfrom'), q('pto')]
    const prevRange = c.url.searchParams.has('pfrom') && Number.isFinite(pfrom) && Number.isFinite(pto) && pto > pfrom && pto - pfrom <= MAX_SUMMARY_DAYS * DAY ? { from: pfrom, to: pto } : null
    const lo = prevRange ? Math.min(from, prevRange.from) : from
    const hi = prevRange ? Math.max(to, prevRange.to) : to
    const now = Date.now()
    const [orders, open, waste, attendance, onShift, visits, ingredients, stock, cameras, soldOut, menu, clock] = await Promise.all([
      // an order the cashier has not accepted yet is not a sale: the owner's numbers leave it out
      ordersBetween(c.env, b.id, lo, hi).then(os => os.filter(o => !o.held)),
      ordersBetween(c.env, b.id, now - 3 * DAY, now + DAY),
      all<{ id: string; ts: number; kind: 'ingredient' | 'item'; ref: string; qty: number; reason: string; cost: number }>(c.env, 'SELECT id, ts, kind, ref, qty, reason, cost FROM waste WHERE branch_id = ? AND ts >= ? AND ts < ?', b.id, lo, hi),
      all<{ id: string; staff_id: string; in_ts: number; out_ts: number | null }>(c.env, 'SELECT id, staff_id, in_ts, out_ts FROM attendance WHERE branch_id = ? AND in_ts >= ? AND in_ts < ?', b.id, lo, hi),
      first<{ n: number }>(c.env, 'SELECT COUNT(*) AS n FROM attendance WHERE branch_id = ? AND out_ts IS NULL', b.id),
      all<{ day: string; entered: number; left_count: number }>(c.env, 'SELECT day, entered, left_count FROM visits WHERE branch_id = ?', b.id),
      getIngredients(c.env), stockOf(c.env, b.id),
      all<{ id: string; last_seen: number }>(c.env, 'SELECT id, last_seen FROM cameras WHERE branch_id = ?', b.id),
      soldOutOf(c.env, b.id), menuFor(c.env, null), clockOf(c.env)
    ])
    const names = new Map([...menu.categories.flatMap(x => x.items), ...menu.retired].map(i => [i.id, { ar: i.ar, en: i.en }]))
    return json(buildSummary({
      branch: { id: b.id, name: b.name_ar }, orders, open, now, clock, range: { from, to }, prevRange,
      waste: waste.map(w => ({ ...w, reason: w.reason as 'other' })),
      attendance: attendance.map(a => ({ id: a.id, staffId: a.staff_id, inTs: a.in_ts, ...(a.out_ts ? { outTs: a.out_ts } : {}) })),
      onShift: onShift?.n ?? 0, visits: visits.map(v => ({ day: v.day, entered: v.entered, left: v.left_count })),
      ingredients, stock, mode: b.mode, cameras: cameras.map(x => ({ id: x.id, lastSeen: x.last_seen })), cameraFreshMs: CAMERA_FRESH_MS,
      soldOut: soldOut.length, nameOf: id => names.get(id) ?? { ar: id, en: id }
    }))
  })

  /**
   * The raw history the owner's analysis pages compute from (overview, reports, idle hours, ratings):
   * orders with their cost, stock deliveries and counts, waste, ratings and table scans of a period,
   * for one branch or all of them.
   */
  r.get('/api/admin/history', async c => {
    await requireOwner(c)
    const from = Number(c.url.searchParams.get('from'))
    const to = Number(c.url.searchParams.get('to'))
    if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || to - from > 400 * DAY) fail(400, 'bad period')
    const branch = c.url.searchParams.get('branch') || null
    const where = branch ? 'branch_id = ? AND ts >= ? AND ts < ?' : 'ts >= ? AND ts < ?'
    const args = branch ? [branch, from, to] : [from, to]
    const [orders, usage, moves, waste, reviews, feedback, scans, ingredients, menu, retired] = await Promise.all([
      ordersBetween(c.env, branch, from, to).then(os => os.filter(o => !o.held)),
      all<{ id: string; usage: string | null }>(c.env, `SELECT id, usage FROM orders WHERE ${where}`, ...args),
      all<{ id: string; branch_id: string; ingredient_id: string; ts: number; qty: number; kind: string; unit_cost: number | null }>(c.env, `SELECT id, branch_id, ingredient_id, ts, qty, kind, unit_cost FROM stock_moves WHERE ${where} AND kind IN ('receive', 'count')`, ...args),
      all<{ id: string; branch_id: string; ts: number; kind: string; ref: string; qty: number; reason: string; note: string | null; cost: number }>(c.env, `SELECT * FROM waste WHERE ${where}`, ...args),
      all<{ id: string; branch_id: string; table_id: string | null; ts: number; rating: number; tags: string; text: string | null }>(c.env, `SELECT id, branch_id, table_id, ts, rating, tags, text FROM reviews WHERE ${where}`, ...args),
      all<{ id: string; branch_id: string; table_id: string | null; ts: number; rating: number; tags: string; text: string | null }>(c.env, `SELECT * FROM feedback WHERE ${where}`, ...args),
      all<{ id: string; branch_id: string; table_id: string | null; ts: number }>(c.env, `SELECT id, branch_id, table_id, ts FROM scans WHERE ${where}`, ...args),
      getIngredients(c.env, true), getMenu(c.env), getRetired(c.env)
    ])
    const say = (x: { id: string; branch_id: string; table_id: string | null; ts: number; rating: number; tags: string; text: string | null }, kind: 'review' | 'note') =>
      ({ id: x.id, branchId: x.branch_id, ts: x.ts, table: x.table_id ?? '', rating: x.rating, tags: parse<string[]>(x.tags, []), text: x.text ?? '', kind })
    return json({
      from, to, ingredients, menu: menu.data, retired,
      orders: (() => { const u = new Map(usage.map(x => [x.id, parse<Record<string, number>>(x.usage, {})])); return orders.map(o => ({ ...o, usage: u.get(o.id) ?? {} })) })(),
      moves: moves.map(m => ({ id: m.id, branchId: m.branch_id, ing: m.ingredient_id, ts: m.ts, qty: m.qty, kind: m.kind, unitCost: m.unit_cost })),
      waste: waste.map(w => ({ id: w.id, branchId: w.branch_id, ts: w.ts, kind: w.kind, ref: w.ref, qty: w.qty, reason: w.reason, note: w.note, cost: w.cost })),
      feedback: [...reviews.map(x => say(x, 'review')), ...feedback.map(x => say(x, 'note'))].sort((a, b) => a.ts - b.ts),
      scans: scans.map(s => ({ id: s.id, branchId: s.branch_id, ts: s.ts, table: s.table_id ?? '' }))
    })
  })

  /* ---------- the menu and its ingredients (one for every branch) ---------- */

  r.get('/api/admin/menu', async c => {
    await requireOwner(c)
    const [{ data, rev }, ingredients] = await Promise.all([getMenu(c.env), getIngredients(c.env, true)])
    return json({ ...data, rev, ingredients })
  })

  r.put('/api/admin/menu', async c => {
    const owner = await requireOwner(c)
    const ingredients = new Set((await getIngredients(c.env, true)).map(i => i.id))
    const menu = parseMenu(await readJson(c.req, 600_000), ingredients) ?? fail(400, 'bad menu')
    const before = await menuIndex(c.env)
    const rev = await saveMenu(c.env, menu)
    // what changed in prices, and what was added or removed, so a price nobody agreed to can be traced
    const after = new Map(menu.categories.flatMap(cat => cat.items.map(i => [i.id, i] as const)))
    const prices = [...after.values()].filter(i => before.items.has(i.id) && before.items.get(i.id)!.price !== i.price).map(i => ({ id: i.id, from: before.items.get(i.id)!.price, to: i.price })).slice(0, 40)
    const added = [...after.keys()].filter(id => !before.items.has(id)).slice(0, 40)
    const removed = [...before.items.keys()].filter(id => !after.has(id)).slice(0, 40)
    await audit(c.env, null, owner, null, 'menu.saved', { rev, prices, added, removed }).run()
    // every branch's screens read the menu again
    await run(c.env, 'UPDATE branches SET rev = rev + 1')
    return json({ ok: true, rev })
  })

  r.get('/api/admin/ingredients', async c => { await requireOwner(c); return json({ ingredients: await getIngredients(c.env, true) }) })

  r.put('/api/admin/ingredients', async c => {
    await requireOwner(c)
    const raw = (await readJson(c.req, 300_000)).ingredients
    if (!Array.isArray(raw) || raw.length > 500) fail(400, 'bad list')
    const seen = new Set<string>()
    const rows = (raw as Record<string, unknown>[]).map(x => {
      const id = text(x.id, 40).toLowerCase()
      if (!/^[a-z0-9_-]{1,40}$/.test(id) || seen.has(id) || id === 'milk') fail(400, 'bad ingredient id', { id })
      seen.add(id)
      const unit = UNITS.find(u => u === x.unit) ?? fail(400, 'bad unit', { id })
      return {
        id, ar: text(x.ar, 60) || id, en: text(x.en, 60) || id, unit, cost: num(x.cost, 0, 100000) ?? 0,
        min: num(x.min, 0, 1e7) ?? 0, par: num(x.par, 0, 1e7) ?? 0, shelf: num(x.shelfDays, 1, 3650)
      }
    })
    await batch(c.env, [
      stmt(c.env, 'UPDATE ingredients SET active = 0 WHERE id NOT IN (SELECT value FROM json_each(?))', JSON.stringify([...seen])),
      ...rows.map(i => stmt(c.env, `INSERT INTO ingredients (id, name_ar, name_en, unit, cost, min_qty, par_qty, shelf_days, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
        ON CONFLICT(id) DO UPDATE SET name_ar = excluded.name_ar, name_en = excluded.name_en, unit = excluded.unit, cost = excluded.cost, min_qty = excluded.min_qty, par_qty = excluded.par_qty, shelf_days = excluded.shelf_days, active = 1`,
        i.id, i.ar, i.en, i.unit, i.cost, i.min, i.par, i.shelf ? Math.round(i.shelf) : null))
    ])
    return json({ ok: true, ingredients: await getIngredients(c.env, true) })
  })

  r.post('/api/admin/media', async c => { await requireOwner(c); return saveUpload(c) })

  /* ---------- guests ---------- */

  r.get('/api/admin/customers', async c => {
    await requireOwner(c)
    const q = text(c.url.searchParams.get('q'), 40)
    const rows = q
      ? await all<CustomerRow>(c.env, 'SELECT * FROM customers WHERE name LIKE ? OR phone LIKE ? OR id = ? ORDER BY last_visit DESC LIMIT 200', `%${q}%`, `%${q}%`, q.toUpperCase())
      : await all<CustomerRow>(c.env, 'SELECT * FROM customers ORDER BY COALESCE(last_visit, since) DESC LIMIT 200')
    const total = (await first<{ n: number }>(c.env, 'SELECT COUNT(*) AS n FROM customers'))?.n ?? 0
    const passes = new Set((await all<{ member_id: string }>(c.env, 'SELECT member_id FROM passes WHERE apple = 1 OR google = 1')).map(p => p.member_id))
    return json({ total, customers: rows.map(r => ({ ...toCustomer(r), phoneMasked: maskPhone(r.phone), lastBranch: r.last_branch, wallet: passes.has(r.id) })) })
  })

  /** Stops a guest from ordering (spam or fake orders), or lets them again. Their card and stamps stay. */
  r.post('/api/admin/customers/:id/block', async c => {
    await requireOwner(c)
    const blocked = (await readJson(c.req)).blocked === true
    await run(c.env, 'UPDATE customers SET blocked = ? WHERE id = ?', blocked ? 1 : 0, c.params.id)
    // the guest's open table sessions end with it
    if (blocked) await run(c.env, 'DELETE FROM table_sessions WHERE member_id = ?', c.params.id)
    return json({ ok: true, blocked })
  })

  /* ---------- notifications to the wallet passes (and SMS), now or scheduled ---------- */

  r.get('/api/admin/notifications', async c => {
    await requireOwner(c)
    const rows = await all<{ id: string; title: string; body: string; target: string; channels: string; send_at: number; status: string; created: number; sent_at: number | null; stats: string | null }>(c.env,
      'SELECT * FROM notifications ORDER BY send_at DESC LIMIT 100')
    return json({ notifications: rows.map(n => ({ ...n, target: parse(n.target, {}), channels: parse(n.channels, []), stats: parse(n.stats, null) })), audiences: AUDIENCES })
  })

  r.post('/api/admin/notifications', async c => {
    await requireOwner(c)
    const body = await readJson(c.req)
    const title = text(body.title, 60)
    const msg = text(body.body, 300)
    if (!title || !msg) fail(400, 'title and message required')
    const channels = list(body.channels, ['wallet', 'sms'])
    if (!channels.length) fail(400, 'pick a channel')
    const audience = AUDIENCES.find(a => a.id === body.audience)?.id ?? 'all'
    const branch = body.branch && isBranchId(body.branch) ? (body.branch as string) : null
    const now = Date.now()
    const sendAt = body.sendAt ? num(body.sendAt, now - 60_000, now + 366 * DAY) ?? fail(400, 'bad time') : now
    const id = timeId('n', now)
    await run(c.env, `INSERT INTO notifications (id, title, body, target, channels, send_at, status, created) VALUES (?, ?, ?, ?, ?, ?, 'scheduled', ?)`,
      id, title, msg, JSON.stringify({ audience, branch, days: num(body.days, 1, 365) ?? 30 }), JSON.stringify(channels), Math.round(sendAt), now)
    return json({ ok: true, id })
  })

  /** How many guests a message would reach, before sending. */
  r.post('/api/admin/notifications/preview', async c => {
    await requireOwner(c)
    const body = await readJson(c.req)
    const audience = AUDIENCES.find(a => a.id === body.audience)?.id ?? 'all'
    const members = await audienceOf(c.env, { audience, branch: body.branch && isBranchId(body.branch) ? (body.branch as string) : null, days: num(body.days, 1, 365) ?? 30 })
    const ids = JSON.stringify(members.map(m => m.id))
    const wallet = (await first<{ n: number }>(c.env, 'SELECT COUNT(*) AS n FROM passes WHERE (apple = 1 OR google = 1) AND member_id IN (SELECT value FROM json_each(?))', ids))?.n ?? 0
    return json({ members: members.length, wallet, sms: members.filter(m => m.marketing).length })
  })

  r.post('/api/admin/notifications/:id/cancel', async c => {
    await requireOwner(c)
    await run(c.env, `UPDATE notifications SET status = 'cancelled' WHERE id = ? AND status = 'scheduled'`, c.params.id)
    return json({ ok: true })
  })

  /* ---------- automatic campaigns ---------- */

  r.get('/api/admin/campaigns', async c => {
    await requireOwner(c)
    const rows = await all<{ id: string; kind: string; name: string; params: string; message_ar: string; message_en: string; channels: string; active: number; cooldown_days: number; created: number; last_run: number | null }>(c.env, 'SELECT * FROM campaigns ORDER BY created DESC')
    const sent = await all<{ ref: string; n: number }>(c.env, `SELECT ref, COUNT(*) AS n FROM messages WHERE source = 'campaign' AND ok = 1 GROUP BY ref`)
    const counts = new Map(sent.map(s => [s.ref, s.n]))
    return json({ campaigns: rows.map(x => ({ ...x, params: parse(x.params, {}), channels: parse(x.channels, []), active: !!x.active, sent: counts.get(x.id) ?? 0 })) })
  })

  r.post('/api/admin/campaigns', async c => {
    await requireOwner(c)
    const body = await readJson(c.req)
    const kind = ['inactive', 'favorite', 'nearby'].find(k => k === body.kind) ?? fail(400, 'bad kind')
    const name = text(body.name, 60) || kind
    const ar = text(body.messageAr, 300)
    const en = text(body.messageEn, 300)
    if (!ar && !en) fail(400, 'message required')
    const channels = kind === 'nearby' ? ['wallet'] : list(body.channels, ['wallet', 'sms'])
    if (!channels.length) fail(400, 'pick a channel')
    const params = kind === 'inactive' ? { days: num(body.days, 7, 365) ?? 30 }
      : kind === 'favorite' ? { item: text(body.item, 40) || fail(400, 'item required'), times: num(body.times, 1, 100) ?? 3 } : {}
    const id = text(body.id, 64) || timeId('cp')
    await run(c.env, `INSERT INTO campaigns (id, kind, name, params, message_ar, message_en, channels, active, cooldown_days, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET name = excluded.name, params = excluded.params, message_ar = excluded.message_ar, message_en = excluded.message_en, channels = excluded.channels, active = excluded.active, cooldown_days = excluded.cooldown_days`,
      id, kind, name, JSON.stringify(params), ar || en, en || ar, JSON.stringify(channels), body.active === false ? 0 : 1, num(body.cooldownDays, 1, 365) ?? 30, Date.now())
    // a nearby campaign is the text every pass shows near a branch
    if (kind === 'nearby') await run(c.env, 'UPDATE passes SET updated = ?', Date.now())
    return json({ ok: true, id })
  })

  r.del('/api/admin/campaigns/:id', async c => {
    await requireOwner(c)
    await run(c.env, 'DELETE FROM campaigns WHERE id = ?', c.params.id)
    return json({ ok: true })
  })

  r.get('/api/admin/messages', async c => {
    await requireOwner(c)
    const rows = await all<{ id: string; member_id: string; channel: string; source: string; ref: string | null; ts: number; ok: number; error: string | null }>(c.env, 'SELECT * FROM messages ORDER BY ts DESC LIMIT 200')
    return json({ messages: rows })
  })
}
