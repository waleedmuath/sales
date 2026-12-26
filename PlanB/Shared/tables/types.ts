import { isOpen, type SystemOrder } from '../orders/types.ts'

/** A table of a branch. Its id is printed on its NFC sticker and QR code (?t=05). */
export interface BranchTable { id: string; seats: number }

/** The tables a new branch starts with: the ten stickers 01 to 10. The owner sets the real seats in Admin. */
export const STARTING_TABLES: readonly BranchTable[] = Array.from({ length: 10 }, (_, i) => ({ id: String(i + 1).padStart(2, '0'), seats: 4 }))

/** What a guest asked for from the table: the waiter, the bill, water or cutlery; `button` is the physical call button. */
export type CallKind = 'waiter' | 'bill' | 'water' | 'cutlery' | 'button' | 'unpaid' | 'seat'
export const CALL_KINDS: readonly CallKind[] = ['waiter', 'bill', 'water', 'cutlery', 'button', 'unpaid', 'seat']

/** What a guest may ask for from their phone. `button` is the physical button; `unpaid` is raised by the system when a table empties with an order not paid; `seat` is the first phone at a table, waiting for the waiter to let it in. */
export const GUEST_CALL_KINDS: readonly CallKind[] = ['waiter', 'bill', 'water', 'cutlery']

export interface Call { table: string; kind: CallKind; ts: number }

/** What a table needs from the floor, most urgent first: a call, then money to collect, then a ready order, then just being busy. */
export type TableStatus = 'call' | 'pay' | 'ready' | 'busy' | 'free'

export interface TableInfo {
  table: string
  seats: number
  status: TableStatus
  /** open orders for the table, oldest first */
  orders: SystemOrder[]
  /** orders of this table that are not paid yet */
  unpaid: SystemOrder[]
  calls: Call[]
}

export function tableStates(tables: readonly BranchTable[], orders: readonly SystemOrder[], calls: readonly Call[]): TableInfo[] {
  return tables.map(t => {
    const mine = orders.filter(o => o.table === t.id && isOpen(o)).sort((a, b) => a.ts - b.ts)
    const own = calls.filter(c => c.table === t.id).sort((a, b) => a.ts - b.ts)
    const unpaid = orders.filter(o => o.table === t.id && !o.cancelled && !o.paid).sort((a, b) => a.ts - b.ts)
    const status: TableStatus = own.length ? 'call' : unpaid.length ? 'pay' : mine.some(o => o.status === 'ready') ? 'ready' : mine.length ? 'busy' : 'free'
    return { table: t.id, seats: t.seats, status, orders: mine, unpaid, calls: own }
  })
}
