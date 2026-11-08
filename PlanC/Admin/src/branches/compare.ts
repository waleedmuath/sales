import type { BranchTotals } from '@shared/branch/types.ts'

/*
  Putting branches side by side. Pure functions, so the page only draws what they return.
  Averages are never averaged: a chain's average ticket is its revenue over its orders.
*/

export type MetricId = 'revenue' | 'orders' | 'avgTicket' | 'profit' | 'margin' | 'wasteRate' | 'perLabor' | 'conversion'
export type MetricKind = 'money' | 'count' | 'pct'

export interface Metric {
  id: MetricId
  kind: MetricKind
  /** is more of it better? false for waste */
  goodUp: boolean
  /** null when the branch has nothing to say (no camera, no sales) */
  of: (t: BranchTotals) => number | null
}

const ratio = (a: number, b: number) => (b > 0 ? a / b : null)

/** Below this share of tracked orders a branch's ingredient cost says too little to put a profit on it. */
export const MIN_COVERAGE = 0.2

/**
 * Profit as if every order had its ingredient cost: the cost of the tracked orders is scaled up to all of them.
 * What a branch reports counts untracked orders as free, which flatters it. null when too few orders are tracked.
 */
export function estProfit(t: BranchTotals): number | null {
  if (t.orders === 0 || t.costCoverage >= 0.999) return t.profit
  if (t.costCoverage < MIN_COVERAGE) return null
  return round(t.revenue - t.cogs / t.costCoverage)
}

export const METRICS: readonly Metric[] = [
  { id: 'revenue', kind: 'money', goodUp: true, of: t => t.revenue },
  { id: 'orders', kind: 'count', goodUp: true, of: t => t.orders },
  { id: 'avgTicket', kind: 'money', goodUp: true, of: t => (t.orders ? t.avgTicket : null) },
  { id: 'profit', kind: 'money', goodUp: true, of: t => estProfit(t) },
  { id: 'margin', kind: 'pct', goodUp: true, of: t => { const p = estProfit(t); return p === null ? null : ratio(p, t.revenue) } },
  { id: 'wasteRate', kind: 'pct', goodUp: false, of: t => (t.revenue > 0 ? t.wasteCost / t.revenue : null) },
  { id: 'perLabor', kind: 'money', goodUp: true, of: t => ratio(t.revenue, t.laborMinutes / 60) },
  { id: 'conversion', kind: 'pct', goodUp: true, of: t => t.conversion }
]

export const metricOf = (id: MetricId): Metric => METRICS.find(m => m.id === id) ?? METRICS[0]

/** All branches as one: sums, with ratios worked out from the sums. Empty list gives zeros. */
export function sumTotals(list: readonly BranchTotals[]): BranchTotals {
  const sum = (f: (t: BranchTotals) => number) => list.reduce((s, t) => s + f(t), 0)
  const revenue = sum(t => t.revenue)
  const orders = sum(t => t.orders)
  // door counts only exist for branches with a camera, so the purchase rate uses only those branches' orders
  const counted = list.filter(t => t.entered !== null)
  const entered = counted.length ? counted.reduce((s, t) => s + (t.entered ?? 0), 0) : null
  const countedOrders = counted.reduce((s, t) => s + t.orders, 0)
  return {
    revenue: round(revenue), orders, cancelled: sum(t => t.cancelled), avgTicket: orders ? round(revenue / orders) : 0,
    cogs: round(sum(t => t.cogs)), profit: round(sum(t => t.profit)),
    costCoverage: orders ? round(sum(t => t.costCoverage * t.orders) / orders) : 1,
    cash: round(sum(t => t.cash)), card: round(sum(t => t.card)),
    wasteCost: round(sum(t => t.wasteCost)), wasteCount: sum(t => t.wasteCount), laborMinutes: sum(t => t.laborMinutes),
    members: sum(t => t.members), entered, conversion: entered ? Math.min(1, countedOrders / entered) : null
  }
}

const round = (n: number) => Math.round(n * 1000) / 1000

export interface Ranked<T> { item: T; value: number | null; rank: number | null }

/** The items ordered best first by a metric, those with no value last. Ties share a rank. */
export function rankBy<T>(items: readonly T[], metric: Metric, totals: (item: T) => BranchTotals | null): Ranked<T>[] {
  const rows = items.map(item => {
    const t = totals(item)
    return { item, value: t ? metric.of(t) : null }
  })
  const sign = metric.goodUp ? -1 : 1
  rows.sort((a, b) => (a.value === null ? 1 : b.value === null ? -1 : sign * (a.value - b.value)))
  let rank = 0
  let last: number | null = null
  return rows.map((r, i) => {
    if (r.value === null) return { ...r, rank: null }
    if (last === null || Math.abs(r.value - last) > 1e-9) rank = i + 1
    last = r.value
    return { ...r, rank }
  })
}

/** Change from the previous period as a fraction, or null when there is nothing to compare with. */
export function change(cur: number | null, prev: number | null): number | null {
  if (cur === null || prev === null || prev === 0) return null
  return (cur - prev) / Math.abs(prev)
}

/** Is the profit an estimate? True when ingredient costs are tracked for only some of the orders. */
export const lowCoverage = (t: BranchTotals) => t.orders > 0 && t.costCoverage < 0.95
