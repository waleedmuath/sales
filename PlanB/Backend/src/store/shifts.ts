import type { Env } from '../env.ts'
import { all, batch, first, stmt } from '../lib/db.ts'
import { fail } from '../lib/http.ts'
import { money } from '../../../Shared/menu/logic.ts'
import { timeId } from '../../../Shared/ids.ts'
import { audit } from './audit.ts'
import { bump, emit } from './branch.ts'

/*
  The drawer (migrations/0006_shifts.sql). Every payment that is real money writes one line to
  `payments`; a shift adds up the lines between its opening and its close, so the manager counting the
  drawer sees what should be in it.
*/

export type LedgerKind = 'order' | 'share' | 'folio' | 'refund'

/** One line of real money; room charges are left out (they become money at checkout). */
export const ledger = (env: Env, branchId: string, kind: LedgerKind, ref: string | null, method: unknown, amount: number) =>
  method === 'cash' || method === 'card'
    ? [stmt(env, 'INSERT INTO payments (ts, branch_id, kind, ref, method, amount) VALUES (?, ?, ?, ?, ?, ?)', Date.now(), branchId, kind, ref, method, money(amount))]
    : []

interface ShiftRow {
  id: string; branch_id: string; opened_ts: number; opened_by: string; opened_name: string | null; float: number
  closed_ts: number | null; closed_by: string | null; closed_name: string | null
  cash: number | null; card: number | null; refunds: number | null; expected: number | null; counted: number | null; note: string | null
}

export interface Shift {
  id: string; openedTs: number; openedBy: string; float: number
  cash: number; card: number; refunds: number; expected: number; payments: number
  closedTs?: number; closedBy?: string; counted?: number; difference?: number; note?: string
}

async function totals(env: Env, branchId: string, from: number, to: number) {
  const rows = await all<{ method: string; refund: number; amount: number; n: number }>(env,
    `SELECT method, kind = 'refund' AS refund, SUM(amount) AS amount, COUNT(*) AS n FROM payments WHERE branch_id = ? AND ts >= ? AND ts <= ? GROUP BY method, kind = 'refund'`, branchId, from, to)
  let cash = 0, card = 0, refunds = 0, n = 0
  for (const r of rows) {
    if (r.method === 'cash') cash += r.amount; else card += r.amount
    if (r.refund) refunds += r.amount
    n += r.n
  }
  return { cash: money(cash), card: money(card), refunds: money(refunds), payments: n }
}

async function toShift(env: Env, r: ShiftRow): Promise<Shift> {
  if (r.closed_ts) {
    return {
      id: r.id, openedTs: r.opened_ts, openedBy: r.opened_name ?? r.opened_by, float: r.float,
      cash: r.cash ?? 0, card: r.card ?? 0, refunds: r.refunds ?? 0, expected: r.expected ?? 0, payments: 0,
      closedTs: r.closed_ts, closedBy: r.closed_name ?? r.closed_by ?? '', counted: r.counted ?? 0,
      difference: money((r.counted ?? 0) - (r.expected ?? 0)), ...(r.note ? { note: r.note } : {})
    }
  }
  const t = await totals(env, r.branch_id, r.opened_ts, Date.now())
  return { id: r.id, openedTs: r.opened_ts, openedBy: r.opened_name ?? r.opened_by, float: r.float, ...t, expected: money(r.float + t.cash) }
}

const openRow = (env: Env, branchId: string) => first<ShiftRow>(env, 'SELECT * FROM shifts WHERE branch_id = ? AND closed_ts IS NULL ORDER BY opened_ts DESC LIMIT 1', branchId)

/** The shift that is open now (with its running totals), and the last few closed ones. */
export async function shiftState(env: Env, branchId: string): Promise<{ open: Shift | null; recent: Shift[] }> {
  const [open, recent] = await Promise.all([
    openRow(env, branchId),
    all<ShiftRow>(env, 'SELECT * FROM shifts WHERE branch_id = ? AND closed_ts IS NOT NULL ORDER BY closed_ts DESC LIMIT 10', branchId)
  ])
  return { open: open ? await toShift(env, open) : null, recent: await Promise.all(recent.map(r => toShift(env, r))) }
}

export async function openShift(env: Env, branchId: string, by: { id: string; name: string }, float: number): Promise<Shift> {
  if (!Number.isFinite(float) || float < 0 || float > 100_000) fail(400, 'bad float')
  if (await openRow(env, branchId)) fail(409, 'shift open')
  const now = Date.now()
  const id = timeId('sh', now)
  await batch(env, [
    stmt(env, 'INSERT INTO shifts (id, branch_id, opened_ts, opened_by, opened_name, float) VALUES (?, ?, ?, ?, ?, ?)', id, branchId, now, by.id, by.name, money(float)),
    audit(env, branchId, by.id, by.name, 'shift.opened', { id, float: money(float) }),
    emit(env, branchId, 'shift.opened', { id, by: by.name }),
    bump(env, branchId)
  ])
  return toShift(env, (await first<ShiftRow>(env, 'SELECT * FROM shifts WHERE id = ?', id))!)
}

/** A manager counts the drawer. What was expected, what was counted and the difference are kept for good. */
export async function closeShift(env: Env, branchId: string, by: { id: string; name: string }, counted: number, note: string): Promise<Shift> {
  if (!Number.isFinite(counted) || counted < 0 || counted > 1_000_000) fail(400, 'bad count')
  const row = await openRow(env, branchId) ?? fail(409, 'no shift')
  const now = Date.now()
  const t = await totals(env, branchId, row.opened_ts, now)
  const expected = money(row.float + t.cash)
  const difference = money(counted - expected)
  await batch(env, [
    stmt(env, 'UPDATE shifts SET closed_ts = ?, closed_by = ?, closed_name = ?, cash = ?, card = ?, refunds = ?, expected = ?, counted = ?, note = ? WHERE id = ?',
      now, by.id, by.name, t.cash, t.card, t.refunds, expected, money(counted), note || null, row.id),
    audit(env, branchId, by.id, by.name, 'shift.closed', { id: row.id, float: row.float, cash: t.cash, card: t.card, refunds: t.refunds, expected, counted: money(counted), difference, ...(note ? { note } : {}) }),
    emit(env, branchId, 'shift.closed', { id: row.id, by: by.name, difference }),
    bump(env, branchId)
  ])
  return toShift(env, (await first<ShiftRow>(env, 'SELECT * FROM shifts WHERE id = ?', row.id))!)
}
