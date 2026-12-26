import { memberFromScan, normalizePhone, birthdayNear, LOYALTY_GOAL, loyaltyOf, stampsOf } from '../../../Shared/customers/logic.ts'
import type { BasketGuest } from '../../../Shared/customers/types.ts'
import { COUNTER, timeId } from '../../../Shared/ids.ts'
import { lineUsage, normalizeChoice, unitPrice } from '../../../Shared/menu/logic.ts'
import { costOf } from '../../../Shared/inventory/types.ts'
import { buildReport, periodRange, type ReportPeriod } from '../../../Shared/reports/logic.ts'
import { parseAudio, parseControl } from '../../../Shared/audio/logic.ts'
import { parseConfig } from '../../../Shared/signage/sanitize.ts'
import { defaultConfig } from '../../../Shared/signage/defaults.ts'
import { skippedAnchor } from '../../../Shared/signage/timeline.ts'
import type { SignageConfig } from '../../../Shared/signage/types.ts'
import { isMode } from '../../../Shared/staff/modes.ts'
import { isRole, parseShift, validPin, type PublicStaff } from '../../../Shared/staff/types.ts'
import { CALL_KINDS } from '../../../Shared/tables/types.ts'
import { WASTE_REASONS } from '../../../Shared/waste/types.ts'
import { CAMERA_FRESH_MS } from '../../../Shared/cameras/types.ts'
import { isDev, type Env } from '../env.ts'
import { createSession, managerFromHeaders, requireDevice, staffAuth } from '../lib/auth.ts'
import { hashPin, randomDigits } from '../lib/crypto.ts'
import { all, batch, first, parse, run, stmt } from '../lib/db.ts'
import { fail, json, num, readJson, text, versioned, type Ctx, type Router } from '../lib/http.ts'
import { ipOf, limit } from '../lib/rate.ts'
import { clockOf, currentBrand, getSettings } from '../lib/settings.ts'
import { bump, emit, getBranch, modeOf, tablesOf } from '../store/branch.ts'
import { customerByPhone, getCustomer } from '../store/customers.ts'
import { texts } from '../messaging/texts.ts'
import { getIngredients, getMenu, ingredientMap, menuIndex, stockMoves, stockOf } from '../store/menu.ts'
import { cancelOrder, orderRow, closeFolio, createOrder, openFolios, ordersBetween, releaseOrder, screenOrders, setOrderStatus, settleOrder } from '../store/orders.ts'
import { closeShift, openShift, shiftState } from '../store/shifts.ts'
import { audioState, audioTag, controlAudio, saveAudio } from '../store/audio.ts'
import { closeTableStmts, openTable, seatTable, unpaidAt } from '../store/presence.ts'
import { wasteAdvice } from '../store/waste.ts'
import { clearBillStmts, getBill, payShare, setSplit } from '../store/bills.ts'
import { flushFotara, fotaraOfOrder, fotaraView, getFotara } from '../store/fotara.ts'
import { saveUpload } from './media.ts'
import { passChanged } from '../wallet/index.ts'

/*
  What the branch's own screens ask for (Staff). Every request comes from a paired device, so the
  branch is known from its session; manager actions also carry the manager's id and PIN.

  Reads are versioned by the branch's revision: a screen polling an unchanged branch gets a 304.
*/

const BASKET_MS = 2 * 60_000
const KEEP_DEVICE_MS = 24 * 3_600_000

export const publicStaff = (r: { id: string; branch_id: string; name: string; role: string; shift: string | null; active: number }): PublicStaff => ({
  id: r.id, branchId: r.branch_id, name: r.name, role: r.role as PublicStaff['role'], active: !!r.active, ...(r.shift ? { shift: parse(r.shift, undefined) } : {})
})

export const branchStaff = async (env: Env, branchId: string) =>
  (await all<Parameters<typeof publicStaff>[0]>(env, 'SELECT id, branch_id, name, role, shift, active FROM staff WHERE branch_id = ? AND active = 1 ORDER BY name', branchId)).map(publicStaff)

export async function signageOf(env: Env, branchId: string): Promise<SignageConfig> {
  const b = await getBranch(env, branchId)
  const saved = b.signage ? parseConfig(parse(b.signage, null)) : null
  if (saved) return saved
  const { data } = await getMenu(env)
  return defaultConfig(b.created, data.categories, LOYALTY_GOAL)
}

/** A short code a new device types to join this branch. It works once, for 15 minutes. */
export async function newPairingCode(env: Env, branchId: string, purpose: 'screen' | 'camera'): Promise<{ code: string; expires: number }> {
  // a code another branch is still holding is never reused: it would let that branch's device in here
  let code = randomDigits(6)
  while (await first(env, 'SELECT 1 FROM pairing_codes WHERE code = ? AND expires > ?', code, Date.now())) code = randomDigits(6)
  const expires = Date.now() + 15 * 60_000
  await run(env, 'INSERT OR REPLACE INTO pairing_codes (code, branch_id, purpose, expires) VALUES (?, ?, ?, ?)', code, branchId, purpose, expires)
  return { code, expires }
}

/** What the customer display may say about a member at the till. Never their allergies. */
function basketGuest(c: Awaited<ReturnType<typeof getCustomer>>, today: string): BasketGuest {
  const b = birthdayNear(c.birthday, today)
  const card = loyaltyOf(c)
  return { name: c.name, stamps: card.stamps, next: stampsOf(c.points + 1), goal: LOYALTY_GOAL, reward: card.rewards > 0, ...(b ? { birthday: b.state } : {}) }
}

export function staffRoutes(r: Router<Env>) {
  /** A new screen or camera joins a branch with the code from Admin or the manager's devices page. */
  r.post('/api/devices/pair', async c => {
    const body = await readJson(c.req)
    await limit(c.env, `pair:${ipOf(c.env, c.req)}`, 10, 10 * 60_000)
    const code = text(body.code, 8)
    // the fixed test codes pair only in development
    if (isDev(c.env) && (code === '111111' || !code)) {
      const b = await getBranch(c.env, 'test')
      return json({ ok: true, token: 'dev-staff-token', deviceId: 'dev-screen', purpose: 'screen', branch: { id: b.id, ar: b.name_ar, en: b.name_en } })
    }
    if (isDev(c.env) && code === '222222') {
      const b = await getBranch(c.env, 'test')
      return json({ ok: true, token: 'dev-camera-token', deviceId: 'dev-camera', purpose: 'camera', branch: { id: b.id, ar: b.name_ar, en: b.name_en } })
    }
    const row = await first<{ branch_id: string; purpose: string; expires: number }>(c.env, 'SELECT branch_id, purpose, expires FROM pairing_codes WHERE code = ?', code)
    if (!row || row.expires < Date.now()) fail(403, 'bad code')
    if (c.env.ENVIRONMENT !== 'development') await run(c.env, 'DELETE FROM pairing_codes WHERE code = ?', code)
    const deviceId = timeId('d')
    const token = await createSession(c.env, 'device', deviceId, row!.branch_id, `${row!.purpose}:${text(body.label, 40)}`)
    const b = await getBranch(c.env, row!.branch_id)
    return json({ ok: true, token, deviceId, purpose: row!.purpose, branch: { id: b.id, ar: b.name_ar, en: b.name_en } })
  })

  /** Each table's current link key (null: closed, waiting to be opened for new guests). */
  r.get('/api/staff/table-links', async c => {
    const { branchId } = await requireDevice(c)
    const rows = await all<{ id: string; link_key: string | null; last_seen: number | null }>(c.env, 'SELECT id, link_key, last_seen FROM branch_tables WHERE branch_id = ? ORDER BY id', branchId)
    return json({ branch: branchId, tables: rows.map(r => ({ table: r.id, key: r.link_key, lastSeen: r.last_seen })) })
  })

  r.get('/api/branch', async c => {
    const { branchId, deviceId, purpose } = await requireDevice(c)
    const b = await getBranch(c.env, branchId)
    const s = await getSettings(c.env)
    const f = fotaraView(await getFotara(c.env), s.taxRate)
    return json({
      id: b.id, ar: b.name_ar, en: b.name_en, deviceId, purpose, tables: await tablesOf(c.env, b.id), currency: s.currency, taxRate: s.taxRate, tz: s.tz, brand: s.brand,
      // the national e-invoicing link is on: receipts carry the seller's tax number and the invoice's QR
      ...(f.ready ? { fotara: { taxNumber: f.taxNumber, name: f.name } } : {})
    })
  })

  /** The tax invoice of an order, for its receipt: the number, and the QR once the national system accepted it. */
  r.get('/api/fotara', async c => {
    const { branchId } = await requireDevice(c)
    const row = await orderRow(c.env, text(c.url.searchParams.get('order'), 64))
    if (!row || row.branch_id !== branchId) return fail(404, 'unknown order')
    return json({ doc: await fotaraOfOrder(c.env, row.id) })
  })

  r.get('/api/orders', async c => {
    const { branchId } = await requireDevice(c)
    const b = await getBranch(c.env, branchId)
    return versioned(c.req, `o${b.rev}`, async () => { const now = Date.now(); return { now, orders: await screenOrders(c.env, branchId, now) } })
  })

  r.get('/api/ops', async c => {
    const { branchId } = await requireDevice(c)
    const b = await getBranch(c.env, branchId)
    return versioned(c.req, `p${b.rev}-${Math.floor(Date.now() / 30_000)}`, async () => {
      const now = Date.now()
      const [calls, basket, onShift, lost] = await Promise.all([
        all<{ table_id: string; kind: string; ts: number }>(c.env, 'SELECT table_id, kind, ts FROM table_calls WHERE branch_id = ? ORDER BY ts', branchId),
        first<{ data: string; ts: number }>(c.env, 'SELECT data, ts FROM baskets WHERE branch_id = ?', branchId),
        all<{ staff_id: string }>(c.env, 'SELECT staff_id FROM attendance WHERE branch_id = ? AND out_ts IS NULL', branchId),
        all<{ id: string; table_id: string; ts: number; objects: string; notified: number }>(c.env, `SELECT id, table_id, ts, objects, notified FROM lost_items WHERE branch_id = ? AND status = 'open' ORDER BY ts`, branchId)
      ])
      return {
        now, mode: modeOf(b),
        calls: calls.map(x => ({ table: x.table_id, kind: x.kind, ts: x.ts })),
        basket: basket && now - basket.ts < BASKET_MS ? parse(basket.data, null) : null,
        onShift: onShift.map(x => x.staff_id),
        lost: lost.map(x => ({ id: x.id, table: x.table_id, ts: x.ts, objects: parse<string[]>(x.objects, []), notified: !!x.notified, status: 'open' }))
      }
    })
  })

  /** Hotel reception: what every room has charged and not yet settled. */
  r.get('/api/folios', async c => {
    const { branchId } = await requireDevice(c)
    return json({ folios: await openFolios(c.env, branchId) })
  })

  /** A table's shared bill, split the way its guests chose, for the waiter and the cashier. */
  r.get('/api/bill', async c => {
    const { branchId } = await requireDevice(c)
    const table = text(c.url.searchParams.get('table'), 16)
    if (!(await first(c.env, 'SELECT 1 FROM branch_tables WHERE branch_id = ? AND id = ?', branchId, table))) fail(404, 'unknown table')
    return json({ bill: await getBill(c.env, branchId, table) })
  })

  /** The drawer: the open shift with what should be in it so far, and the last closed shifts. */
  r.get('/api/shift', async c => {
    const { branchId } = await requireDevice(c)
    return json(await shiftState(c.env, branchId))
  })

  r.get('/api/staff', async c => {
    const { branchId } = await requireDevice(c)
    return json({ staff: await branchStaff(c.env, branchId) })
  })

  r.get('/api/attendance', async c => {
    const { branchId } = await requireDevice(c)
    const rows = await all<{ id: string; staff_id: string; in_ts: number; out_ts: number | null }>(c.env, 'SELECT id, staff_id, in_ts, out_ts FROM attendance WHERE branch_id = ? AND in_ts > ? ORDER BY in_ts', branchId, Date.now() - 62 * 86_400_000)
    return json({ now: Date.now(), records: rows.map(x => ({ id: x.id, staffId: x.staff_id, inTs: x.in_ts, ...(x.out_ts ? { outTs: x.out_ts } : {}) })) })
  })

  r.get('/api/devices', async c => {
    const { branchId } = await requireDevice(c)
    const now = Date.now()
    const [devices, presses, b] = await Promise.all([
      all<{ id: string; screen: string; last_seen: number }>(c.env, 'SELECT id, screen, last_seen FROM devices WHERE branch_id = ? AND last_seen > ?', branchId, now - KEEP_DEVICE_MS),
      all<{ table_id: string; ts: number }>(c.env, 'SELECT table_id, ts FROM button_presses WHERE branch_id = ?', branchId),
      getBranch(c.env, branchId)
    ])
    return json({ now, devices: devices.map(d => ({ id: d.id, screen: d.screen, lastSeen: d.last_seen })), presses: Object.fromEntries(presses.map(p => [p.table_id, p.ts])), branch: { id: b.id, name: b.name_ar } })
  })

  r.get('/api/floor', async c => {
    const { branchId } = await requireDevice(c)
    const now = Date.now()
    const [occ, cams, visits] = await Promise.all([
      all<{ table_id: string; people: number; ts: number; camera: string; since: number | null }>(c.env, 'SELECT * FROM occupancy WHERE branch_id = ? AND ts > ?', branchId, now - CAMERA_FRESH_MS),
      all<{ id: string; last_seen: number }>(c.env, 'SELECT id, last_seen FROM cameras WHERE branch_id = ?', branchId),
      all<{ day: string; entered: number; left_count: number }>(c.env, 'SELECT day, entered, left_count FROM visits WHERE branch_id = ? ORDER BY day DESC LIMIT 90', branchId)
    ])
    return json({
      now,
      occupancy: Object.fromEntries(occ.map(o => [o.table_id, { people: o.people, ts: o.ts, camera: o.camera, ...(o.since ? { since: o.since } : {}) }])),
      cameras: cams.map(x => ({ id: x.id, lastSeen: x.last_seen })),
      visits: visits.reverse().map(v => ({ day: v.day, entered: v.entered, left: v.left_count }))
    })
  })

  r.get('/api/signage', async c => {
    const { branchId } = await requireDevice(c)
    const b = await getBranch(c.env, branchId)
    return versioned(c.req, `s${b.signage_rev}-${b.identify_until > Date.now() ? 1 : 0}`, async () => ({ ...(await signageOf(c.env, branchId)), rev: b.signage_rev, now: Date.now(), identifyUntil: b.identify_until }))
  })

  /** The sound system: the setup, what each zone is doing, and what each zone's player last reported. Players and the control page both read it. */
  r.get('/api/audio', async c => {
    const { branchId } = await requireDevice(c)
    return versioned(c.req, await audioTag(c.env, branchId), () => audioState(c.env, branchId))
  })

  /** The activity feed of the dashboard's live view. Never a guest's name or health data. */
  r.get('/api/events', async c => {
    const { branchId } = await requireDevice(c)
    const since = num(c.url.searchParams.get('since'), 0, Number.MAX_SAFE_INTEGER) ?? 0
    const rows = await all<{ seq: number; ts: number; type: string; payload: string }>(c.env,
      since ? 'SELECT seq, ts, type, payload FROM events WHERE branch_id = ? AND seq > ? ORDER BY seq LIMIT 200' : 'SELECT seq, ts, type, payload FROM (SELECT * FROM events WHERE branch_id = ? AND seq > ? ORDER BY seq DESC LIMIT 60) ORDER BY seq',
      branchId, since)
    const last = rows.length ? rows[rows.length - 1].seq : since
    return json({ seq: last, events: rows.map(e => ({ seq: e.seq, ts: e.ts, type: e.type, payload: parse(e.payload, {}) })) })
  })

  /* ---------- the manager's own reads ---------- */

  r.get('/api/inventory', async c => {
    const { branchId } = await requireDevice(c)
    await managerFromHeaders(c, branchId)
    const [ingredients, stock] = await Promise.all([getIngredients(c.env), stockOf(c.env, branchId)])
    return json({ ingredients, stock })
  })

  r.get('/api/waste', async c => {
    const { branchId } = await requireDevice(c)
    await managerFromHeaders(c, branchId)
    const rows = await all<{ id: string; ts: number; kind: string; ref: string; qty: number; reason: string; note: string | null; cost: number }>(c.env,
      'SELECT id, ts, kind, ref, qty, reason, note, cost FROM waste WHERE branch_id = ? ORDER BY ts DESC LIMIT 300', branchId)
    return json({ now: Date.now(), entries: rows.map(w => ({ ...w, ...(w.note ? {} : { note: undefined }) })), advice: await wasteAdvice(c.env, branchId) })
  })

  r.get('/api/report', async c => {
    const { branchId } = await requireDevice(c)
    await managerFromHeaders(c, branchId)
    const period = (['today', 'week', 'month'] as const).find(p => p === c.url.searchParams.get('period')) ?? 'today'
    return json({ period, ...(await branchReport(c.env, branchId, period)) })
  })

  r.post('/api/media', async c => {
    const { branchId } = await requireDevice(c)
    await managerFromHeaders(c, branchId)
    return saveUpload(c)
  })

  r.post('/api/events', async c => {
    const { branchId, deviceId } = await requireDevice(c)
    const body = await readJson(c.req)
    const type = text(body.type, 40)
    const payload = (body.payload && typeof body.payload === 'object' ? body.payload : {}) as Record<string, unknown>
    if (!type) fail(400, 'type required')
    return applyEvent(c, branchId, type, payload, deviceId)
  })
}

export async function branchReport(env: Env, branchId: string, period: ReportPeriod) {
  const clock = await clockOf(env)
  const now = Date.now()
  const range = periodRange(period, now, clock)
  const [orders, waste, attendance, visits] = await Promise.all([
    ordersBetween(env, branchId, range.from, range.to),
    all<{ id: string; ts: number; kind: 'ingredient' | 'item'; ref: string; qty: number; reason: string; cost: number }>(env, 'SELECT id, ts, kind, ref, qty, reason, cost FROM waste WHERE branch_id = ? AND ts >= ? AND ts < ?', branchId, range.from, range.to),
    all<{ id: string; staff_id: string; in_ts: number; out_ts: number | null }>(env, 'SELECT * FROM attendance WHERE branch_id = ? AND in_ts >= ? AND in_ts < ?', branchId, range.from, range.to),
    all<{ day: string; entered: number; left_count: number }>(env, 'SELECT day, entered, left_count FROM visits WHERE branch_id = ?', branchId)
  ])
  return buildReport({
    orders, now, clock, range,
    waste: waste.map(w => ({ ...w, reason: w.reason as (typeof WASTE_REASONS)[number] })),
    attendance: attendance.map(a => ({ id: a.id, staffId: a.staff_id, inTs: a.in_ts, ...(a.out_ts ? { outTs: a.out_ts } : {}) })),
    visits: visits.map(v => ({ day: v.day, entered: v.entered, left: v.left_count }))
  })
}

const ok = (extra: Record<string, unknown> = {}) => json({ ok: true, ...extra })

/** Everything a screen of the branch can do, by event type. */
async function applyEvent(c: Ctx<Env>, branchId: string, type: string, p: Record<string, unknown>, deviceId = 'unknown'): Promise<Response> {
  const env = c.env
  const now = Date.now()
  /** money changed hands: what waits for the national e-invoicing system goes now, after the answer to the screen */
  const taxInvoices = () => c.exec.waitUntil(flushFotara(env).then(() => {}, e => console.error('fotara', e)))

  switch (type) {
    case 'order.created': {
      // a scanned card is looked up here; details a screen sends along are never trusted
      const code = p.member ? memberFromScan(String(p.member)) : null
      const member = code ? await getCustomer(env, code).catch(() => null) : null
      const source = p.source === 'waiter' ? 'waiter' : 'cashier'
      const res = await createOrder(env, branchId, p, source, member)
      if (member) c.exec.waitUntil(passChanged(env, [member.id]).catch(e => console.error('pass', e)))
      if (res.order.paid) taxInvoices()
      return ok(res)
    }
    case 'order.status': {
      const before = (await screenOrders(env, branchId, now)).find(o => o.id === text(p.id, 64))
      // handing an order over is the waiter's alone: their PIN is checked, and the record keeps their name
      let waiter: { id: string; name: string } | undefined
      if (p.status === 'done') {
        if (!text(p.staffId, 64)) return fail(403, 'waiter pin')
        const w = await staffAuth(env, branchId, p, 'waiter')
        waiter = { id: w.id, name: w.name }
      }
      const order = await setOrderStatus(env, branchId, text(p.id, 64), p.status, text(p.station, 20) || undefined, waiter)
      // the pager on the guest's wallet card: a notification even when the app is closed
      if (order.member && order.status === 'ready' && before?.status !== 'ready') c.exec.waitUntil(notifyReady(env, order.member, order.no))
      return ok({ order })
    }
    case 'order.release': {
      // the cashier checked a guest's order and sends it to the kitchen
      return ok({ order: await releaseOrder(env, branchId, text(p.id, 64)) })
    }
    case 'order.cancelled': {
      /*
        Money is protected here. An order nobody has paid for and the kitchen has not started can be
        taken back at the till. Once it is paid, or being made, only a manager's PIN cancels it, and
        either way the record says who did it (see store/audit.ts).
      */
      const row = await orderRow(env, text(p.id, 64))
      if (!row || row.branch_id !== branchId) return fail(404, 'unknown order')
      const sensitive = !row.cancelled && (!!row.paid || row.status !== 'received')
      let by = { actor: `device:${deviceId}`, name: null as string | null, reason: text(p.reason, 200) }
      if (sensitive) {
        if (!text(p.staffId, 64) || !text(p.pin, 8)) return fail(403, 'manager pin', { paid: !!row.paid })
        const m = await staffAuth(env, branchId, p, 'manager')
        by = { ...by, actor: m.id, name: m.name }
      }
      const order = await cancelOrder(env, branchId, row.id, by)
      if (order.member) c.exec.waitUntil(passChanged(env, [order.member]).catch(e => console.error('pass', e)))
      if (row.paid) taxInvoices()
      return ok({ order })
    }
    case 'order.paid': {
      const paid = await settleOrder(env, branchId, text(p.id, 64), p.pay)
      // the stamp that came with the payment reaches the guest's wallet card
      if (paid.member) c.exec.waitUntil(passChanged(env, [paid.member]).catch(e => console.error('pass', e)))
      taxInvoices()
      return ok({ order: paid.order })
    }

    case 'shift.open': {
      // whoever opens the drawer says who they are and how much cash is in it to start
      const s = await staffAuth(env, branchId, p)
      return ok({ shift: await openShift(env, branchId, { id: s.id, name: s.name }, Number(p.float ?? 0)) })
    }
    case 'shift.close': {
      // only a manager counts the drawer and closes the shift
      const m = await staffAuth(env, branchId, p, 'manager')
      return ok({ shift: await closeShift(env, branchId, { id: m.id, name: m.name }, Number(p.counted), text(p.note, 200)) })
    }

    case 'folio.close': {
      // reception settles everything a room charged
      const closed = await closeFolio(env, branchId, text(p.room, 16), p.pay)
      taxInvoices()
      return ok(closed)
    }

    case 'bill.split': {
      const table = text(p.table, 16)
      if (!(await first(env, 'SELECT 1 FROM branch_tables WHERE branch_id = ? AND id = ?', branchId, table))) fail(404, 'unknown table')
      return ok({ bill: await setSplit(env, branchId, table, p.mode, p.people) })
    }
    case 'bill.pay': {
      // one share of a table's bill, or 'all' that is left
      const table = text(p.table, 16)
      if (!(await first(env, 'SELECT 1 FROM branch_tables WHERE branch_id = ? AND id = ?', branchId, table))) fail(404, 'unknown table')
      const res = await payShare(env, branchId, table, text(p.share, 80) || 'all', p.pay)
      // the whole check is paid: this visit is over, its links die, the table waits to be opened again
      if (!(await unpaidAt(env, branchId, table))) await batch(env, closeTableStmts(env, branchId, table, 'paid'))
      if (res.stamped.length) c.exec.waitUntil(passChanged(env, res.stamped).catch(e => console.error('pass', e)))
      taxInvoices()
      return ok({ bill: res.bill })
    }

    case 'table.close': {
      // the guests have finished: their ordering sessions at this table end, and the next guest scans again
      const table = text(p.table, 16)
      if (!(await first(env, 'SELECT 1 FROM branch_tables WHERE branch_id = ? AND id = ?', branchId, table))) fail(404, 'unknown table')
      await batch(env, [...closeTableStmts(env, branchId, table, 'waiter'), ...clearBillStmts(env, branchId, table), stmt(env, 'UPDATE occupancy SET since = NULL, empty_since = NULL WHERE branch_id = ? AND table_id = ?', branchId, table)])
      return ok()
    }

    case 'table.open': {
      // new guests sit down: a new key, so a new link for them; every older link stays dead
      const table = text(p.table, 16)
      if (!(await first(env, 'SELECT 1 FROM branch_tables WHERE branch_id = ? AND id = ?', branchId, table))) fail(404, 'unknown table')
      const key = await openTable(env, branchId, table)
      // a phone already waiting at the table sits down with it
      await seatTable(env, branchId, table, true)
      return ok({ table, key })
    }

    case 'table.seat': {
      // the first phone at a table: the waiter sees the guests sitting there and lets the phone in, or refuses it
      const table = text(p.table, 16)
      if (!(await first(env, 'SELECT 1 FROM branch_tables WHERE branch_id = ? AND id = ?', branchId, table))) fail(404, 'unknown table')
      return ok({ table, key: await seatTable(env, branchId, table, p.yes !== false) })
    }

    case 'table.call.clear': {
      const table = text(p.table, 16)
      const kind = (CALL_KINDS as readonly string[]).includes(String(p.kind)) ? String(p.kind) : null
      await batch(env, [
        kind ? stmt(env, 'DELETE FROM table_calls WHERE branch_id = ? AND table_id = ? AND kind = ?', branchId, table, kind) : stmt(env, 'DELETE FROM table_calls WHERE branch_id = ? AND table_id = ?', branchId, table),
        emit(env, branchId, 'table.call.clear', { table, ...(kind ? { kind } : {}) }),
        bump(env, branchId)
      ])
      return ok()
    }

    case 'mode.changed': {
      if (!isMode(p.mode)) fail(400, 'bad mode')
      const s = await staffAuth(env, branchId, p, 'manager')
      await batch(env, [stmt(env, 'UPDATE branches SET mode = ?, mode_ts = ?, mode_by = ? WHERE id = ?', p.mode, now, s.id, branchId), emit(env, branchId, 'mode.changed', { mode: p.mode }), bump(env, branchId)])
      return ok({ mode: { mode: p.mode, ts: now, by: s.id } })
    }

    case 'attendance.in':
    case 'attendance.out': {
      const s = await staffAuth(env, branchId, p)
      const open = await first<{ id: string; in_ts: number }>(env, 'SELECT id, in_ts FROM attendance WHERE staff_id = ? AND out_ts IS NULL', s.id)
      if (type === 'attendance.in') {
        if (open) fail(409, 'already in')
        const record = { id: timeId('a', now), staffId: s.id, inTs: now }
        await batch(env, [stmt(env, 'INSERT INTO attendance (id, branch_id, staff_id, in_ts) VALUES (?, ?, ?, ?)', record.id, branchId, s.id, now), emit(env, branchId, type, { staffId: s.id }), bump(env, branchId)])
        return ok({ record })
      }
      if (!open) fail(409, 'not in')
      await batch(env, [stmt(env, 'UPDATE attendance SET out_ts = ? WHERE id = ?', now, open!.id), emit(env, branchId, type, { staffId: s.id }), bump(env, branchId)])
      return ok({ record: { id: open!.id, staffId: s.id, inTs: open!.in_ts, outTs: now } })
    }

    case 'auth.check': {
      // a manager by default; the waiter's screen checks its waiter the same way
      const s = await staffAuth(env, branchId, p, p.role === 'waiter' ? 'waiter' : 'manager')
      return ok({ staff: { id: s.id, name: s.name, role: s.role } })
    }

    case 'menu.soldout': {
      await staffAuth(env, branchId, p, 'manager')
      const id = text(p.id, 40)
      const { items } = await menuIndex(env)
      if (!items.has(id)) fail(404, 'unknown item')
      await batch(env, [
        p.soldOut === true ? stmt(env, 'INSERT OR IGNORE INTO sold_out (branch_id, item_id) VALUES (?, ?)', branchId, id) : stmt(env, 'DELETE FROM sold_out WHERE branch_id = ? AND item_id = ?', branchId, id),
        bump(env, branchId)
      ])
      return ok()
    }

    case 'inventory.receive':
    case 'inventory.count': {
      await staffAuth(env, branchId, p, 'manager')
      const ing = text(p.ingredient, 40)
      const qty = num(p.qty, 0, 1_000_000)
      const ingredients = await ingredientMap(env)
      if (!ingredients.has(ing)) fail(404, 'unknown ingredient')
      if (qty === null || (type === 'inventory.receive' && qty === 0)) fail(400, 'bad quantity')
      const id = timeId('m', now)
      if (type === 'inventory.receive') {
        const unitCost = num(p.unitCost, 0, 100000)
        await batch(env, [
          stmt(env, 'INSERT INTO stock (branch_id, ingredient_id, qty) VALUES (?, ?, ?) ON CONFLICT(branch_id, ingredient_id) DO UPDATE SET qty = qty + excluded.qty', branchId, ing, qty),
          stmt(env, 'INSERT INTO stock_moves (id, branch_id, ingredient_id, ts, qty, kind, unit_cost) VALUES (?, ?, ?, ?, ?, ?, ?)', id, branchId, ing, now, qty, 'receive', unitCost ?? ingredients.get(ing)!.cost)
        ])
      } else {
        const cur = (await first<{ qty: number }>(env, 'SELECT qty FROM stock WHERE branch_id = ? AND ingredient_id = ?', branchId, ing))?.qty ?? 0
        await batch(env, [
          stmt(env, 'INSERT INTO stock (branch_id, ingredient_id, qty) VALUES (?, ?, ?) ON CONFLICT(branch_id, ingredient_id) DO UPDATE SET qty = excluded.qty', branchId, ing, qty),
          stmt(env, 'INSERT INTO stock_moves (id, branch_id, ingredient_id, ts, qty, kind) VALUES (?, ?, ?, ?, ?, ?)', id, branchId, ing, now, qty! - cur, 'count')
        ])
      }
      return ok({ stock: (await stockOf(env, branchId))[ing] ?? 0 })
    }

    case 'waste.log': {
      await staffAuth(env, branchId, p, 'manager')
      const kind = p.kind === 'item' ? 'item' : 'ingredient'
      const ref = text(p.ref, 40)
      const qty = num(p.qty, 0.001, kind === 'item' ? 99 : 1_000_000)
      const reason = WASTE_REASONS.find(x => x === p.reason) ?? fail(400, 'bad reason')
      const [menu, ingredients] = await Promise.all([menuIndex(env), ingredientMap(env)])
      const item = kind === 'item' ? menu.items.get(ref) : null
      if (kind === 'item' ? !item : !ingredients.has(ref)) fail(404, 'unknown thing')
      if (qty === null) fail(400, 'bad quantity')
      // a thrown-away drink used what its recipe says; thrown-away stock is just that stock
      const used = item ? lineUsage(item, normalizeChoice(item, { id: ref, qty: qty! })) : { [ref]: qty! }
      const cost = item && !item.recipe?.length ? unitPrice(item, {}) * qty! : costOf(used, ingredients)
      const entry = { id: timeId('w', now), ts: now, kind, ref, qty: qty!, reason, cost: Math.round(cost * 1000) / 1000, ...(text(p.note, 120) ? { note: text(p.note, 120) } : {}) }
      await batch(env, [
        stmt(env, 'INSERT INTO waste (id, branch_id, ts, kind, ref, qty, reason, note, cost) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', entry.id, branchId, now, kind, ref, entry.qty, reason, entry.note ?? null, entry.cost),
        ...stockMoves(env, branchId, used, -1, 'waste', entry.id, now)
      ])
      return ok({ entry })
    }

    case 'customer.scan': {
      // the card's barcode, the member code typed in, or the guest's phone number when they have no card at hand
      const raw = String(p.text ?? '').trim()
      const code = memberFromScan(raw)
      const phone = /^[+\d\s\-٠-٩]{7,20}$/.test(raw) ? normalizePhone(raw, env.COUNTRY_CODE) : null
      const byPhone = phone ? await customerByPhone(env, phone) : null
      if (!byPhone && !code) fail(400, 'not a card')
      const customer = byPhone ?? await getCustomer(env, code!)
      return ok({ customer: { ...customer, phone: undefined }, card: loyaltyOf(customer), goal: LOYALTY_GOAL })
    }

    case 'customer.gift': {
      const clock = await clockOf(env)
      const customer = await getCustomer(env, text(p.member, 12))
      const b = birthdayNear(customer.birthday, clock.dayKey(now))
      if (!b || customer.giftYear === b.year) fail(404, 'no birthday gift due')
      await run(env, 'UPDATE customers SET gift_year = ? WHERE id = ?', b!.year, customer.id)
      return ok({ customer: { ...customer, giftYear: b!.year, phone: undefined } })
    }

    case 'signage.save':
    case 'signage.skip':
    case 'signage.restart':
    case 'signage.identify': {
      await staffAuth(env, branchId, p, 'manager')
      if (type === 'signage.identify') {
        await batch(env, [stmt(env, 'UPDATE branches SET identify_until = ?, signage_rev = signage_rev + 1 WHERE id = ?', now + 8000, branchId)])
        return ok()
      }
      let config: SignageConfig
      if (type === 'signage.save') {
        config = parseConfig(p) ?? fail(400, 'bad config')
      } else {
        const cur = await signageOf(env, branchId)
        const id = Number(p.id)
        const screen = cur.screens.find(x => x.id === id) ?? fail(404, 'unknown screen')
        const clock = await clockOf(env)
        const anchor = type === 'signage.skip' ? skippedAnchor(screen, cur.contents, now, clock.hour) : now
        config = { ...cur, screens: cur.screens.map(x => (x.id === id ? { ...x, anchor } : x)) }
      }
      const row = await first<{ signage_rev: number }>(env, 'UPDATE branches SET signage = ?, signage_rev = signage_rev + 1 WHERE id = ? RETURNING signage_rev', JSON.stringify(config), branchId)
      return ok({ rev: row?.signage_rev })
    }

    case 'audio.save': {
      await staffAuth(env, branchId, p, 'manager')
      const config = parseAudio(p) ?? fail(400, 'bad config')
      return ok({ rev: await saveAudio(env, branchId, config!) })
    }

    case 'audio.control': {
      await staffAuth(env, branchId, p, 'manager')
      const control = parseControl(p) ?? fail(400, 'bad command')
      return ok({ rev: await controlAudio(env, branchId, control!) })
    }

    /** A zone's player says what it is playing. It needs no PIN (it is a paired device) and does not change the setup. */
    case 'audio.report': {
      const zone = num(p.zone, 1, 99)
      if (zone === null) fail(400, 'zone required')
      await run(env, 'INSERT INTO audio_status (branch_id, zone, track_id, playing, error, ts) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(branch_id, zone) DO UPDATE SET track_id = excluded.track_id, playing = excluded.playing, error = excluded.error, ts = excluded.ts',
        branchId, Math.round(zone!), text(p.trackId, 40) || null, p.playing === true ? 1 : 0, text(p.error, 80) || null, now)
      return ok()
    }

    case 'device.ping': {
      const { deviceId } = await requireDevice(c)
      const screen = text(p.screen, 30)
      if (!screen) fail(400, 'screen required')
      await run(env, 'INSERT INTO devices (id, branch_id, screen, last_seen) VALUES (?, ?, ?, ?) ON CONFLICT(branch_id, id) DO UPDATE SET screen = excluded.screen, last_seen = excluded.last_seen', deviceId, branchId, screen, now)
      return ok()
    }

    case 'basket.update': {
      const { items, categoryOf } = await menuIndex(env)
      const lines = (Array.isArray(p.lines) ? p.lines : []).slice(0, 50).flatMap(raw => {
        const x = raw as Record<string, unknown>
        const item = items.get(text(x.id, 40))
        if (!item) return []
        const ch = normalizeChoice(item, { id: item.id, qty: Number(x.qty) || 1, size: text(x.size, 4) || undefined, milk: text(x.milk, 16) || undefined, without: Array.isArray(x.without) ? x.without.map(String) : undefined, extra: Array.isArray(x.extra) ? x.extra.map(String) : undefined })
        return [{ ...ch, price: unitPrice(item, ch), station: categoryOf.get(item.id)?.station ?? '' }]
      })
      if (!lines.length) {
        await batch(env, [stmt(env, 'DELETE FROM baskets WHERE branch_id = ?', branchId), bump(env, branchId)])
        return ok()
      }
      const code = p.member ? memberFromScan(String(p.member)) : null
      const member = code ? await getCustomer(env, code).catch(() => null) : null
      const clock = await clockOf(env)
      const basket = { lines, table: text(p.table, 16) || COUNTER, total: Math.round(lines.reduce((s, l) => s + l.price * l.qty, 0) * 1000) / 1000, ts: now, ...(member ? { guest: basketGuest(member, clock.dayKey(now)) } : {}) }
      await batch(env, [stmt(env, 'INSERT INTO baskets (branch_id, data, ts) VALUES (?, ?, ?) ON CONFLICT(branch_id) DO UPDATE SET data = excluded.data, ts = excluded.ts', branchId, JSON.stringify(basket), now), bump(env, branchId)])
      return ok()
    }

    case 'basket.clear':
      await batch(env, [stmt(env, 'DELETE FROM baskets WHERE branch_id = ?', branchId), bump(env, branchId)])
      return ok()

    case 'lost.resolve': {
      const status = p.status === 'returned' ? 'returned' : 'dismissed'
      await batch(env, [stmt(env, 'UPDATE lost_items SET status = ? WHERE id = ? AND branch_id = ?', status, text(p.id, 64), branchId), bump(env, branchId)])
      return ok()
    }

    /* ---------- the team and devices, by the branch manager ---------- */

    case 'staff.save': {
      await staffAuth(env, branchId, p, 'manager')
      return ok({ staff: await saveStaff(env, branchId, (p.member ?? {}) as Record<string, unknown>) })
    }

    case 'staff.remove': {
      const me = await staffAuth(env, branchId, p, 'manager')
      const id = text(p.id, 64)
      if (id === me.id) fail(409, 'cannot remove yourself')
      await batch(env, [stmt(env, 'UPDATE staff SET active = 0 WHERE id = ? AND branch_id = ?', id, branchId), bump(env, branchId)])
      return ok()
    }

    case 'pair.code': {
      await staffAuth(env, branchId, p, 'manager')
      return ok(await newPairingCode(env, branchId, p.purpose === 'camera' ? 'camera' : 'screen'))
    }

    case 'callkey.show': {
      await staffAuth(env, branchId, p, 'manager')
      const b = await getBranch(env, branchId)
      return ok({ key: b.call_key, url: `${c.env.PUBLIC_URL}/api/call?b=${b.id}&key=${b.call_key}&table=` })
    }
  }
  return fail(400, 'unknown event')
}

/** Adds a team member or changes one. A new member needs a PIN; an existing one keeps theirs unless a new one is given. */
export async function saveStaff(env: Env, branchId: string, m: Record<string, unknown>): Promise<PublicStaff> {
  const id = text(m.id, 64)
  const name = text(m.name, 60)
  if (!name) fail(400, 'name required')
  if (!isRole(m.role)) fail(400, 'bad role')
  const shift = parseShift(m.shift)
  const pin = m.pin === undefined || m.pin === '' ? null : String(m.pin)
  if (pin !== null && !validPin(pin)) fail(400, 'PIN is 4 to 6 digits')
  const existing = id ? await first<{ id: string }>(env, 'SELECT id FROM staff WHERE id = ? AND branch_id = ?', id, branchId) : null
  if (!existing && pin === null) fail(400, 'PIN required')
  const h = pin !== null ? await hashPin(pin) : null
  const sid = existing?.id ?? timeId('st')
  if (existing) {
    await run(env, `UPDATE staff SET name = ?, role = ?, shift = ?, active = 1${h ? ', pin_hash = ?, pin_salt = ?' : ''} WHERE id = ?`, name, m.role, shift ? JSON.stringify(shift) : null, ...(h ? [h.hash, h.salt] : []), sid)
  } else {
    await run(env, 'INSERT INTO staff (id, branch_id, name, role, pin_hash, pin_salt, shift, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', sid, branchId, name, m.role, h!.hash, h!.salt, shift ? JSON.stringify(shift) : null, Date.now())
  }
  await bump(env, branchId).run()
  return { id: sid, branchId, name, role: m.role as PublicStaff['role'], active: true, ...(shift ? { shift } : {}) }
}

/** Tells a guest's wallet card that their order is ready. Only phones that added the card get it. */
async function notifyReady(env: Env, member: string, no: number) {
  try {
    const c = await getCustomer(env, member)
    const body = texts.ready(c.lang, no)
    await passChanged(env, [member], { title: c.lang === 'en' ? currentBrand().shortEn : currentBrand().shortAr, body, id: `ready-${no}-${Date.now()}` })
  } catch (e) {
    console.error('ready notification', e instanceof Error ? e.message : e)
  }
}
