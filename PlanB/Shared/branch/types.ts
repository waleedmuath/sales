/*
  What a branch tells the owner's Admin. This file is the whole contract and imports nothing, so Admin
  can read it as types without pulling in any of the branch's code. Money is in the branch's currency;
  the chain is assumed to use one.
*/

/** One period of a branch in numbers. Everything except `previous` in the summary is computed by the branch itself. */
export interface BranchTotals {
  revenue: number
  orders: number
  cancelled: number
  avgTicket: number
  /** what the ingredients of the sold orders cost */
  cogs: number
  /** revenue minus `cogs`; only orders whose ingredients were tracked have a cost, see `costCoverage` */
  profit: number
  /** 0 to 1: the share of sold orders that carry an ingredient cost. Below 1 the profit is flattering. */
  costCoverage: number
  cash: number
  card: number
  wasteCost: number
  wasteCount: number
  laborMinutes: number
  /** loyalty members who ordered */
  members: number
  /** people a camera counted at the door; null when no camera counted any */
  entered: number | null
  /** orders to people who came in; null when nobody was counted */
  conversion: number | null
}

export interface BranchDay { orders: number; revenue: number; profit: number }

export interface StockAlert {
  id: string
  ar: string
  en: string
  unit: 'g' | 'ml' | 'pcs'
  qty: number
  min: number
  level: 'out' | 'low'
}

/** The branch right now, whatever period was asked for. */
export interface BranchLive {
  /** the café's mode: open, rush, closing or closed */
  mode: string
  openOrders: number
  /** minutes the oldest open order has waited, or null with none open */
  oldestOpenMin: number | null
  onShift: number
  outOfStock: number
  lowStock: number
  /** menu items the manager marked as ran out */
  soldOut: number
  /** what the stock in the store cost */
  stockValue: number
  camerasOnline: number
}

export interface BranchSummary {
  v: 1
  branch: { id: string; name: string }
  /** the branch's clock, to see how fresh it is */
  now: number
  /** orders before this moment may have been dropped to keep the branch light; 0 when none ever were. A period that starts earlier is short of orders. */
  historyFrom: number
  from: number
  to: number
  current: BranchTotals
  /** the same numbers for the period asked to compare with; null when none was asked for, or when the branch no longer holds all of that period's orders */
  previous: BranchTotals | null
  /** one entry per calendar day from `from` to `to`, in the branch's time zone */
  byDay: BranchDay[]
  /** orders and revenue for each hour of the day, summed over the period */
  byHour: { orders: number; revenue: number }[]
  top: { id: string; ar: string; en: string; qty: number; revenue: number }[]
  live: BranchLive
  /** items out or running low, the worst first */
  stockAlerts: StockAlert[]
}

/** The longest period a branch will summarise in one call. */
export const MAX_SUMMARY_DAYS = 93
