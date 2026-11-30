import type { Unit } from './types.ts'

/*
  Running low: what a branch must buy, and how much. For every ingredient the branch knows what is on
  the shelf, the owner's two marks (`min`: at or below this it is low; `par`: what a delivery should
  bring it back to) and how fast it really goes (the recipes of the orders of the last two weeks).

    out    nothing left
    low    at or below the owner's minimum
    soon   above the minimum, but at the pace of the last two weeks it runs out within a day and a half

  How much to order: enough to reach `par`, and at least a week of the real pace when that is more
  (a `par` set once and forgotten must not leave a busy branch short). Rounded up to a quantity a
  person would say on the phone.
*/

export type NeedLevel = 'out' | 'low' | 'soon'

export interface StockFact {
  id: string
  unit: Unit
  qty: number
  min: number
  par: number
  /** what the branch uses of it in a day, from its orders; 0 when unknown */
  daily: number
}

export interface Need {
  id: string
  level: NeedLevel
  qty: number
  /** days the stock lasts at the branch's pace; null when the pace is unknown */
  days: number | null
  /** how much to order */
  order: number
}

/** the stock should last this long after a delivery */
export const COVER_DAYS = 7
/** "runs out soon": less than this many days left */
export const SOON_DAYS = 1.5
/** the pace is read from this many days of orders */
export const PACE_DAYS = 14

const r3 = (v: number) => Math.round(v * 1000) / 1000

/** A quantity to order, rounded up to something sayable: whole pieces; 50 g/ml steps up to half a kilo or litre, 100 up to five, then 500. */
export function roundUp(qty: number, unit: Unit): number {
  if (qty <= 0) return 0
  const step = unit === 'pcs' ? 1 : qty <= 500 ? 50 : qty <= 5000 ? 100 : 500
  return Math.ceil(r3(qty) / step) * step
}

/** The pace of an ingredient: what left the shelf for orders over a span, per day. A branch a few days old is read over the days it has. */
export const dailyUse = (taken: number, spanMs: number) => (taken > 0 ? r3(taken / Math.min(PACE_DAYS, Math.max(1, spanMs / 86_400_000))) : 0)

/** Whether an ingredient needs buying, and how much. Null when it is fine. */
export function needOf(f: StockFact): Need | null {
  const qty = Math.max(0, f.qty)
  const days = f.daily > 0 ? r3(qty / f.daily) : null
  // an ingredient the owner gave no minimum and nobody uses is not tracked
  if (f.min <= 0 && f.daily <= 0) return null
  const level: NeedLevel | null = f.qty <= 0 ? 'out' : qty <= f.min ? 'low' : days !== null && days < SOON_DAYS ? 'soon' : null
  if (!level) return null
  const target = Math.max(f.par, f.daily * COVER_DAYS, f.min > 0 ? f.min * 2 : 0)
  return { id: f.id, level, qty: r3(qty), days, order: roundUp(target - qty, f.unit) }
}

/** The worse of two levels (a new warning goes out when an ingredient gets worse). */
export const LEVEL_RANK: Record<NeedLevel, number> = { soon: 1, low: 2, out: 3 }

/** A quantity in words: 1500 g is 1.5 kg, 12 pcs is 12 pieces. */
export function qtyWords(qty: number, unit: Unit, ar: boolean): string {
  const n = (v: number) => String(Math.round(v * 100) / 100)
  if (unit === 'pcs') return `${n(qty)} ${ar ? 'حبة' : 'pcs'}`
  if (qty >= 1000) return `${n(qty / 1000)} ${unit === 'g' ? (ar ? 'كغ' : 'kg') : ar ? 'لتر' : 'L'}`
  return `${n(qty)} ${unit === 'g' ? (ar ? 'غم' : 'g') : ar ? 'مل' : 'ml'}`
}

export interface OrderLineText { name: string; qty: number; unit: Unit }

/** The order as a message to the supplier (WhatsApp, SMS or read on the phone). */
export function orderMessage(venue: string, branch: string, lines: readonly OrderLineText[], ar: boolean, note = ''): string {
  const head = ar ? `طلبية من ${venue}${branch ? ` (${branch})` : ''}:` : `Order from ${venue}${branch ? ` (${branch})` : ''}:`
  const body = lines.map(l => `- ${l.name}: ${qtyWords(l.qty, l.unit, ar)}`)
  const tail = ar ? 'يعطيك العافية، بنستنى تأكيدك وموعد التوصيل.' : 'Thank you. Please confirm and tell us when it arrives.'
  return [head, ...body, ...(note.trim() ? [note.trim()] : []), tail].join('\n')
}

/** The warning to the owner, short enough for an SMS: what ran out, what is low, and where the order waits. */
export function alertMessage(venue: string, branch: string, needs: readonly (Need & { name: string; unit: Unit })[], link: string, ar: boolean): string {
  const SHOWN = 4
  const one = (n: Need & { name: string; unit: Unit }) =>
    n.level === 'out'
      ? (ar ? `${n.name} خلص (اطلب ${qtyWords(n.order, n.unit, true)})` : `${n.name} is out (order ${qtyWords(n.order, n.unit, false)})`)
      : (ar ? `${n.name} باقي ${qtyWords(n.qty, n.unit, true)} (اطلب ${qtyWords(n.order, n.unit, true)})` : `${n.name}: ${qtyWords(n.qty, n.unit, false)} left (order ${qtyWords(n.order, n.unit, false)})`)
  const sorted = [...needs].sort((a, b) => LEVEL_RANK[b.level] - LEVEL_RANK[a.level])
  const more = sorted.length - SHOWN
  const list = sorted.slice(0, SHOWN).map(one).join(ar ? '، ' : '; ')
  return ar
    ? `${venue}${branch ? ` - ${branch}` : ''}: نقص بالمخزون. ${list}${more > 0 ? ` و${more} غيرها` : ''}. الطلبية جاهزة: ${link}`
    : `${venue}${branch ? ` - ${branch}` : ''}: stock is low. ${list}${more > 0 ? ` and ${more} more` : ''}. The order is ready: ${link}`
}
