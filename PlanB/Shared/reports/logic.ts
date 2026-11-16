import type { DayVisits } from '../cameras/types.ts'
import type { SystemOrder } from '../orders/types.ts'
import type { AttendanceRecord } from '../staff/attendance.ts'
import type { Clock } from '../time.ts'
import type { WasteEntry } from '../waste/types.ts'

export type ReportPeriod = 'today' | 'week' | 'month'

export interface Report {
  from: number
  to: number
  orders: number
  cancelled: number
  /** sales without tax */
  revenue: number
  avgTicket: number
  /** what the ingredients of the sold orders cost; items without a recipe cost nothing here */
  cogs: number
  profit: number
  /** `room`: charged to hotel rooms (reception collects it at checkout) */
  byPay: { cash: number; card: number; room: number }
  byHour: { orders: number; revenue: number }[]
  /** one entry per calendar day of the period, in the branch's time zone */
  byDay: { orders: number; revenue: number; profit: number }[]
  /** sold orders that carry an ingredient cost, so the profit can say how much of it is real */
  costed: number
  top: { id: string; qty: number; revenue: number }[]
  members: number
  discounts: number
  wasteCost: number
  wasteCount: number
  laborMinutes: number
  /** people counted at the door in the period; null when no camera counted any */
  entered: number | null
  /** orders to people who came in, null when nobody was counted */
  conversion: number | null
}

const round = (n: number) => Math.round(n * 1000) / 1000

/** The calendar day, week (from Sunday) or month that contains `now`. */
export function periodRange(period: ReportPeriod, now: number, clock: Clock): { from: number; to: number } {
  const d0 = clock.dayStart(now)
  if (period === 'today') return { from: d0, to: clock.addDays(d0, 1) }
  if (period === 'week') {
    const from = clock.addDays(d0, -clock.weekday(now))
    return { from, to: clock.addDays(from, 7) }
  }
  const day = Number(clock.dayKey(now).slice(8, 10))
  const from = clock.addDays(d0, 1 - day)
  let to = from
  while (clock.dayKey(to).slice(0, 7) === clock.dayKey(from).slice(0, 7)) to = clock.addDays(to, 1)
  return { from, to }
}

/** Midnights from `from` up to `to`, one per calendar day. */
export function dayStarts(from: number, to: number, clock: Clock): number[] {
  const out: number[] = []
  for (let d = clock.dayStart(from); d < to && out.length < 400; d = clock.addDays(d, 1)) out.push(d)
  return out
}

export function buildReport(input: {
  orders: readonly SystemOrder[]
  waste: readonly WasteEntry[]
  attendance: readonly AttendanceRecord[]
  visits: readonly DayVisits[]
  range: { from: number; to: number }
  now: number
  clock: Clock
}): Report {
  const { from, to } = input.range
  const { clock } = input
  const inRange = input.orders.filter(o => o.ts >= from && o.ts < to)
  const sold = inRange.filter(o => !o.cancelled)

  const starts = dayStarts(from, to, clock)
  const dayIndex = new Map(starts.map((t, i) => [clock.dayKey(t), i]))
  const byDay = starts.map(() => ({ orders: 0, revenue: 0, profit: 0 }))
  let revenue = 0, cogs = 0, costed = 0, discounts = 0
  const byPay = { cash: 0, card: 0, room: 0 }
  const byHour = Array.from({ length: 24 }, () => ({ orders: 0, revenue: 0 }))
  const items = new Map<string, { qty: number; revenue: number }>()
  for (const o of sold) {
    // revenue is what the café keeps: the tax the guest paid goes to the state
    const net = o.total - o.tax
    revenue += net
    cogs += o.cost
    discounts += o.discount ?? 0
    if (o.costed) costed++
    const day = byDay[dayIndex.get(clock.dayKey(o.ts)) ?? -1]
    if (day) { day.orders++; day.revenue += net; day.profit += net - o.cost }
    if (o.pay) byPay[o.pay] += o.total
    const h = byHour[clock.hour(o.ts)]
    h.orders++
    h.revenue += net
    for (const l of o.lines) {
      const it = items.get(l.id) ?? { qty: 0, revenue: 0 }
      it.qty += l.qty
      it.revenue += l.price * l.qty
      items.set(l.id, it)
    }
  }

  const waste = input.waste.filter(w => w.ts >= from && w.ts < to)
  const labor = input.attendance.filter(r => r.inTs >= from && r.inTs < to).reduce((s, r) => s + Math.max(0, Math.round(((r.outTs ?? input.now) - r.inTs) / 60_000)), 0)

  const days = new Set(starts.filter(t => t <= input.now).map(t => clock.dayKey(t)))
  const counted = input.visits.filter(v => days.has(v.day))
  const entered = counted.length ? counted.reduce((s, v) => s + v.entered, 0) : null

  return {
    from, to, orders: sold.length, cancelled: inRange.length - sold.length, revenue: round(revenue),
    avgTicket: sold.length ? round(revenue / sold.length) : 0, cogs: round(cogs), profit: round(revenue - cogs),
    byPay: { cash: round(byPay.cash), card: round(byPay.card), room: round(byPay.room) },
    byHour: byHour.map(h => ({ orders: h.orders, revenue: round(h.revenue) })),
    byDay: byDay.map(d => ({ orders: d.orders, revenue: round(d.revenue), profit: round(d.profit) })), costed,
    top: [...items].map(([id, v]) => ({ id, qty: v.qty, revenue: round(v.revenue) })).sort((a, b) => b.qty - a.qty).slice(0, 8),
    members: new Set(sold.filter(o => o.member).map(o => o.member)).size, discounts: round(discounts),
    wasteCost: round(waste.reduce((s, w) => s + w.cost, 0)), wasteCount: waste.length, laborMinutes: labor,
    entered, conversion: entered ? Math.min(1, sold.length / entered) : null
  }
}
