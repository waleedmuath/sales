import { COUNTER } from '../../../Shared/ids.ts'
import { addUsage, allergyConflicts, lineUsage, normalizeChoice, unitPrice, money } from '../../../Shared/menu/logic.ts'
import { costOf } from '../../../Shared/inventory/types.ts'
import { isStatus, moveRefusal, withCancel, withStatus } from '../../../Shared/orders/lifecycle.ts'
import { isOpen, type AllergyAlert, type NewOrderInput, type OrderLine, type OrderSource, type OrderStatus, type PayMethod, type SystemOrder } from '../../../Shared/orders/types.ts'
import { loyaltyOf } from '../../../Shared/customers/logic.ts'
import type { Customer } from '../../../Shared/customers/types.ts'
import type { Env } from '../env.ts'
import { all, batch, first, parse, stmt } from '../lib/db.ts'
import { fail, num, text } from '../lib/http.ts'
import { clockOf, getSettings, payAllowed, tax } from '../lib/settings.ts'
import { acceptsOrders, bump, checkTable, emit, getBranch, nextTicket } from './branch.ts'
import { audit } from './audit.ts'
import { ledger } from './shifts.ts'
import { creditOrder, invoiceOrder } from './fotara.ts'
import { getCustomer, guestOf } from './customers.ts'
import { ingredientMap, menuIndex, soldOutOf, stockMoves } from './menu.ts'

export interface OrderRow {
  id: string; branch_id: string; no: number; ts: number; table_id: string; takeaway: number; status: string; stations: string
  cancelled: number; source: string; lines: string; pay: string | null; paid: number; note: string | null; member_id: string | null
  guest: string | null; allergy: string | null; subtotal: number; discount: number; discount_reason: string | null; tax: number; total: number
  usage: string | null; cost: number; costed: number; pointed: number; rewarded: number; ready_ts: number | null; done_ts: number | null
  held?: number; folio_pay?: string | null; vouch?: string | null
}

export function toOrder(r: OrderRow): SystemOrder {
  return {
    id: r.id, branchId: r.branch_id, no: r.no, ts: r.ts, table: r.table_id, takeaway: !!r.takeaway, status: r.status as OrderStatus,
    stations: parse<Record<string, OrderStatus>>(r.stations, {}), source: r.source as OrderSource, lines: parse<OrderLine[]>(r.lines, []),
    subtotal: r.subtotal, tax: r.tax, total: r.total, cost: r.cost, costed: !!r.costed,
    ...(r.cancelled ? { cancelled: true } : {}), ...(r.held ? { held: true } : {}), ...(r.vouch === 'ask' || r.vouch === 'yes' || r.vouch === 'no' ? { vouch: r.vouch } : {}), ...(r.pay ? { pay: r.pay as PayMethod } : {}), ...(r.paid ? { paid: true } : {}),
    ...(r.note ? { note: r.note } : {}), ...(r.member_id ? { member: r.member_id } : {}), ...(r.guest ? { guest: parse(r.guest, undefined) } : {}),
    ...(r.allergy ? { allergy: parse<AllergyAlert | undefined>(r.allergy, undefined) } : {}),
    ...(r.discount ? { discount: r.discount, ...(r.discount_reason ? { discountReason: r.discount_reason } : {}) } : {}),
    ...(r.ready_ts ? { readyTs: r.ready_ts } : {}), ...(r.done_ts ? { doneTs: r.done_ts } : {})
  }
}

export const orderRow = (env: Env, id: string) => first<OrderRow>(env, 'SELECT * FROM orders WHERE id = ?', id)

/** What the screens of a branch show: every open order and those closed in the last day. */
export async function screenOrders(env: Env, branchId: string, now: number): Promise<SystemOrder[]> {
  const rows = await all<OrderRow>(env,
    `SELECT * FROM orders WHERE branch_id = ? AND (ts > ? OR (cancelled = 0 AND status != 'done')) ORDER BY ts`, branchId, now - 86_400_000)
  return rows.map(toOrder)
}

export async function ordersBetween(env: Env, branchId: string | null, from: number, to: number): Promise<SystemOrder[]> {
  const rows = branchId
    ? await all<OrderRow>(env, 'SELECT * FROM orders WHERE branch_id = ? AND ts >= ? AND ts < ? ORDER BY ts', branchId, from, to)
    : await all<OrderRow>(env, 'SELECT * FROM orders WHERE ts >= ? AND ts < ? ORDER BY ts', from, to)
  return rows.map(toOrder)
}

/** Lines from a sender, checked and priced against the menu. The sender's own prices are never trusted. */
async function priceLines(env: Env, branchId: string, raw: unknown, member: Customer | null) {
  if (!Array.isArray(raw) || !raw.length || raw.length > 50) fail(400, 'bad order')
  const [menu, soldOut, ingredients] = await Promise.all([menuIndex(env), soldOutOf(env, branchId), ingredientMap(env)])
  const lines: OrderLine[] = []
  const usage: Record<string, number> = {}
  let costed = true
  const allergy: AllergyAlert = { allergens: [], items: [], cross: [] }
  const gone: string[] = []
  for (const x of raw as Record<string, unknown>[]) {
    const id = text(x?.id, 40)
    const item = menu.items.get(id)
    const cat = menu.categoryOf.get(id)
    if (!item || !cat) fail(400, 'unknown item', { item: id })
    if (soldOut.includes(id)) { gone.push(id); continue }
    const c = normalizeChoice(item!, {
      id, qty: num(x.qty, 1, 99) ?? 1, size: text(x.size, 4) || undefined, milk: text(x.milk, 16) || undefined,
      without: Array.isArray(x.without) ? x.without.map(String) : undefined, extra: Array.isArray(x.extra) ? x.extra.map(String) : undefined,
      ...(x.sug === true ? { sug: true as const } : {})
    })
    lines.push({ ...c, price: unitPrice(item!, c), station: cat!.station })
    if (!item!.recipe?.length) costed = false
    addUsage(usage, lineUsage(item!, c))
    if (member?.allergies.length) {
      const hit = allergyConflicts(item!, c, member.allergies)
      for (const a of [...hit.contains, ...hit.may]) if (!allergy.allergens.includes(a)) allergy.allergens.push(a)
      if (hit.contains.length && !allergy.items.includes(id)) allergy.items.push(id)
      else if (hit.may.length && !allergy.cross.includes(id)) allergy.cross.push(id)
    }
  }
  if (gone.length) fail(409, 'sold out', { items: gone })
  const severe = (member?.severe ?? []).filter(a => allergy.allergens.includes(a))
  if (severe.length) allergy.severe = severe
  return { lines, usage, cost: costOf(usage, ingredients), costed, allergy: allergy.allergens.length ? allergy : null, menu }
}

/**
 * Creates an order: checked, priced, stock taken out, a loyalty point given, the kitchen told. A sender
 * that retries with the same id gets the same order back.
 */
export async function createOrder(env: Env, branchId: string, raw: Record<string, unknown>, source: OrderSource, member: Customer | null, opts: { vouch?: 'ask' } = {}): Promise<{ order: SystemOrder; customer?: Customer }> {
  const input = raw as unknown as Partial<NewOrderInput>
  const id = text(input.id, 64)
  if (!/^[\w-]{6,64}$/.test(id)) fail(400, 'bad id')
  const existing = await orderRow(env, id)
  // a retry gets its own order back; someone else's id is refused, so ids cannot be used to read other guests' orders
  if (existing) return existing.branch_id === branchId && (existing.member_id ?? null) === (member?.id ?? null) ? { order: toOrder(existing) } : fail(409, 'id taken')

  const branch = await getBranch(env, branchId)
  if (!acceptsOrders(branch)) fail(409, 'closed')
  const table = text(input.table, 16) || COUNTER
  await checkTable(env, branchId, table)
  const { lines, usage, cost, costed, allergy, menu } = await priceLines(env, branchId, input.lines, member)

  const now = Date.now()
  const [settings, clock] = await Promise.all([getSettings(env), clockOf(env)])
  const subtotal = money(lines.reduce((s, l) => s + l.price * l.qty, 0))

  // a completed loyalty card pays for the cheapest drink of the order
  let discount = 0
  let rewarded = false
  if (input.reward === true && member && loyaltyOf(member).rewards > 0) {
    const drinks = lines.filter(l => menu.categoryOf.get(l.id)?.kind === 'drink')
    if (!drinks.length) fail(400, 'no drink for the reward')
    discount = Math.min(...drinks.map(l => l.price))
    rewarded = true
  }
  const taxAmount = tax(subtotal - discount, settings)
  const total = money(subtotal - discount + taxAmount)
  const no = await nextTicket(env, branchId, clock.dayKey(now))
  const stations = Object.fromEntries([...new Set(lines.map(l => l.station))].map(s => [s, 'received']))
  const pay = input.pay === 'cash' || input.pay === 'card' ? input.pay : null
  // a stamp is given when the money is: an order the till or the waiter rang up is paid now, a guest's own order when the waiter collects it
  const earnsNow = !!member && !!pay
  // the guest's standing note ("sauce on the side") goes with every order they place themselves
  const standing = source === 'guest' && member?.note ? member.note : ''
  const typed = text(input.note, 200)
  const note = [typed, standing && !typed.includes(standing) ? standing : ''].filter(Boolean).join(' · ') || null
  // the owner's "cashier first": a guest's own order waits for the cashier before the kitchen sees it;
  // a guest who gave no phone number always waits, so the cashier is the check that they are real
  // every guest order waits for the cashier, who accepts it and sends it to the kitchen
  const held = source === 'guest' ? 1 : 0

  await batch(env, [
    stmt(env, `INSERT INTO orders (id, branch_id, no, ts, table_id, takeaway, status, stations, source, lines, pay, paid, note, member_id, guest, allergy,
      subtotal, discount, discount_reason, tax, total, usage, cost, costed, pointed, rewarded, held, vouch) VALUES (?, ?, ?, ?, ?, ?, 'received', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, branchId, no, now, table, input.takeaway === true || table === COUNTER && source === 'guest' ? 1 : 0, JSON.stringify(stations), source, JSON.stringify(lines),
      pay, pay ? 1 : 0, note, member?.id ?? null, member ? JSON.stringify(guestOf(member)) : null, allergy ? JSON.stringify(allergy) : null,
      subtotal, discount, rewarded ? 'reward' : null, taxAmount, total, JSON.stringify(usage), cost, costed ? 1 : 0, earnsNow ? 1 : 0, rewarded ? 1 : 0, held, opts.vouch ?? null),
    ...stockMoves(env, branchId, usage, -1, 'order', id, now),
    ...(pay ? ledger(env, branchId, 'order', id, pay, total) : []),
    ...(member ? [stmt(env, `UPDATE customers SET points = points + ?, rewards_used = rewards_used + ?, last_visit = ?, last_branch = ? WHERE id = ?`, earnsNow ? 1 : 0, rewarded ? 1 : 0, now, branchId, member.id)] : []),
    emit(env, branchId, 'order.created', { id, no, table, source, items: lines.reduce((s, l) => s + l.qty, 0), total, allergy: !!allergy, ...(held ? { held: true } : {}), ...(opts.vouch ? { vouch: opts.vouch } : {}) }),
    bump(env, branchId)
  ])
  // paid at the till: its tax invoice is queued (store/fotara.ts; nothing when the link is off)
  if (pay) await invoiceOrder(env, id)
  const order = toOrder((await orderRow(env, id))!)
  return { order, ...(member ? { customer: await getCustomer(env, member.id) } : {}) }
}

/** Moves an order (or one station of it) to a status. */
/**
 * Moves an order along (Shared/orders/lifecycle.ts moveRefusal has the rules). `waiter` is the waiter whose
 * PIN was checked; without one nothing can mark an order handed over.
 */
export async function setOrderStatus(env: Env, branchId: string, id: string, status: unknown, station?: string, waiter?: { id: string; name: string }): Promise<SystemOrder> {
  const row = await orderRow(env, id)
  if (!row || row.branch_id !== branchId) return fail(404, 'unknown order')
  if (!isStatus(status)) return fail(400, 'bad status')
  const o = toOrder(row)
  // asking again for where it already is changes nothing (a repeated tap, a resent event)
  if (status === o.status && !station && (status !== 'done' || waiter)) return o
  const refused = moveRefusal(o, status, station, !!waiter)
  if (refused) return fail(refused === 'waiter only' ? 403 : 409, refused)
  const next = withStatus(o, status, Date.now(), station)
  if (next === o) return o
  await batch(env, [
    stmt(env, 'UPDATE orders SET status = ?, stations = ?, ready_ts = ?, done_ts = ? WHERE id = ?', next.status, JSON.stringify(next.stations), next.readyTs ?? null, next.doneTs ?? null, id),
    emit(env, branchId, 'order.status', { id, no: o.no, table: o.table, status: next.status, ...(station ? { station } : {}), ...(waiter ? { by: waiter.name } : {}) }),
    ...(waiter ? [audit(env, branchId, waiter.id, waiter.name, 'order.delivered', { id, no: o.no, table: o.table })] : []),
    bump(env, branchId)
  ])
  return next
}

/** How long the phones at a table have to say whether a new phone's order is theirs, before the cashier decides alone. */
export const VOUCH_MS = 2 * 60_000

/** The cashier sends a guest's held order on to the kitchen. */
export async function releaseOrder(env: Env, branchId: string, id: string): Promise<SystemOrder> {
  const row = await orderRow(env, id)
  if (!row || row.branch_id !== branchId) return fail(404, 'unknown order')
  if (row.cancelled) return fail(409, 'cancelled')
  if (!row.held) return toOrder(row)
  // a new phone's order: the phones at the table are asked first; the cashier decides only once they said yes or did not answer
  if (row.vouch === 'ask' && Date.now() - row.ts < VOUCH_MS) return fail(409, 'table asked', { wait: Math.ceil((row.ts + VOUCH_MS - Date.now()) / 1000) })
  // the kitchen's timers start now, when it first sees the order
  const now = Date.now()
  await batch(env, [
    stmt(env, 'UPDATE orders SET held = 0, ts = ? WHERE id = ?', now, id),
    emit(env, branchId, 'order.released', { id, no: row.no, table: row.table_id }),
    bump(env, branchId)
  ])
  return toOrder((await orderRow(env, id))!)
}

/** Cancels an order: its stock goes back, its loyalty point and any reward are given back. */
export async function cancelOrder(env: Env, branchId: string, id: string, by: { actor: string; name: string | null; reason?: string } = { actor: 'system', name: null }): Promise<SystemOrder> {
  const row = await orderRow(env, id)
  if (!row || row.branch_id !== branchId) return fail(404, 'unknown order')
  const o = toOrder(row)
  if (o.cancelled) return o
  const now = Date.now()
  const next = withCancel(o, now)
  await batch(env, [
    stmt(env, 'UPDATE orders SET cancelled = 1, status = ?, done_ts = ?, pointed = 0, rewarded = 0, cancelled_by = ?, cancel_reason = ? WHERE id = ?', next.status, now, by.actor, by.reason || null, id),
    audit(env, branchId, by.actor, by.name, 'order.cancelled', { id, no: o.no, table: o.table, total: o.total, paid: !!o.paid, pay: o.pay ?? null, status: o.status, ...(by.reason ? { reason: by.reason } : {}) }),
    ...stockMoves(env, branchId, parse<Record<string, number>>(row.usage, {}), 1, 'cancel', id, now),
    // money already taken goes back to the guest, so the drawer expects that much less (a room charge was never money)
    ...(row.paid ? ledger(env, branchId, 'refund', id, row.pay === 'room' ? row.folio_pay : row.pay, -row.total) : []),
    ...(row.member_id && (row.pointed || row.rewarded) ? [stmt(env, 'UPDATE customers SET points = MAX(0, points - ?), rewards_used = MAX(0, rewards_used - ?) WHERE id = ?', row.pointed, row.rewarded, row.member_id)] : []),
    emit(env, branchId, 'order.cancelled', { id, no: o.no, table: o.table, by: by.name ?? by.actor, paid: !!o.paid }),
    bump(env, branchId)
  ])
  // the tax invoice of a paid order is given back with a return document
  if (row.paid) await creditOrder(env, id, by.reason ?? '')
  return next
}

/**
 * The cashier or the waiter takes the money for an order the guest placed from their table. That is also
 * when the guest's loyalty stamp is earned, so orders made and never paid for give nothing.
 */
export async function settleOrder(env: Env, branchId: string, id: string, pay: unknown, record = true): Promise<{ order: SystemOrder; member?: string }> {
  if (!(await payAllowed(env, pay))) return fail(400, 'bad pay')
  const row = await orderRow(env, id)
  if (!row || row.branch_id !== branchId) return fail(404, 'unknown order')
  if (row.cancelled) return fail(409, 'cancelled')
  if (row.paid) return { order: toOrder(row) }
  const now = Date.now()
  const stamp = !!row.member_id && !row.pointed
  await batch(env, [
    stmt(env, 'UPDATE orders SET pay = ?, paid = 1, pointed = ? WHERE id = ?', pay, stamp ? 1 : row.pointed, id),
    // a split bill writes each share it takes itself (store/bills.ts), so its orders are not counted twice
    ...(record ? ledger(env, branchId, 'order', id, pay, row.total) : []),
    ...(stamp ? [stmt(env, 'UPDATE customers SET points = points + 1, last_visit = ?, last_branch = ? WHERE id = ?', now, branchId, row.member_id)] : []),
    stmt(env, `DELETE FROM table_calls WHERE branch_id = ? AND table_id = ? AND kind = 'unpaid' AND NOT EXISTS (SELECT 1 FROM orders WHERE branch_id = ? AND table_id = ? AND cancelled = 0 AND paid = 0)`, branchId, row.table_id, branchId, row.table_id),
    emit(env, branchId, 'order.paid', { id, no: row.no, table: row.table_id, pay }),
    bump(env, branchId)
  ])
  // a charge to a room becomes an invoice when reception takes the money (closeFolio)
  if (pay !== 'room') await invoiceOrder(env, id)
  return { order: toOrder((await orderRow(env, id))!), ...(stamp ? { member: row.member_id! } : {}) }
}

/** A guest's orders, newest first. */
export async function memberOrders(env: Env, memberId: string, limit = 30): Promise<SystemOrder[]> {
  return (await all<OrderRow>(env, 'SELECT * FROM orders WHERE member_id = ? ORDER BY ts DESC LIMIT ?', memberId, limit)).map(toOrder)
}

/**
 * Minutes until an open order is likely ready: how long this branch's recent orders took from received
 * to ready, times the orders in front of it. Null when there is no history to go by.
 */
export async function etaMinutes(env: Env, o: SystemOrder): Promise<number | null> {
  if (!isOpen(o) || o.status === 'ready') return o.status === 'ready' ? 0 : null
  const recent = await all<{ ts: number; ready_ts: number }>(env,
    'SELECT ts, ready_ts FROM orders WHERE branch_id = ? AND ready_ts IS NOT NULL AND cancelled = 0 AND ts > ? ORDER BY ts DESC LIMIT 40', o.branchId, Date.now() - 14 * 86_400_000)
  if (recent.length < 3) return null
  const took = recent.map(r => (r.ready_ts - r.ts) / 60_000).sort((a, b) => a - b)
  const median = took[Math.floor(took.length / 2)]
  const ahead = (await first<{ n: number }>(env,
    `SELECT COUNT(*) AS n FROM orders WHERE branch_id = ? AND cancelled = 0 AND status IN ('received', 'preparing') AND ts < ?`, o.branchId, o.ts))?.n ?? 0
  const elapsed = (Date.now() - o.ts) / 60_000
  // orders in front share the kitchen; a third of a median each is what a busy bar shows
  return Math.max(1, Math.round(median + ahead * median / 3 - elapsed))
}

/*
  Hotel mode. An order charged to the room is "paid" as far as the restaurant goes (the kitchen and the
  waiter are done with it) but the money is still owed: it sits on the room's folio until reception
  takes it at checkout.
*/
export interface Folio { room: string; total: number; orders: { id: string; no: number; ts: number; total: number; lines: OrderLine[] }[] }

export async function openFolios(env: Env, branchId: string): Promise<Folio[]> {
  const rows = await all<OrderRow>(env, `SELECT * FROM orders WHERE branch_id = ? AND pay = 'room' AND paid = 1 AND cancelled = 0 AND folio_closed = 0 ORDER BY ts`, branchId)
  const by = new Map<string, Folio>()
  for (const r of rows) {
    const room = r.table_id ?? '-'
    const f = by.get(room) ?? { room, total: 0, orders: [] }
    f.orders.push({ id: r.id, no: r.no, ts: r.ts, total: r.total, lines: parse<OrderLine[]>(r.lines, []) })
    f.total = money(f.total + r.total)
    by.set(room, f)
  }
  return [...by.values()].sort((a, b) => a.room.localeCompare(b.room))
}

/** Reception takes the money for everything a room charged (at checkout). */
export async function closeFolio(env: Env, branchId: string, room: string, pay: unknown): Promise<{ closed: number; total: number }> {
  if (pay !== 'cash' && pay !== 'card') return fail(400, 'bad pay')
  const folio = (await openFolios(env, branchId)).find(f => f.room === room)
  if (!folio) return fail(409, 'nothing on this room')
  await batch(env, [
    ...ledger(env, branchId, 'folio', room, pay, folio.total),
    stmt(env, `UPDATE orders SET folio_closed = 1, folio_pay = ? WHERE branch_id = ? AND table_id = ? AND pay = 'room' AND paid = 1 AND folio_closed = 0`, pay, branchId, room),
    emit(env, branchId, 'folio.closed', { room, pay, total: folio.total, orders: folio.orders.length }),
    bump(env, branchId)
  ])
  for (const o of folio.orders) await invoiceOrder(env, o.id)
  return { closed: folio.orders.length, total: folio.total }
}
