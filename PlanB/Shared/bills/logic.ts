import { money } from '../menu/logic.ts'
import type { OrderLine, PayMethod, SystemOrder } from '../orders/types.ts'

/*
  The shared table bill. Four friends scan the same table, each orders from their own phone, and at
  the end they pay one bill. It is made of the table's unpaid orders, and split one of three ways:

    own     each guest pays what they ordered (the default: nobody has to agree on anything)
    equal   the total is shared equally between N people
    items   starts as "each their own" (every item is on whoever ordered it); a guest taps to share
            an item or to take one over, and a dish two people share is halved between them

  Each way gives a list of SHARES (who owes what). The waiter or the cashier takes the money share by
  share; when everything is covered the orders are marked paid. Pure functions: the Backend, the
  guest's phone and the staff screens all compute the same numbers from the same data.
*/

export type SplitMode = 'own' | 'equal' | 'items'
export const SPLIT_MODES: readonly SplitMode[] = ['own', 'equal', 'items']
export const MAX_PEOPLE = 20

/** A guest asked for the bill, and how they want to pay. */
export interface BillRequest { member: string; name: string; method: PayMethod; ts: number }

/** Money already taken for a share. */
export interface BillPayment { id: string; share: string; amount: number; method: PayMethod; ts: number }

/** One serving on the bill, the unit guests claim in the 'items' split. */
export interface BillUnit {
  /** `<order id>:<line index>:<unit index>` */
  key: string
  orderId: string
  no: number
  line: Pick<OrderLine, 'id' | 'size' | 'milk' | 'without' | 'extra'>
  /** its part of the order's total, tax and discount included */
  amount: number
  /** who ordered it (member id, or '' for an order the staff rang up) */
  by: string
  /** who said they had it */
  claimedBy: string[]
}

export interface BillShare {
  key: string
  /** a guest's name, "Person 2", or "Not claimed yet" */
  label: string
  /** the member it belongs to, when it is a guest's share */
  member?: string
  due: number
  paid: number
  left: number
  /** how many items make this share (own: items they ordered; items: items they claimed) */
  count: number
}

export interface TableBill {
  table: string
  mode: SplitMode
  people: number
  total: number
  paid: number
  left: number
  shares: BillShare[]
  units: BillUnit[]
  requests: BillRequest[]
  payments: BillPayment[]
  /** the guests at the table (they scanned it or ordered), for names and the 'equal' default */
  guests: { member: string; name: string }[]
  orders: number
}

export interface BillState { mode: SplitMode; people: number; claims: Record<string, string[]>; requests: BillRequest[] }
/** `people` 0: as many as the guests at the table */
/**  0: as many as the guests at the table */
export const EMPTY_STATE: BillState = { mode: 'own', people: 0, claims: {}, requests: [] }

export const isSplitMode = (v: unknown): v is SplitMode => (SPLIT_MODES as readonly unknown[]).includes(v)

/** The orders that make a table's bill: not cancelled, not paid. */
export const billOrders = (orders: readonly SystemOrder[], table: string) =>
  orders.filter(o => o.table === table && !o.cancelled && !o.paid).sort((a, b) => a.ts - b.ts)

/** Every serving of the bill, each with its share of its order's total. */
export function billUnits(orders: readonly SystemOrder[], claims: Record<string, string[]>): BillUnit[] {
  const out: BillUnit[] = []
  for (const o of orders) {
    // tax and discounts are spread over the order's lines in proportion to their price
    const factor = o.subtotal > 0 ? o.total / o.subtotal : 1
    const units: BillUnit[] = []
    o.lines.forEach((l, i) => {
      for (let u = 0; u < l.qty; u++) {
        const key = `${o.id}:${i}:${u}`
        units.push({
          key, orderId: o.id, no: o.no, amount: money(l.price * factor), by: o.member ?? '',
          line: { id: l.id, ...(l.size ? { size: l.size } : {}), ...(l.milk ? { milk: l.milk } : {}), ...(l.without ? { without: l.without } : {}), ...(l.extra ? { extra: l.extra } : {}) },
          // nobody touched it yet: it belongs to whoever ordered it, so the split is right without a tap
          claimedBy: claims[key] ?? (o.member ? [o.member] : [])
        })
      }
    })
    // rounding: the last serving of the order takes what is left, so the units add up to the order exactly
    if (units.length) {
      const rest = money(o.total - units.slice(0, -1).reduce((s, x) => s + x.amount, 0))
      units[units.length - 1].amount = rest
    }
    out.push(...units)
  }
  return out
}

/** Splits `total` into `n` parts that add up exactly (to the fils). */
export function splitEvenly(total: number, n: number): number[] {
  const each = Math.floor((total * 1000) / n) / 1000
  const parts = Array.from({ length: n }, () => each)
  parts[n - 1] = money(total - each * (n - 1))
  return parts
}

/**
 * The bill of a table: its total, its shares and what is left on each. `names` gives the guests' names
 * by member id; `labels` the words for "Person {n}", "Not claimed yet" and "Ordered by the staff".
 */
export function computeBill(input: {
  table: string
  orders: readonly SystemOrder[]
  state: BillState
  payments: readonly BillPayment[]
  guests: readonly { member: string; name: string }[]
  labels?: { person: (n: number) => string; rest: string; staff: string }
}): TableBill {
  const { table, state, payments } = input
  const labels = input.labels ?? { person: (n: number) => `Person ${n}`, rest: 'Not claimed yet', staff: 'Table' }
  const orders = billOrders(input.orders, table)
  const total = money(orders.reduce((s, o) => s + o.total, 0))
  const units = billUnits(orders, state.claims)

  // everyone known at the table: those who scanned it, and anyone who ordered
  const guests = [...input.guests]
  for (const o of orders) if (o.member && !guests.some(g => g.member === o.member)) guests.push({ member: o.member, name: o.guest?.name ?? '' })
  const nameOf = (m: string) => guests.find(g => g.member === m)?.name || labels.staff

  const people = Math.min(MAX_PEOPLE, Math.max(1, Math.round(state.people) || guests.length || 2))
  const raw: Omit<BillShare, 'paid' | 'left'>[] = []

  if (state.mode === 'equal') {
    splitEvenly(total, people).forEach((due, i) => raw.push({ key: `p${i + 1}`, label: labels.person(i + 1), due, count: 0 }))
  } else if (state.mode === 'items') {
    const by = new Map<string, { due: number; count: number }>()
    let rest = 0
    let restCount = 0
    for (const u of units) {
      const who = u.claimedBy.filter(Boolean)
      if (!who.length) { rest += u.amount; restCount++; continue }
      const parts = splitEvenly(u.amount, who.length)
      who.forEach((m, i) => {
        const cur = by.get(m) ?? { due: 0, count: 0 }
        cur.due += parts[i]
        cur.count += 1 / who.length
        by.set(m, cur)
      })
    }
    for (const [m, v] of by) raw.push({ key: `m:${m}`, label: nameOf(m), member: m, due: money(v.due), count: Math.round(v.count * 10) / 10 })
    if (restCount) raw.push({ key: 'rest', label: labels.rest, due: money(rest), count: restCount })
  } else {
    const by = new Map<string, { due: number; count: number }>()
    for (const o of orders) {
      const k = o.member ?? ''
      const cur = by.get(k) ?? { due: 0, count: 0 }
      cur.due += o.total
      cur.count += o.lines.reduce((s, l) => s + l.qty, 0)
      by.set(k, cur)
    }
    for (const [m, v] of by) raw.push({ key: m ? `m:${m}` : 'staff', label: m ? nameOf(m) : labels.staff, ...(m ? { member: m } : {}), due: money(v.due), count: v.count })
  }

  // money taken for a share that no longer exists (the split changed) still counts: it goes to the rest of the bill
  let loose = 0
  const shares: BillShare[] = raw.map(s => {
    const paid = money(payments.filter(p => p.share === s.key).reduce((a, p) => a + p.amount, 0))
    return { ...s, paid, left: money(Math.max(0, s.due - paid)) }
  })
  for (const p of payments) if (!shares.some(s => s.key === p.share)) loose += p.amount
  for (const s of shares) {
    if (loose <= 0) break
    const take = Math.min(loose, s.left)
    s.paid = money(s.paid + take)
    s.left = money(s.left - take)
    loose = money(loose - take)
  }

  const paid = money(payments.reduce((a, p) => a + p.amount, 0))
  return {
    table, mode: state.mode, people, total, paid, left: money(Math.max(0, total - paid)), shares, units,
    requests: state.requests, payments: [...payments], guests, orders: orders.length
  }
}

/** The share a guest pays: their own in 'own' and 'items', and one person's part in 'equal'. */
export const shareOf = (bill: TableBill, member: string): BillShare | undefined =>
  bill.mode === 'equal' ? bill.shares.find(s => s.left > 0) ?? bill.shares[0] : bill.shares.find(s => s.member === member)
