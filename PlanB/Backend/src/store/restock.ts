import { normalizePhone } from '../../../Shared/customers/logic.ts'
import { timeId } from '../../../Shared/ids.ts'
import { alertMessage, dailyUse, LEVEL_RANK, needOf, orderMessage, PACE_DAYS, type Need, type NeedLevel } from '../../../Shared/inventory/restock.ts'
import type { Unit } from '../../../Shared/inventory/types.ts'
import type { Env } from '../env.ts'
import { all, batch, first, parse, run, stmt } from '../lib/db.ts'
import { fail } from '../lib/http.ts'
import { clockOf, currentBrand, getSettings } from '../lib/settings.ts'
import { sendSms, smsReady } from '../messaging/sms.ts'
import { audit } from './audit.ts'
import { emit, getBranch, listBranches } from './branch.ts'
import { getIngredients, stockOf } from './menu.ts'

/*
  Running low (Shared/inventory/restock.ts): every few minutes each branch's stock is compared with the
  owner's minimum and with how fast it really goes. What is short is written down once (stock_alerts) and
  the owner is told by SMS, again only when it gets worse (low, then out), and only during opening hours.
  The screens of the branch hear it too (event `stock.low`).

  The order to the supplier is ready at the same time: Admin → "المخزون والطلبيات" groups what is short by
  supplier with the quantity to buy, and one tap sends it by WhatsApp from the owner's phone and records it.
  With `auto` on, a supplier with a phone gets the order by SMS by itself. When it arrives, "received" puts
  the quantities into the stock. An ingredient already on an open order is not warned about again.
*/

const DAY = 86_400_000
const PACE_FRESH = 6 * 3_600_000
/** how often the cron looks (minutes) */
export const CHECK_EVERY = 10
/** an owner is told at most this often about things that are only low (an ingredient running out is told at once) */
const QUIET_MS = 3 * 3_600_000

export interface RestockConfig {
  /** warn the owner by SMS */
  sms: boolean
  /** more phones to warn (a manager), besides the owners */
  phones: string[]
  /** send the order to the supplier by SMS by itself when something is low or out */
  auto: boolean
}
const EMPTY: RestockConfig = { sms: true, phones: [], auto: false }

export async function getRestock(env: Env): Promise<RestockConfig> {
  const row = await first<{ value: string }>(env, `SELECT value FROM settings WHERE key = 'restock'`)
  return { ...EMPTY, ...parse<Partial<RestockConfig>>(row?.value, {}) }
}

export async function saveRestock(env: Env, patch: Record<string, unknown>): Promise<RestockConfig> {
  const cur = await getRestock(env)
  const phones = Array.isArray(patch.phones)
    ? [...new Set(patch.phones.map(p => normalizePhone(p, env.COUNTRY_CODE)).filter((p): p is string => !!p))].slice(0, 5)
    : cur.phones
  const next: RestockConfig = {
    sms: typeof patch.sms === 'boolean' ? patch.sms : cur.sms,
    phones,
    auto: typeof patch.auto === 'boolean' ? patch.auto : cur.auto
  }
  await run(env, `INSERT INTO settings (key, value) VALUES ('restock', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, JSON.stringify(next))
  return next
}

/* ---------- suppliers ---------- */

export interface Supplier { id: string; name: string; phone: string | null; note: string }

export const getSuppliers = async (env: Env): Promise<Supplier[]> =>
  (await all<{ id: string; name: string; phone: string | null; note: string | null }>(env, 'SELECT id, name, phone, note FROM suppliers WHERE active = 1 ORDER BY name'))
    .map(s => ({ id: s.id, name: s.name, phone: s.phone, note: s.note ?? '' }))

/** Replaces the list of suppliers and who each ingredient is bought from. A supplier taken off stays in old orders by name. */
export async function saveSuppliers(env: Env, raw: unknown, assign: unknown): Promise<Supplier[]> {
  if (!Array.isArray(raw) || raw.length > 100) fail(400, 'bad list')
  const list = (raw as Record<string, unknown>[]).map(x => {
    const name = typeof x.name === 'string' ? x.name.trim().slice(0, 80) : ''
    if (!name) fail(400, 'supplier name required')
    const id = typeof x.id === 'string' && /^sup-[a-z0-9-]{1,40}$/.test(x.id) ? x.id : timeId('sup')
    const rawPhone = typeof x.phone === 'string' ? x.phone.trim() : ''
    const phone = rawPhone ? normalizePhone(rawPhone, env.COUNTRY_CODE) ?? fail(400, 'bad phone', { name }) : null
    return { id, name, phone, note: typeof x.note === 'string' ? x.note.trim().slice(0, 200) : '' }
  })
  const ids = new Set(list.map(s => s.id))
  const links = assign && typeof assign === 'object' ? Object.entries(assign as Record<string, unknown>) : []
  await batch(env, [
    stmt(env, 'UPDATE suppliers SET active = 0 WHERE id NOT IN (SELECT value FROM json_each(?))', JSON.stringify([...ids])),
    ...list.map(s => stmt(env, `INSERT INTO suppliers (id, name, phone, note, active) VALUES (?, ?, ?, ?, 1)
      ON CONFLICT(id) DO UPDATE SET name = excluded.name, phone = excluded.phone, note = excluded.note, active = 1`, s.id, s.name, s.phone, s.note)),
    ...links.filter(([ing]) => /^[a-z0-9_-]{1,40}$/.test(ing))
      .map(([ing, sup]) => stmt(env, 'UPDATE ingredients SET supplier_id = ? WHERE id = ?', typeof sup === 'string' && ids.has(sup) ? sup : null, ing)),
    stmt(env, 'UPDATE ingredients SET supplier_id = NULL WHERE supplier_id IS NOT NULL AND supplier_id NOT IN (SELECT value FROM json_each(?))', JSON.stringify([...ids]))
  ])
  return getSuppliers(env)
}

/* ---------- what is short ---------- */

/** What the branch uses of each ingredient per day, from what left the shelf (orders, waste) over the last two weeks. */
export async function paceOf(env: Env, branchId: string, now = Date.now()): Promise<Record<string, number>> {
  const row = await first<{ ts: number; data: string }>(env, 'SELECT ts, data FROM stock_pace WHERE branch_id = ?', branchId)
  if (row && now - row.ts < PACE_FRESH) return parse<Record<string, number>>(row.data, {})
  const since = now - PACE_DAYS * DAY
  const [rows, start] = await Promise.all([
    all<{ ingredient_id: string; taken: number }>(env,
      `SELECT ingredient_id, -SUM(qty) AS taken FROM stock_moves WHERE branch_id = ? AND ts > ? AND kind IN ('order', 'cancel', 'waste') GROUP BY ingredient_id`, branchId, since),
    first<{ ts: number | null }>(env, `SELECT MIN(ts) AS ts FROM stock_moves WHERE branch_id = ? AND ts > ?`, branchId, since)
  ])
  const span = now - (start?.ts ?? now)
  const pace = Object.fromEntries(rows.map(r => [r.ingredient_id, dailyUse(r.taken, span)]).filter(([, v]) => (v as number) > 0))
  await run(env, 'INSERT INTO stock_pace (branch_id, ts, data) VALUES (?, ?, ?) ON CONFLICT(branch_id) DO UPDATE SET ts = excluded.ts, data = excluded.data', branchId, now, JSON.stringify(pace))
  return pace
}

export interface NeedRow extends Need { name: string; ar: string; en: string; unit: Unit; cost: number; supplier: string | null; min: number; par: number; daily: number
  /** already on an open order to the supplier: how much */
  onOrder: number }

/** Everything the branch is short of, worst first, with what to order. */
export async function needsOf(env: Env, branchId: string, now = Date.now()): Promise<NeedRow[]> {
  const [ingredients, stock, pace, links, open] = await Promise.all([
    getIngredients(env), stockOf(env, branchId), paceOf(env, branchId, now),
    all<{ id: string; supplier_id: string | null }>(env, 'SELECT id, supplier_id FROM ingredients WHERE active = 1'),
    openOrders(env, branchId)
  ])
  const supplierOf = new Map(links.map(l => [l.id, l.supplier_id]))
  const ordered = new Map<string, number>()
  for (const o of open) for (const l of o.lines) ordered.set(l.id, (ordered.get(l.id) ?? 0) + l.qty)
  const out: NeedRow[] = []
  for (const i of ingredients) {
    const need = needOf({ id: i.id, unit: i.unit, qty: stock[i.id] ?? 0, min: i.min, par: i.par, daily: pace[i.id] ?? 0 })
    if (!need) continue
    out.push({ ...need, name: i.ar, ar: i.ar, en: i.en, unit: i.unit, cost: i.cost, supplier: supplierOf.get(i.id) ?? null, min: i.min, par: i.par, daily: pace[i.id] ?? 0, onOrder: ordered.get(i.id) ?? 0 })
  }
  return out.sort((a, b) => LEVEL_RANK[b.level] - LEVEL_RANK[a.level] || (a.days ?? Infinity) - (b.days ?? Infinity) || a.en.localeCompare(b.en))
}

/** The phones the owner wants warned: every owner, and the extra ones in the settings. */
async function ownerPhones(env: Env, cfg: RestockConfig): Promise<string[]> {
  const listed = env.OWNER_PHONES.split(',').map(p => p.trim()).filter(Boolean)
  const more = (await all<{ phone: string }>(env, 'SELECT phone FROM owners')).map(r => r.phone)
  return [...new Set([...listed, ...more, ...cfg.phones])]
}

const adminLink = (env: Env, branchId: string) => `${env.PUBLIC_URL.replace(/\/+$/, '')}/admin/#/restock/${branchId}`

/**
 * Looks at one branch: writes down what became short, forgets what is fine again, and warns the owner
 * about what got worse. Returns what was short and whether anybody was told.
 */
export async function checkBranch(env: Env, branchId: string, now = Date.now()): Promise<{ needs: NeedRow[]; told: string[]; sentTo: number; autoOrders: string[] }> {
  const [needs, alerts, cfg, settings, clock, branch] = await Promise.all([
    needsOf(env, branchId, now),
    all<{ ingredient_id: string; level: NeedLevel; told: NeedLevel | null; told_ts: number | null }>(env, 'SELECT ingredient_id, level, told, told_ts FROM stock_alerts WHERE branch_id = ?', branchId),
    getRestock(env), getSettings(env), clockOf(env), getBranch(env, branchId)
  ])
  const was = new Map(alerts.map(a => [a.ingredient_id, a]))
  const short = new Set(needs.map(n => n.id))
  const writes = [
    stmt(env, 'DELETE FROM stock_alerts WHERE branch_id = ? AND ingredient_id NOT IN (SELECT value FROM json_each(?))', branchId, JSON.stringify([...short])),
    ...needs.map(n => stmt(env, `INSERT INTO stock_alerts (branch_id, ingredient_id, level, ts) VALUES (?, ?, ?, ?)
      ON CONFLICT(branch_id, ingredient_id) DO UPDATE SET level = excluded.level`, branchId, n.id, n.level, now))
  ]
  await batch(env, writes)

  // new to tell: worse than what the owner last heard, and not already on its way from a supplier
  const fresh = needs.filter(n => {
    const told = was.get(n.id)?.told
    return n.onOrder <= 0 && (!told || LEVEL_RANK[n.level] > LEVEL_RANK[told])
  })
  if (!fresh.length) return { needs, told: [], sentTo: 0, autoOrders: [] }

  // the screens of the branch show it whatever the hour
  await emit(env, branchId, 'stock.low', { items: fresh.map(n => ({ id: n.id, level: n.level })) }).run()

  // the phones only while the branch is open; something that ran out does not wait for the quiet period
  const hour = clock.hour(now)
  const open = settings.openHour < settings.closeHour ? hour >= settings.openHour && hour < settings.closeHour : hour >= settings.openHour || hour < settings.closeHour
  const lastTold = Math.max(0, ...alerts.map(a => a.told_ts ?? 0))
  const urgent = fresh.some(n => n.level === 'out')
  if (!open || (!urgent && now - lastTold < QUIET_MS)) return { needs, told: [], sentTo: 0, autoOrders: [] }

  const brand = currentBrand()
  let sentTo = 0
  if (cfg.sms) {
    const body = alertMessage(brand.nameAr, branch.name_ar, fresh, adminLink(env, branchId), true)
    for (const phone of await ownerPhones(env, cfg)) if ((await sendSms(env, phone, body)).ok) sentTo++
  }
  const autoOrders = cfg.auto ? await autoOrder(env, branchId, fresh.filter(n => n.level !== 'soon')) : []
  await batch(env, fresh.map(n => stmt(env, 'UPDATE stock_alerts SET told = ?, told_ts = ? WHERE branch_id = ? AND ingredient_id = ?', n.level, now, branchId, n.id)))
  return { needs, told: fresh.map(n => n.id), sentTo, autoOrders }
}

/** The cron's part: every branch, every few minutes. */
export async function checkAllBranches(env: Env, now = Date.now()) {
  if (Math.floor(now / 60_000) % CHECK_EVERY !== 0) return
  for (const b of await listBranches(env)) {
    try { await checkBranch(env, b.id, now) } catch (e) { console.error('restock', b.id, e instanceof Error ? e.message : e) }
  }
}

/* ---------- orders to suppliers ---------- */

export interface PoLine { id: string; qty: number; unit: Unit; cost: number }
export interface PurchaseOrder { id: string; no: number; branchId: string; supplierId: string | null; supplierName: string | null; ts: number; status: 'sent' | 'received' | 'cancelled'; lines: PoLine[]; total: number; note: string; by: string | null; closedTs: number | null }

interface PoRow { id: string; branch_id: string; no: number; supplier_id: string | null; supplier_name: string | null; ts: number; status: PurchaseOrder['status']; lines: string; total: number; note: string | null; by: string | null; closed_ts: number | null }
const toPo = (r: PoRow): PurchaseOrder => ({ id: r.id, no: r.no, branchId: r.branch_id, supplierId: r.supplier_id, supplierName: r.supplier_name, ts: r.ts, status: r.status, lines: parse<PoLine[]>(r.lines, []), total: r.total, note: r.note ?? '', by: r.by, closedTs: r.closed_ts })

export const openOrders = async (env: Env, branchId: string) =>
  (await all<PoRow>(env, `SELECT * FROM purchase_orders WHERE branch_id = ? AND status = 'sent' ORDER BY ts DESC`, branchId)).map(toPo)

export const recentOrders = async (env: Env, branchId: string, limit = 20) =>
  (await all<PoRow>(env, `SELECT * FROM purchase_orders WHERE branch_id = ? AND status != 'sent' ORDER BY ts DESC LIMIT ?`, branchId, limit)).map(toPo)

/** The order grouped by supplier, as the owner would send it now: what is short and not on an open order yet. */
export async function drafts(env: Env, branchId: string, needs?: NeedRow[]) {
  const [list, suppliers, branch] = await Promise.all([needs ?? needsOf(env, branchId), getSuppliers(env), getBranch(env, branchId)])
  const brand = currentBrand()
  const byId = new Map(suppliers.map(s => [s.id, s]))
  const groups = new Map<string, NeedRow[]>()
  for (const n of list) {
    if (n.onOrder > 0 || n.order <= 0) continue
    const key = n.supplier && byId.has(n.supplier) ? n.supplier : ''
    groups.set(key, [...(groups.get(key) ?? []), n])
  }
  return [...groups.entries()].map(([key, lines]) => {
    const s = byId.get(key) ?? null
    const message = orderMessage(brand.nameAr, branch.name_ar, lines.map(l => ({ name: l.ar, qty: l.order, unit: l.unit })), true)
    return {
      supplierId: s?.id ?? null, supplierName: s?.name ?? null, phone: s?.phone ?? null,
      lines: lines.map(l => ({ id: l.id, qty: l.order, unit: l.unit, cost: l.cost, level: l.level })),
      total: Math.round(lines.reduce((t, l) => t + l.order * l.cost, 0) * 1000) / 1000,
      message
    }
  })
}

/** Records an order to a supplier. The owner sends it themselves (WhatsApp); `sms` sends it from here. */
export async function placeOrder(env: Env, branchId: string, input: { supplierId?: unknown; lines?: unknown; note?: unknown }, by: string, opts: { sms?: boolean } = {}): Promise<{ order: PurchaseOrder; message: string; whatsapp: string | null; sms: boolean }> {
  const branch = await getBranch(env, branchId)
  const ingredients = new Map((await getIngredients(env)).map(i => [i.id, i]))
  const raw = Array.isArray(input.lines) ? (input.lines as Record<string, unknown>[]) : []
  const lines: PoLine[] = []
  for (const x of raw.slice(0, 100)) {
    const ing = ingredients.get(String(x.id))
    const qty = Math.round(Number(x.qty) * 1000) / 1000
    if (!ing || !Number.isFinite(qty) || qty <= 0 || qty > 1e7 || lines.some(l => l.id === ing.id)) continue
    const cost = Number.isFinite(Number(x.cost)) && Number(x.cost) >= 0 ? Math.round(Number(x.cost) * 100000) / 100000 : ing.cost
    lines.push({ id: ing.id, qty, unit: ing.unit, cost })
  }
  if (!lines.length) fail(400, 'nothing to order')
  const supplier = typeof input.supplierId === 'string' ? (await getSuppliers(env)).find(s => s.id === input.supplierId) ?? null : null
  const note = typeof input.note === 'string' ? input.note.trim().slice(0, 300) : ''
  const now = Date.now()
  const id = timeId('po', now)
  const total = Math.round(lines.reduce((t, l) => t + l.qty * l.cost, 0) * 1000) / 1000
  const row = await first<{ no: number }>(env, `INSERT INTO purchase_orders (id, branch_id, no, supplier_id, supplier_name, ts, status, lines, total, note, by)
    VALUES (?, ?, (SELECT COALESCE(MAX(no), 0) + 1 FROM purchase_orders WHERE branch_id = ?), ?, ?, ?, 'sent', ?, ?, ?, ?) RETURNING no`,
    id, branchId, branchId, supplier?.id ?? null, supplier?.name ?? null, now, JSON.stringify(lines), total, note || null, by)
  const brand = currentBrand()
  const message = orderMessage(brand.nameAr, branch.name_ar, lines.map(l => ({ name: ingredients.get(l.id)!.ar, qty: l.qty, unit: l.unit })), true, note)
  let sms = false
  if (opts.sms && supplier?.phone) sms = (await sendSms(env, supplier.phone, message)).ok
  await audit(env, branchId, by, null, 'purchase.sent', { id, no: row?.no, supplier: supplier?.name ?? null, lines: lines.length, total, sms }).run()
  const order = toPo((await first<PoRow>(env, 'SELECT * FROM purchase_orders WHERE id = ?', id))!)
  return { order, message, whatsapp: supplier?.phone ? `https://wa.me/${supplier.phone.replace(/\D/g, '')}?text=${encodeURIComponent(message)}` : null, sms }
}

/** With `auto` on: what is low or out goes to its supplier by SMS by itself, one order per supplier. */
async function autoOrder(env: Env, branchId: string, needs: NeedRow[]): Promise<string[]> {
  if (!needs.length) return []
  const groups = await drafts(env, branchId, needs)
  const out: string[] = []
  for (const g of groups) {
    if (!g.supplierId || !g.phone) continue
    const r = await placeOrder(env, branchId, { supplierId: g.supplierId, lines: g.lines }, 'auto', { sms: true })
    out.push(r.order.id)
  }
  return out
}

/** The delivery came: its quantities go into the stock at the price paid. `lines` may say what really arrived. */
export async function receiveOrder(env: Env, id: string, got: unknown, by: string): Promise<PurchaseOrder> {
  const row = await first<PoRow>(env, 'SELECT * FROM purchase_orders WHERE id = ?', id) ?? fail(404, 'unknown order')
  if (row.status !== 'sent') fail(409, 'already closed')
  const po = toPo(row)
  const said = new Map((Array.isArray(got) ? (got as Record<string, unknown>[]) : []).map(x => [String(x.id), Math.round(Number(x.qty) * 1000) / 1000]))
  const lines = po.lines.map(l => ({ ...l, qty: said.has(l.id) && Number.isFinite(said.get(l.id)) && said.get(l.id)! >= 0 ? said.get(l.id)! : l.qty })).filter(l => l.qty > 0)
  const now = Date.now()
  const total = Math.round(lines.reduce((t, l) => t + l.qty * l.cost, 0) * 1000) / 1000
  await batch(env, [
    ...lines.flatMap(l => [
      stmt(env, 'INSERT INTO stock (branch_id, ingredient_id, qty) VALUES (?, ?, ?) ON CONFLICT(branch_id, ingredient_id) DO UPDATE SET qty = qty + excluded.qty', po.branchId, l.id, l.qty),
      stmt(env, 'INSERT INTO stock_moves (id, branch_id, ingredient_id, ts, qty, kind, ref, unit_cost) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', `${po.id}:${l.id}:receive`, po.branchId, l.id, now, l.qty, 'receive', po.id, l.cost)
    ]),
    stmt(env, `UPDATE purchase_orders SET status = 'received', lines = ?, total = ?, closed_ts = ? WHERE id = ? AND status = 'sent'`, JSON.stringify(lines), total, now, po.id),
    stmt(env, 'DELETE FROM stock_alerts WHERE branch_id = ? AND ingredient_id IN (SELECT value FROM json_each(?))', po.branchId, JSON.stringify(lines.map(l => l.id))),
    emit(env, po.branchId, 'stock.received', { order: po.id, items: lines.map(l => l.id) }),
    audit(env, po.branchId, by, null, 'purchase.received', { id: po.id, no: po.no, total })
  ])
  return toPo((await first<PoRow>(env, 'SELECT * FROM purchase_orders WHERE id = ?', id))!)
}

export async function cancelPurchase(env: Env, id: string, by: string): Promise<PurchaseOrder> {
  const row = await first<PoRow>(env, 'SELECT * FROM purchase_orders WHERE id = ?', id) ?? fail(404, 'unknown order')
  if (row.status !== 'sent') fail(409, 'already closed')
  await batch(env, [
    stmt(env, `UPDATE purchase_orders SET status = 'cancelled', closed_ts = ? WHERE id = ?`, Date.now(), id),
    audit(env, row.branch_id, by, null, 'purchase.cancelled', { id, no: row.no })
  ])
  return toPo((await first<PoRow>(env, 'SELECT * FROM purchase_orders WHERE id = ?', id))!)
}

/** Everything the owner's page shows for one branch. */
export async function restockState(env: Env, branchId: string) {
  await getBranch(env, branchId)
  const needs = await needsOf(env, branchId)
  const [open, recent, suppliers, cfg, links, d, ings, stock] = await Promise.all([
    openOrders(env, branchId), recentOrders(env, branchId), getSuppliers(env), getRestock(env),
    all<{ id: string; supplier_id: string | null }>(env, 'SELECT id, supplier_id FROM ingredients WHERE active = 1'),
    drafts(env, branchId, needs), getIngredients(env), stockOf(env, branchId)
  ])
  return {
    // every ingredient with what is on the shelf now, for the owner's plain stock list
    levels: ings.map(i => ({ id: i.id, ar: i.ar, en: i.en, unit: i.unit, qty: stock[i.id] ?? 0, min: i.min, par: i.par })),
    needs: needs.map(({ name: _n, ...n }) => n),
    drafts: d.map(g => ({ ...g, whatsapp: g.phone ? `https://wa.me/${g.phone.replace(/\D/g, '')}?text=${encodeURIComponent(g.message)}` : null })),
    open, recent, suppliers, config: cfg,
    assign: Object.fromEntries(links.filter(l => l.supplier_id).map(l => [l.id, l.supplier_id])),
    sms: smsReady(env)
  }
}
