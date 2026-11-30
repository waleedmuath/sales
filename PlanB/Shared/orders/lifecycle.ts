import { isOpen, ORDER_STATUSES, type OrderStatus, type SystemOrder } from './types.ts'

export const isStatus = (v: unknown): v is OrderStatus => (ORDER_STATUSES as readonly unknown[]).includes(v)

const rank = (s: OrderStatus) => ORDER_STATUSES.indexOf(s)

/** The order's status follows its stations: received until one starts, ready when all are. */
export function overallStatus(stations: Record<string, OrderStatus>): OrderStatus {
  const list = Object.values(stations)
  if (!list.length) return 'received'
  const min = Math.min(...list.map(rank))
  if (min >= rank('ready')) return ORDER_STATUSES[min]
  return list.some(s => s !== 'received') ? 'preparing' : 'received'
}

/**
 * Why an order may not move to `status`, or null when it may. The order of the day is fixed:
 *   new (held at the cashier) → the cashier accepts it → kitchen: received → preparing → ready → the waiter hands it over (done).
 * The kitchen moves it, and can step back, up to ready. Handing over is the waiter's alone, for the whole
 * order and only once it is ready; nothing moves a handed over order again. `byWaiter` says the Backend
 * checked a waiter's PIN for this move.
 */
export function moveRefusal(o: Pick<SystemOrder, 'cancelled' | 'held' | 'status'>, status: OrderStatus, station: string | undefined, byWaiter: boolean): string | null {
  if (o.cancelled) return 'cancelled'
  if (o.held) return 'cashier first'
  if (o.status === 'done') return 'already delivered'
  if (status === 'done') {
    if (!byWaiter) return 'waiter only'
    if (station) return 'whole order'
    if (o.status !== 'ready') return 'not ready'
  }
  return null
}

/**
 * Moves an order, or one of its stations, to a status. Any move is allowed so the kitchen can undo a
 * mistaken tap. A whole-order move (no station) sets every station.
 */
export function withStatus(o: SystemOrder, status: OrderStatus, ts: number, station?: string): SystemOrder {
  if (o.cancelled) return o
  const stations = station && station in o.stations
    ? { ...o.stations, [station]: status }
    : Object.fromEntries(Object.keys(o.stations).map(k => [k, status]))
  const next = overallStatus(stations)
  if (next === o.status && JSON.stringify(stations) === JSON.stringify(o.stations)) return o
  const r = rank(next)
  return {
    ...o,
    stations,
    status: next,
    readyTs: next === 'ready' ? (o.status === 'ready' ? o.readyTs : ts) : r < 2 ? undefined : o.readyTs,
    doneTs: next === 'done' ? ts : undefined
  }
}

export function withCancel(o: SystemOrder, ts: number): SystemOrder {
  return o.cancelled ? o : { ...o, cancelled: true, status: 'done', doneTs: ts }
}

/** The order a table's pager follows: its newest order that is still open. */
export function pagerOrder(orders: Iterable<SystemOrder>, table: string): SystemOrder | undefined {
  let latest: SystemOrder | undefined
  for (const o of orders) if (o.table === table && isOpen(o) && (!latest || o.ts > latest.ts)) latest = o
  return latest
}

/** Lines of an order that a station prepares. */
export const linesFor = (o: Pick<SystemOrder, 'lines'>, station?: string) => (station ? o.lines.filter(l => l.station === station) : o.lines)
