import type { CameraInfo, DayVisits } from '../cameras/types.ts'
import { levelOf, type Ingredient } from '../inventory/types.ts'
import { isOpen, type SystemOrder } from '../orders/types.ts'
import { buildReport, type Report } from '../reports/logic.ts'
import type { AttendanceRecord } from '../staff/attendance.ts'
import type { Clock } from '../time.ts'
import type { WasteEntry } from '../waste/types.ts'
import type { BranchSummary, BranchTotals, StockAlert } from './types.ts'

const MIN = 60_000
const round = (n: number) => Math.round(n * 1000) / 1000

/** The headline numbers of a report, as the owner's console compares them between branches. */
export function totalsOf(r: Report): BranchTotals {
  return {
    revenue: r.revenue, orders: r.orders, cancelled: r.cancelled, avgTicket: r.avgTicket,
    cogs: r.cogs, profit: r.profit, costCoverage: r.orders ? round(r.costed / r.orders) : 1,
    cash: r.byPay.cash, card: r.byPay.card, wasteCost: r.wasteCost, wasteCount: r.wasteCount,
    laborMinutes: r.laborMinutes, members: r.members, entered: r.entered, conversion: r.conversion
  }
}

/** Ingredients that are out or running low, the worst first, and what the whole stock is worth. */
export function stockAlerts(ingredients: readonly Ingredient[], stock: Readonly<Record<string, number>>): { alerts: StockAlert[]; value: number } {
  const alerts: StockAlert[] = []
  let value = 0
  for (const ing of ingredients) {
    const qty = stock[ing.id] ?? 0
    value += Math.max(0, qty) * ing.cost
    const level = levelOf(ing, qty)
    if (level !== 'ok') alerts.push({ id: ing.id, ar: ing.ar, en: ing.en, unit: ing.unit, qty: round(qty), min: ing.min, level })
  }
  alerts.sort((a, b) => (a.level === b.level ? a.qty / (a.min || 1) - b.qty / (b.min || 1) : a.level === 'out' ? -1 : 1))
  return { alerts, value: round(value) }
}

export interface SummaryInput {
  branch: { id: string; name: string }
  /** orders of the period and the period compared with */
  orders: readonly SystemOrder[]
  /** the orders open now, whatever the period */
  open: readonly SystemOrder[]
  waste: readonly WasteEntry[]
  attendance: readonly AttendanceRecord[]
  onShift: number
  visits: readonly DayVisits[]
  ingredients: readonly Ingredient[]
  stock: Readonly<Record<string, number>>
  mode: string
  cameras: readonly CameraInfo[]
  cameraFreshMs: number
  soldOut: number
  nameOf: (id: string) => { ar: string; en: string }
  range: { from: number; to: number }
  prevRange: { from: number; to: number } | null
  now: number
  clock: Clock
}

export function buildSummary(i: SummaryInput): BranchSummary {
  const base = { orders: i.orders, waste: i.waste, attendance: i.attendance, visits: i.visits, now: i.now, clock: i.clock }
  const cur = buildReport({ ...base, range: i.range })
  const prev = i.prevRange ? buildReport({ ...base, range: i.prevRange }) : null
  const { alerts, value } = stockAlerts(i.ingredients, i.stock)
  const open = i.open.filter(isOpen)
  const oldest = open.length ? Math.min(...open.map(o => o.ts)) : null
  return {
    v: 1,
    branch: i.branch,
    now: i.now,
    historyFrom: 0,
    from: i.range.from,
    to: i.range.to,
    current: totalsOf(cur),
    previous: prev ? totalsOf(prev) : null,
    byDay: cur.byDay,
    byHour: cur.byHour,
    top: cur.top.map(t => ({ ...t, ...i.nameOf(t.id) })),
    live: {
      mode: i.mode,
      openOrders: open.length,
      oldestOpenMin: oldest === null ? null : Math.max(0, Math.round((i.now - oldest) / MIN)),
      onShift: i.onShift,
      outOfStock: alerts.filter(a => a.level === 'out').length,
      lowStock: alerts.filter(a => a.level === 'low').length,
      soldOut: i.soldOut,
      stockValue: value,
      camerasOnline: i.cameras.filter(c => i.now - c.lastSeen < i.cameraFreshMs).length
    },
    stockAlerts: alerts.slice(0, 12)
  }
}
