/** How the café is running right now. Every screen follows the one that is set. */
export type Mode = 'open' | 'rush' | 'closing' | 'closed'
export const MODE_IDS: readonly Mode[] = ['open', 'rush', 'closing', 'closed']

export interface ModeState { mode: Mode; ts: number; /** staff id of the manager who set it */ by?: string }

export const isMode = (v: unknown): v is Mode => (MODE_IDS as readonly unknown[]).includes(v)

export const MODE_NAMES: Record<Mode, readonly [ar: string, en: string]> = {
  open: ['مفتوح', 'Open'],
  rush: ['ازدحام', 'Rush'],
  closing: ['آخر طلبات', 'Last orders'],
  closed: ['مغلق', 'Closed']
}

/** Minutes a ticket may wait in a column before it turns amber (warn), then red (danger). */
export interface Late { warn: number; danger: number }
export type Column = 'received' | 'preparing' | 'ready'

export interface ModeRules {
  /** the cashier can create orders */
  acceptsOrders: boolean
  late: Record<Column, Late>
}

const NORMAL: Record<Column, Late> = {
  received: { warn: 2, danger: 4 },
  preparing: { warn: 6, danger: 10 },
  ready: { warn: 3, danger: 6 }
}

export const MODES: Record<Mode, ModeRules> = {
  open: { acceptsOrders: true, late: NORMAL },
  // a rush tightens every limit so a backlog shows up sooner
  rush: {
    acceptsOrders: true,
    late: { received: { warn: 1, danger: 2 }, preparing: { warn: 4, danger: 7 }, ready: { warn: 2, danger: 4 } }
  },
  closing: { acceptsOrders: true, late: NORMAL },
  closed: { acceptsOrders: false, late: NORMAL }
}
