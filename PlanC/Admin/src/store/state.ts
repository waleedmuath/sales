import type { MenuData, MenuItem } from '@shared/menu/types.ts'
import type { Ingredient } from '@shared/inventory/types.ts'
import type { SystemOrder } from '@shared/orders/types.ts'
import { applyMenu, lineCost } from '../data/menu'
import type { Adjust, DataState, Feedback, Order, Purchase, Scan } from '../types'

/** What GET /api/admin/history answers (Backend/src/routes/admin.ts). */
export interface History {
  from: number
  to: number
  orders: (SystemOrder & { usage: Record<string, number> })[]
  ingredients: Ingredient[]
  menu: MenuData
  retired: MenuItem[]
  moves: { id: string; branchId: string; ing: string; ts: number; qty: number; kind: 'receive' | 'count'; unitCost: number | null }[]
  waste: { id: string; branchId: string; ts: number; kind: 'ingredient' | 'item'; ref: string; qty: number; reason: string; note: string | null; cost: number }[]
  feedback: Feedback[]
  scans: Scan[]
}

export const EMPTY: DataState = { ing: {}, orders: [], purchases: [], adjusts: [], feedback: [], scans: [], waste: [] }

/** The Backend's history of a period, in the shape the analysis pages compute from. */
export function fromHistory(h: History): DataState {
  applyMenu(h.menu, h.retired)
  const ing = Object.fromEntries(h.ingredients.map(i => [i.id, i]))
  const orders: Order[] = h.orders.map(o => ({
    id: o.id, branchId: o.branchId, no: o.no, ts: o.ts, table: o.table, takeaway: o.takeaway, status: o.status,
    cancelled: o.cancelled, total: o.total - o.tax, cogs: o.cost, pay: o.pay ?? 'cash', usage: o.usage,
    lines: o.lines.map(l => ({ id: l.id, qty: l.qty, price: l.price, cost: lineCost(l, ing), ...(l.milk ? { milk: l.milk } : {}), ...(l.size ? { size: l.size } : {}) })),
    ...(o.readyTs ? { readyTs: o.readyTs } : {}), ...(o.doneTs ? { doneTs: o.doneTs } : {})
  }))
  const purchases: Purchase[] = h.moves.filter(m => m.kind === 'receive').map(m => ({
    id: m.id, branchId: m.branchId, ts: m.ts, lines: [{ ing: m.ing, qty: m.qty, unitCost: m.unitCost ?? ing[m.ing]?.cost ?? 0 }], total: m.qty * (m.unitCost ?? ing[m.ing]?.cost ?? 0)
  }))
  const adjusts: Adjust[] = [
    ...h.moves.filter(m => m.kind === 'count').map(m => ({ id: m.id, ts: m.ts, ing: m.ing, qty: m.qty, kind: 'count' as const })),
    // only waste of raw stock is an ingredient adjustment; a wasted drink took its recipe out with it
    ...h.waste.filter(w => w.kind === 'ingredient').map(w => ({ id: w.id, ts: w.ts, ing: w.ref, qty: -w.qty, kind: 'waste' as const, ...(w.note ? { note: w.note } : {}) }))
  ]
  return { ing, orders, purchases, adjusts, feedback: h.feedback, scans: h.scans, waste: h.waste }
}
