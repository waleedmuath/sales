import { COUNTER } from '@shared/ids.ts'
import { tableStates as statesOf, type BranchTable, type Call } from '@shared/tables/types.ts'
import type { SystemOrder } from '@shared/orders/types.ts'

/*
  The branch this device is paired with: its name, its tables and the chain's currency. Loaded once by
  App (BranchGate) before any screen shows, and read by the screens as plain values.
*/

export interface BranchInfo { id: string; ar: string; en: string; deviceId: string; purpose: string; tables: BranchTable[]; currency: string; taxRate: number; tz: string }

export { COUNTER }
export type { Call, BranchTable }
export type { TableInfo, TableStatus, CallKind } from '@shared/tables/types.ts'

/** The branch's table ids, in order. Filled when the branch loads. */
export const TABLES: string[] = []
export const TABLE_SEATS: Record<string, number> = {}
export let BRANCH: BranchInfo | null = null

export function applyBranch(b: BranchInfo) {
  BRANCH = b
  TABLES.splice(0, TABLES.length, ...b.tables.map(t => t.id))
  for (const k of Object.keys(TABLE_SEATS)) delete TABLE_SEATS[k]
  for (const t of b.tables) TABLE_SEATS[t.id] = t.seats
}

export const tableStates = (orders: readonly SystemOrder[], calls: readonly Call[]) =>
  statesOf(TABLES.map(id => ({ id, seats: TABLE_SEATS[id] ?? 0 })), orders, calls)
