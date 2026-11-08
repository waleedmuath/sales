export type WasteReason = 'expired' | 'spilled' | 'remade' | 'staff' | 'other'
export const WASTE_REASONS: readonly WasteReason[] = ['expired', 'spilled', 'remade', 'staff', 'other']

/** Something thrown away: raw stock, or a made item that could not be served. */
export interface WasteEntry {
  id: string
  ts: number
  /** an ingredient (qty in its unit) or a menu item (qty in servings) */
  kind: 'ingredient' | 'item'
  ref: string
  qty: number
  reason: WasteReason
  note?: string
  /** what it cost, from the ingredients' prices at the time */
  cost: number
}
