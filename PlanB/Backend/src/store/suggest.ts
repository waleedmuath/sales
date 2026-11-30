import { COUNTER } from '../../../Shared/ids.ts'
import { buildPairModel, EMPTY_MODEL, topPairs, type PairModel } from '../../../Shared/menu/suggest.ts'
import type { OrderLine } from '../../../Shared/orders/types.ts'
import type { Env } from '../env.ts'
import { all, first, parse, run } from '../lib/db.ts'
import { clockOf } from '../lib/settings.ts'

/*
  The counts behind "goes well with your order" (Shared/menu/suggest.ts). A branch's orders of the last
  two months are grouped into visits (what one table, or one guest, ordered within three hours), and the
  items and pairs of items in them are counted. The result is small, has nothing personal in it, and is
  kept in pair_models; it is counted again when it is older than six hours and somebody asks for it.
*/

const DAY = 86_400_000
const WINDOW = 60 * DAY
const VISIT_GAP = 3 * 3_600_000
const FRESH = 6 * 3_600_000
/** the newest orders read for one count: enough for a busy branch, and a bound on what a count may cost */
const MAX_ORDERS = 6000

async function count(env: Env, branchId: string, now: number): Promise<PairModel> {
  const rows = await all<{ ts: number; table_id: string; member_id: string | null; lines: string }>(env,
    'SELECT ts, table_id, member_id, lines FROM orders WHERE branch_id = ? AND cancelled = 0 AND ts > ? ORDER BY ts DESC LIMIT ?', branchId, now - WINDOW, MAX_ORDERS)
  const clock = await clockOf(env)
  // oldest first; an order joins the open visit of its guest, else of its table, when that is recent
  const open = new Map<string, { last: number; hour: number; items: Set<string> }>()
  const visits: { hour: number; items: Set<string> }[] = []
  for (const r of rows.reverse()) {
    const key = r.member_id ? `m:${r.member_id}` : r.table_id && r.table_id !== COUNTER ? `t:${r.table_id}` : null
    const ids = parse<OrderLine[]>(r.lines, []).map(l => l.id)
    let v = key ? open.get(key) : undefined
    if (!v || r.ts - v.last > VISIT_GAP) {
      v = { last: r.ts, hour: clock.hour(r.ts), items: new Set() }
      visits.push(v)
      if (key) open.set(key, v)
    }
    v.last = r.ts
    for (const id of ids) v.items.add(id)
  }
  return buildPairModel(visits)
}

/** The branch's counts, with when they were made (the guests' phones cache on it). */
export async function pairModel(env: Env, branchId: string, now = Date.now()): Promise<{ ts: number; model: PairModel }> {
  const row = await first<{ ts: number; data: string }>(env, 'SELECT ts, data FROM pair_models WHERE branch_id = ?', branchId)
  if (row && now - row.ts < FRESH) return { ts: row.ts, model: parse<PairModel>(row.data, EMPTY_MODEL) }
  const model = await count(env, branchId, now)
  await run(env, 'INSERT INTO pair_models (branch_id, ts, data) VALUES (?, ?, ?) ON CONFLICT(branch_id) DO UPDATE SET ts = excluded.ts, data = excluded.data', branchId, now, JSON.stringify(model))
  return { ts: now, model }
}

/**
 * For the owner: what goes together at a branch, and what the offers brought in over the last 30 days
 * (lines the guest added from an offer carry `sug`; cancelled orders are left out).
 */
export async function suggestReport(env: Env, branchId: string, now = Date.now()) {
  const { ts, model } = await pairModel(env, branchId, now)
  const rows = await all<{ lines: string }>(env, `SELECT lines FROM orders WHERE branch_id = ? AND cancelled = 0 AND ts > ? AND lines LIKE '%"sug":true%'`, branchId, now - 30 * DAY)
  let lines = 0, revenue = 0
  for (const r of rows) for (const l of parse<OrderLine[]>(r.lines, [])) if (l.sug) { lines += l.qty; revenue += l.price * l.qty }
  return { counted: ts, visits: model.n, pairs: topPairs(model), taken: { orders: rows.length, items: lines, revenue: Math.round(revenue * 1000) / 1000 } }
}
