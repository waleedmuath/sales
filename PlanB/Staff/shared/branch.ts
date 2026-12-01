import { applyTheme } from '@shared/brand/theme.ts'
import { DEFAULT_BRAND, type Brand } from '@shared/brand/types.ts'
import { bootBrand } from '@shared/brand/boot.ts'

// the venue's own look from the first frame when its build carries it
if (typeof document !== 'undefined' && bootBrand() !== DEFAULT_BRAND) applyTheme(bootBrand(), document, false)
import { COUNTER } from '@shared/ids.ts'
import { tableStates as statesOf, type BranchTable, type Call } from '@shared/tables/types.ts'
import type { SystemOrder } from '@shared/orders/types.ts'

/*
  The branch this device is paired with: its name, its tables and the chain's currency. Loaded once by
  App (BranchGate) before any screen shows, and read by the screens as plain values.
*/

export interface BranchInfo { id: string; ar: string; en: string; deviceId: string; purpose: string; tables: BranchTable[]; currency: string; taxRate: number; tz: string; brand?: Brand
  /** set when the restaurant is linked to the national e-invoicing system: receipts are tax invoices */
  fotara?: { taxNumber: string; name: string }
}

/** Who the venue is, as the owner set it in Admin (the demo brand until the branch loads). */
export const brandOf = (): Brand => BRANCH?.brand ?? DEFAULT_BRAND

export { COUNTER }
export type { Call, BranchTable }
export type { TableInfo, TableStatus, CallKind } from '@shared/tables/types.ts'

/** The branch's table ids, in order. Filled when the branch loads. */
export const TABLES: string[] = []
export const TABLE_SEATS: Record<string, number> = {}
export let BRANCH: BranchInfo | null = null

export function applyBranch(b: BranchInfo) {
  BRANCH = b
  if (b.brand) applyTheme({ ...DEFAULT_BRAND, ...b.brand }, document, false)
  TABLES.splice(0, TABLES.length, ...b.tables.map(t => t.id))
  for (const k of Object.keys(TABLE_SEATS)) delete TABLE_SEATS[k]
  for (const t of b.tables) TABLE_SEATS[t.id] = t.seats
}

export const tableStates = (orders: readonly SystemOrder[], calls: readonly Call[]) =>
  statesOf(TABLES.map(id => ({ id, seats: TABLE_SEATS[id] ?? 0 })), orders, calls)
