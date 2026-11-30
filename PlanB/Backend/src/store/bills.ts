import { computeBill, EMPTY_STATE, isSplitMode, MAX_PEOPLE, type BillPayment, type BillRequest, type BillState, type TableBill } from '../../../Shared/bills/logic.ts'
import { timeId } from '../../../Shared/ids.ts'
import type { PayMethod } from '../../../Shared/orders/types.ts'
import type { Env } from '../env.ts'
import { all, batch, first, parse, stmt } from '../lib/db.ts'
import { fail } from '../lib/http.ts'
import { bump, emit } from './branch.ts'
import { toOrder, settleOrder, type OrderRow } from './orders.ts'
import { payAllowed } from '../lib/settings.ts'
import { ledger } from './shifts.ts'

/*
  The shared table bill (see Shared/bills/logic.ts): its stored state per table (how it is split, who
  claimed what, who asked for it), the money taken against its shares, and settling it. The bill
  itself is always computed from the table's unpaid orders, so it can never disagree with them.
*/

const EPS = 0.0005

async function stateOf(env: Env, branchId: string, table: string): Promise<BillState> {
  const row = await first<{ mode: string; people: number; claims: string; requests: string }>(env, 'SELECT mode, people, claims, requests FROM table_bills WHERE branch_id = ? AND table_id = ?', branchId, table)
  if (!row) return { ...EMPTY_STATE, claims: {}, requests: [] }
  return {
    mode: isSplitMode(row.mode) ? row.mode : 'own', people: row.people,
    claims: parse<Record<string, string[]>>(row.claims, {}), requests: parse<BillRequest[]>(row.requests, [])
  }
}

function saveState(env: Env, branchId: string, table: string, s: BillState) {
  return stmt(env, `INSERT INTO table_bills (branch_id, table_id, mode, people, claims, requests, updated) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(branch_id, table_id) DO UPDATE SET mode = excluded.mode, people = excluded.people, claims = excluded.claims, requests = excluded.requests, updated = excluded.updated`,
    branchId, table, s.mode, s.people, JSON.stringify(s.claims), JSON.stringify(s.requests), Date.now())
}

/** The guests at a table now: those with a table session at its current epoch. */
async function guestsAt(env: Env, branchId: string, table: string) {
  return all<{ member: string; name: string }>(env,
    `SELECT s.member_id AS member, c.name AS name FROM table_sessions s JOIN customers c ON c.id = s.member_id
     JOIN branch_tables t ON t.branch_id = s.branch_id AND t.id = s.table_id
     WHERE s.branch_id = ? AND s.table_id = ? AND s.epoch = t.epoch AND s.expires > ? ORDER BY s.created`, branchId, table, Date.now())
}

export async function getBill(env: Env, branchId: string, table: string): Promise<TableBill> {
  const [rows, state, payments, guests] = await Promise.all([
    all<OrderRow>(env, 'SELECT * FROM orders WHERE branch_id = ? AND table_id = ? AND cancelled = 0 AND paid = 0 ORDER BY ts', branchId, table),
    stateOf(env, branchId, table),
    all<{ id: string; share: string; amount: number; method: string; ts: number }>(env, 'SELECT id, share, amount, method, ts FROM bill_payments WHERE branch_id = ? AND table_id = ? AND closed = 0 ORDER BY ts', branchId, table),
    guestsAt(env, branchId, table)
  ])
  return computeBill({
    table, orders: rows.map(toOrder), state, guests,
    payments: payments.map(p => ({ ...p, method: p.method === 'card' || p.method === 'room' ? p.method : 'cash' }) as BillPayment)
  })
}

/** A guest (or the waiter) changes how the table splits the bill. */
export async function setSplit(env: Env, branchId: string, table: string, mode: unknown, people: unknown): Promise<TableBill> {
  const s = await stateOf(env, branchId, table)
  if (mode !== undefined) {
    if (!isSplitMode(mode)) fail(400, 'bad split')
    s.mode = mode as BillState['mode']
  }
  if (people !== undefined) {
    const n = Math.round(Number(people))
    if (!Number.isFinite(n) || n < 1 || n > MAX_PEOPLE) fail(400, 'bad people')
    s.people = n
  }
  await batch(env, [saveState(env, branchId, table, s), emit(env, branchId, 'bill.split', { table, mode: s.mode, people: s.people }), bump(env, branchId)])
  return getBill(env, branchId, table)
}

/** A guest says "I had this one" (or "not mine"). Several guests may claim one item: it is shared between them. */
export async function claimUnit(env: Env, branchId: string, table: string, member: string, unit: string, on: boolean): Promise<TableBill> {
  const bill = await getBill(env, branchId, table)
  const u = bill.units.find(x => x.key === unit) ?? fail(404, 'unknown item')
  const s = await stateOf(env, branchId, table)
  // an item nobody touched is on whoever ordered it; the first tap starts from there
  const cur = new Set(s.claims[unit] ?? u.claimedBy)
  if (on) cur.add(member); else cur.delete(member)
  // an empty list is kept: "nobody has it yet" is not the same as "untouched"
  s.claims[unit] = [...cur]
  // claiming only makes sense in the items split: the first claim switches the table to it
  if (on) s.mode = 'items'
  await batch(env, [saveState(env, branchId, table, s), bump(env, branchId)])
  return getBill(env, branchId, table)
}

/** A guest asks for the bill and says how they will pay. The waiter's screen shows it as a table call. */
export async function requestBill(env: Env, branchId: string, table: string, member: string, name: string, method: PayMethod): Promise<TableBill> {
  const s = await stateOf(env, branchId, table)
  const now = Date.now()
  s.requests = [...s.requests.filter(r => r.member !== member), { member, name, method, ts: now }]
  await batch(env, [
    saveState(env, branchId, table, s),
    stmt(env, 'INSERT OR IGNORE INTO table_calls (branch_id, table_id, kind, ts, member_id) VALUES (?, ?, ?, ?, ?)', branchId, table, 'bill', now, member),
    emit(env, branchId, 'table.call', { table, kind: 'bill', method }),
    bump(env, branchId)
  ])
  return getBill(env, branchId, table)
}

/**
 * The waiter or the cashier takes the money for one share (`share: 'all'` takes everything that is
 * left). When a guest's own share is covered their orders are paid at once (and their loyalty stamp
 * given); when the whole bill is, every order is, and the table's bill starts fresh.
 */
export async function payShare(env: Env, branchId: string, table: string, share: string, method: unknown): Promise<{ bill: TableBill; stamped: string[] }> {
  if (!(await payAllowed(env, method))) fail(400, 'bad pay')
  const bill = await getBill(env, branchId, table)
  if (!bill.orders) fail(409, 'nothing to pay')
  const target = share === 'all' ? null : bill.shares.find(s => s.key === share) ?? fail(404, 'unknown share')
  const amount = target ? target.left : bill.left
  if (amount <= EPS) fail(409, 'already paid')
  const now = Date.now()
  await batch(env, [
    stmt(env, 'INSERT INTO bill_payments (id, branch_id, table_id, share, label, amount, method, ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      timeId('bp', now), branchId, table, share, target?.label ?? null, amount, method, now),
    ...ledger(env, branchId, 'share', table, method, amount)
  ])

  const after = await getBill(env, branchId, table)
  const stamped: string[] = []
  const settle = async (orderIds: string[]) => {
    for (const id of orderIds) {
      const r = await settleOrder(env, branchId, id, method, false)
      if (r.member) stamped.push(r.member)
    }
  }

  if (after.left <= EPS) {
    const ids = (await all<{ id: string }>(env, 'SELECT id FROM orders WHERE branch_id = ? AND table_id = ? AND cancelled = 0 AND paid = 0', branchId, table)).map(r => r.id)
    await settle(ids)
    await batch(env, [
      stmt(env, 'UPDATE bill_payments SET closed = 1 WHERE branch_id = ? AND table_id = ? AND closed = 0', branchId, table),
      stmt(env, 'DELETE FROM table_bills WHERE branch_id = ? AND table_id = ?', branchId, table),
      stmt(env, `DELETE FROM table_calls WHERE branch_id = ? AND table_id = ? AND kind = 'bill'`, branchId, table),
      emit(env, branchId, 'bill.settled', { table, total: bill.total }),
      bump(env, branchId)
    ])
  } else if (after.mode === 'own' && target?.member) {
    // a guest who paid what they ordered is done: their orders are paid, and leave the table's bill with their payment
    const mine = after.shares.find(s => s.key === target.key)
    if (mine && mine.left <= EPS) {
      const ids = (await all<{ id: string }>(env, 'SELECT id FROM orders WHERE branch_id = ? AND table_id = ? AND cancelled = 0 AND paid = 0 AND member_id = ?', branchId, table, target.member)).map(r => r.id)
      await settle(ids)
      await batch(env, [stmt(env, 'UPDATE bill_payments SET closed = 1 WHERE branch_id = ? AND table_id = ? AND share = ? AND closed = 0', branchId, table, target.key), bump(env, branchId)])
    }
  } else {
    await batch(env, [emit(env, branchId, 'bill.paid', { table, share, amount, method }), bump(env, branchId)])
  }
  return { bill: await getBill(env, branchId, table), stamped }
}

/** A table that is closed starts its next bill fresh; money taken but not settled stays on record. */
export const clearBillStmts = (env: Env, branchId: string, table: string) => [
  stmt(env, 'DELETE FROM table_bills WHERE branch_id = ? AND table_id = ?', branchId, table)
]
