import { CAT_OF } from '../data/menu'
import { DAY, HOUR, addDays, daysIn, inRange, startOfDay } from '../lib/time'
import type { DataState, Order, Range } from '../types'

export const live = (orders: Order[]) => orders.filter(o => !o.cancelled)
export const ordersIn = (orders: Order[], r: Range) => orders.filter(o => !o.cancelled && inRange(o.ts, r))

export interface Totals {
  revenue: number
  orders: number
  items: number
  cogs: number
  profit: number
  margin: number
  avgTicket: number
}

export function totals(orders: Order[]): Totals {
  let revenue = 0, cogs = 0, items = 0
  for (const o of orders) {
    revenue += o.total
    cogs += o.cogs
    for (const l of o.lines) items += l.qty
  }
  const n = orders.length
  return { revenue, orders: n, items, cogs, profit: revenue - cogs, margin: revenue ? (revenue - cogs) / revenue : 0, avgTicket: n ? revenue / n : 0 }
}

/** Sales per bucket: 24 hours for a single day, otherwise one bucket per day. */
export function series(orders: Order[], r: Range, by: 'hour' | 'day', value: (o: Order) => number = o => o.total): number[] {
  const n = by === 'hour' ? 24 : daysIn(r)
  const out = new Array<number>(n).fill(0)
  for (const o of orders) {
    const i = by === 'hour' ? new Date(o.ts).getHours() : Math.floor((startOfDay(o.ts) - startOfDay(r.from)) / DAY + 0.5)
    if (i >= 0 && i < n) out[i] += value(o)
  }
  return out
}

export interface ItemRow { id: string; qty: number; revenue: number; cost: number }

export function itemRows(orders: Order[]): ItemRow[] {
  const map = new Map<string, ItemRow>()
  for (const o of orders) {
    for (const l of o.lines) {
      const row = map.get(l.id) ?? { id: l.id, qty: 0, revenue: 0, cost: 0 }
      row.qty += l.qty
      row.revenue += l.qty * l.price
      row.cost += l.qty * l.cost
      map.set(l.id, row)
    }
  }
  return [...map.values()].sort((a, b) => b.revenue - a.revenue)
}

export function categoryRevenue(rows: ItemRow[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const r of rows) out[CAT_OF[r.id]] = (out[CAT_OF[r.id]] || 0) + r.revenue
  return out
}

export interface IngRow { id: string; used: number; waste: number; purchased: number; counted: number; useCost: number; buyCost: number }

/** What happened to each ingredient inside the range: used by orders, wasted, bought, counted. */
export function consumption(data: DataState, r: Range): IngRow[] {
  const map = new Map<string, IngRow>()
  const row = (id: string) => {
    let x = map.get(id)
    if (!x) { x = { id, used: 0, waste: 0, purchased: 0, counted: 0, useCost: 0, buyCost: 0 }; map.set(id, x) }
    return x
  }
  for (const o of data.orders) {
    if (o.cancelled || !inRange(o.ts, r)) continue
    for (const id in o.usage) {
      const x = row(id)
      x.used += o.usage[id]
      x.useCost += o.usage[id] * (data.ing[id]?.cost || 0)
    }
  }
  for (const p of data.purchases) {
    if (!inRange(p.ts, r)) continue
    for (const l of p.lines) { const x = row(l.ing); x.purchased += l.qty; x.buyCost += l.qty * l.unitCost }
  }
  for (const a of data.adjusts) {
    if (!inRange(a.ts, r)) continue
    const x = row(a.ing)
    if (a.kind === 'waste') x.waste += -a.qty
    else x.counted += a.qty
  }
  return [...map.values()]
}

export function wasteCost(data: DataState, r: Range): number {
  let c = 0
  for (const w of data.waste) if (inRange(w.ts, r)) c += w.cost
  return c
}

export function purchaseSpend(data: DataState, r: Range): number {
  let c = 0
  for (const p of data.purchases) if (inRange(p.ts, r)) c += p.total
  return c
}

/** Orders per hour of day and weekday, averaged over the weeks inside the range. */
export function heatmap(orders: Order[], r: Range): { grid: number[][]; weeks: number[] } {
  const grid = Array.from({ length: 7 }, () => new Array<number>(24).fill(0))
  const dayCount = new Array<number>(7).fill(0)
  for (let t = startOfDay(r.from); t < r.to; t = addDays(t, 1)) dayCount[new Date(t).getDay()]++
  for (const o of orders) {
    const d = new Date(o.ts)
    grid[d.getDay()][d.getHours()]++
  }
  for (let d = 0; d < 7; d++) for (let h = 0; h < 24; h++) grid[d][h] = dayCount[d] ? grid[d][h] / dayCount[d] : 0
  return { grid, weeks: dayCount }
}

/** The business day that `now` belongs to: before opening it is still yesterday's. */
export function businessDay(now: number, openHour: number): number {
  return startOfDay(now - openHour * HOUR)
}
