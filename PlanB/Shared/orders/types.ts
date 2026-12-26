import type { BasketGuest, Guest } from '../customers/types.ts'

/** The guest's pager, the kitchen board and the waiter show the same four states. */
export type OrderStatus = 'received' | 'preparing' | 'ready' | 'done'
export const ORDER_STATUSES: readonly OrderStatus[] = ['received', 'preparing', 'ready', 'done']

/** 'room': charged to the guest's hotel room, settled at reception on checkout (hotel venues only) */
export type PayMethod = 'cash' | 'card' | 'room'

/** Who made the order. */
export type OrderSource = 'cashier' | 'guest' | 'waiter'

export interface OrderLine {
  id: string
  qty: number
  /** price of one serving when it was sold (size and extras included), so a later menu change does not rewrite old orders */
  price: number
  size?: string
  milk?: string
  /** recipe ingredients left out, and doubled */
  without?: string[]
  extra?: string[]
  /** the station that prepares it, frozen with the order */
  station: string
  /** the guest added it from a "goes well with your order" offer (Shared/menu/suggest.ts), for the owner's count of what the offers bring */
  sug?: true
}

/** What the kitchen must know about a guest's allergies for this order. */
export interface AllergyAlert {
  /** the guest's allergens found in the order */
  allergens: string[]
  /** items that contain one of them */
  items: string[]
  /** items that may carry one of them from a shared surface or tool */
  cross: string[]
  /** of `allergens`, the ones the guest marked as dangerous */
  severe?: string[]
}

export interface SystemOrder {
  id: string
  branchId: string
  /** ticket number, restarts every day */
  no: number
  ts: number
  /** table id ('01'..) or 'counter' */
  table: string
  takeaway: boolean
  status: OrderStatus
  /** each station's progress; the order is ready when every station is */
  stations: Record<string, OrderStatus>
  cancelled?: boolean
  /** waiting for the cashier to send it to the kitchen (the owner's "cashier first" setting) */
  held?: boolean
  /** a phone that joined an open table ordered this: 'ask' waits for the phones already at the table, 'yes' they said it is theirs, 'no' they did not */
  vouch?: 'ask' | 'yes' | 'no'
  source: OrderSource
  lines: OrderLine[]
  pay?: PayMethod
  /** paid at the till (a guest's own order is paid when the cashier settles it) */
  paid?: boolean
  /** what the cashier or the guest wants the kitchen to know */
  note?: string
  /** the loyalty member this order belongs to, and what the kitchen must know about them */
  member?: string
  guest?: Guest
  allergy?: AllergyAlert
  subtotal: number
  /** tax included in `total`; the owner's revenue and profit leave it out, it is not the café's */
  tax: number
  discount?: number
  /** why the discount was given ("reward": a completed loyalty card) */
  discountReason?: string
  total: number
  /** what the ingredients cost, from the recipes when it was placed; 0 when nothing was tracked */
  cost: number
  costed: boolean
  readyTs?: number
  doneTs?: number
}

/** The order the cashier is ringing up right now, shown to the guest on the customer display. */
export interface Basket { lines: OrderLine[]; table: string; total?: number; ts: number; guest?: BasketGuest }

/** What a screen or the guest sends to create an order. The Backend prices it itself from the menu. */
export interface NewOrderInput {
  id: string
  table: string
  takeaway: boolean
  pay?: PayMethod
  lines: { id: string; qty: number; size?: string; milk?: string; without?: string[]; extra?: string[] }[]
  note?: string
  /** the code of a scanned loyalty card; the Backend looks the guest up itself */
  member?: string
  /** use the member's completed card: the cheapest drink is free */
  reward?: boolean
}

export const isOpen = (o: Pick<SystemOrder, 'cancelled' | 'status'>) => !o.cancelled && o.status !== 'done'
