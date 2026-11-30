import type { Brand } from '@shared/brand/types.ts'
import type { Ingredient } from '@shared/inventory/types.ts'
import type { OrderStatus } from '@shared/orders/types.ts'

export type { Ingredient }
export type PagerStatus = OrderStatus
export type Lang = 'ar' | 'en'
export type Theme = 'dark' | 'light'
export type Unit = Ingredient['unit']

export interface OrderLine { id: string; qty: number; price: number; cost: number; milk?: string; size?: string }

/** An order as the owner's analysis pages read it: from the Backend, with what its ingredients cost. */
export interface Order {
  id: string
  branchId: string
  /** ticket number, restarts every day */
  no: number
  ts: number
  /** table id or 'counter' */
  table: string
  takeaway: boolean
  status: PagerStatus
  cancelled?: boolean
  lines: OrderLine[]
  total: number
  cogs: number
  pay: 'cash' | 'card' | 'room'
  /** ingredient quantities consumed by this order, frozen when it was placed */
  usage: Record<string, number>
  readyTs?: number
  doneTs?: number
}

/** A delivery a branch received (Staff → Inventory → Receive). */
export interface Purchase {
  id: string
  branchId: string
  ts: number
  lines: { ing: string; qty: number; unitCost: number }[]
  total: number
}

export type AdjustKind = 'waste' | 'count' | 'adjust'
export interface Adjust { id: string; ts: number; ing: string; qty: number; kind: AdjustKind; note?: string }

/** A rating: of one order by its guest (review), or an anonymous note from a table (note). */
export interface Feedback { id: string; branchId: string; ts: number; table: string; rating: number; tags: string[]; text: string; kind: 'review' | 'note' }
export interface Scan { id: string; branchId: string; ts: number; table: string }

export interface DataState {
  ing: Record<string, Ingredient>
  orders: Order[]
  purchases: Purchase[]
  adjusts: Adjust[]
  feedback: Feedback[]
  scans: Scan[]
  /** everything thrown away, raw stock and made items, with what it cost */
  waste: { id: string; branchId: string; ts: number; kind: 'ingredient' | 'item'; ref: string; qty: number; reason: string; cost: number }[]
}

export interface Settings {
  currency: string
  taxRate: number
  tz: string
  openHour: number
  closeHour: number
  /** an hour with fewer orders than this counts as idle */
  idleOrders: number
  presenceRadius: number
  tableSessionMinutes: number
  /** a guest's table order waits for the cashier to send it to the kitchen */
  cashierFirst?: boolean
  cliqAlias?: string
  nearbyAr: string
  nearbyEn: string
  /** who the venue is: names, tagline, links, Wi-Fi default */
  brand: Brand
}

export type Period = 'day' | 'week' | 'month' | 'custom'
export interface Range { from: number; to: number }
