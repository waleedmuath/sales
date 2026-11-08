import type { Env } from '../env.ts'
import { all } from '../lib/db.ts'
import { clockOf } from '../lib/settings.ts'
import { getIngredients, menuIndex, stockOf } from './menu.ts'

/*
  The waste-reduction advice of a branch, from what it really threw away, used and sold:

    worst      what cost the most in waste over the last 30 days, and its main reason
    overstock  ingredients held for longer than they keep (days of stock at the current pace > shelf days)
    reorder    ingredients at or below their minimum, with how much brings them back to par
    prep       food items: how many to prepare tomorrow, from the same weekday of the last four weeks,
               lowered when unsold ones keep being thrown away as expired
*/

export interface WasteAdvice {
  worst: { kind: 'ingredient' | 'item'; ref: string; qty: number; cost: number; reason: string; times: number }[]
  overstock: { id: string; qty: number; perDay: number; days: number; shelfDays: number }[]
  reorder: { id: string; qty: number; min: number; order: number }[]
  prep: { id: string; avg: number; suggest: number; expired: number }[]
}

const DAY = 86_400_000
const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d

export async function wasteAdvice(env: Env, branchId: string): Promise<WasteAdvice> {
  const now = Date.now()
  const [waste, used, ingredients, stock, menu, clock] = await Promise.all([
    all<{ kind: 'ingredient' | 'item'; ref: string; qty: number; cost: number; reason: string }>(env, 'SELECT kind, ref, qty, cost, reason FROM waste WHERE branch_id = ? AND ts > ?', branchId, now - 30 * DAY),
    all<{ ingredient_id: string; used: number }>(env, `SELECT ingredient_id, -SUM(qty) AS used FROM stock_moves WHERE branch_id = ? AND ts > ? AND kind IN ('order', 'cancel') GROUP BY ingredient_id`, branchId, now - 14 * DAY),
    getIngredients(env),
    stockOf(env, branchId),
    menuIndex(env),
    clockOf(env)
  ])

  const byRef = new Map<string, WasteAdvice['worst'][number] & { reasons: Map<string, number> }>()
  for (const w of waste) {
    const k = `${w.kind}:${w.ref}`
    const e = byRef.get(k) ?? { kind: w.kind, ref: w.ref, qty: 0, cost: 0, reason: '', times: 0, reasons: new Map() }
    e.qty += w.qty
    e.cost += w.cost
    e.times++
    e.reasons.set(w.reason, (e.reasons.get(w.reason) ?? 0) + w.cost)
    byRef.set(k, e)
  }
  const worst = [...byRef.values()].sort((a, b) => b.cost - a.cost).slice(0, 8).map(({ reasons, ...e }) => ({
    ...e, qty: round(e.qty, 3), cost: round(e.cost, 3), reason: [...reasons].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
  }))

  const perDay = new Map(used.map(u => [u.ingredient_id, Math.max(0, u.used) / 14]))
  const overstock: WasteAdvice['overstock'] = []
  const reorder: WasteAdvice['reorder'] = []
  for (const ing of ingredients) {
    const qty = stock[ing.id] ?? 0
    const pace = perDay.get(ing.id) ?? 0
    if (ing.shelfDays && pace > 0 && qty / pace > ing.shelfDays) overstock.push({ id: ing.id, qty: round(qty, 3), perDay: round(pace, 3), days: round(qty / pace), shelfDays: ing.shelfDays })
    if (qty <= ing.min && ing.par > qty) reorder.push({ id: ing.id, qty: round(qty, 3), min: ing.min, order: round(ing.par - qty, 3) })
  }

  // food sold on the same weekday as tomorrow, over the last four weeks
  const tomorrow = clock.addDays(clock.dayStart(now), 1)
  const weekday = clock.weekday(tomorrow + DAY / 2)
  const sold = await all<{ lines: string; ts: number }>(env, 'SELECT lines, ts FROM orders WHERE branch_id = ? AND cancelled = 0 AND ts > ?', branchId, now - 28 * DAY)
  const counts = new Map<string, number>()
  for (const o of sold) {
    if (clock.weekday(o.ts) !== weekday) continue
    for (const l of JSON.parse(o.lines) as { id: string; qty: number }[]) if (menu.categoryOf.get(l.id)?.kind === 'food') counts.set(l.id, (counts.get(l.id) ?? 0) + l.qty)
  }
  const expired = new Map<string, number>()
  for (const w of waste) if (w.kind === 'item' && w.reason === 'expired') expired.set(w.ref, (expired.get(w.ref) ?? 0) + w.qty)
  const prep = [...counts].map(([id, n]) => {
    const avg = n / 4
    // a quarter of what expired per week comes off the plan, never below what sells
    const cut = (expired.get(id) ?? 0) / 4 / 4
    return { id, avg: round(avg), suggest: Math.max(0, Math.ceil(avg - cut)), expired: round(expired.get(id) ?? 0) }
  }).sort((a, b) => b.avg - a.avg)

  return { worst, overstock: overstock.sort((a, b) => b.days - a.days), reorder, prep }
}
