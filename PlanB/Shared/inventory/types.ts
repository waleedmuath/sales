import type { Named } from '../menu/types.ts'

export type Unit = 'g' | 'ml' | 'pcs'
export const UNITS: readonly Unit[] = ['g', 'ml', 'pcs']

/** An ingredient of the recipes. The owner keeps the list in Admin; every branch counts its own stock of it. */
export interface Ingredient extends Named {
  id: string
  unit: Unit
  /** cost of one unit (one gram, one ml, one piece) */
  cost: number
  /** at or below this the stock is low */
  min: number
  /** the level a delivery should bring it back to */
  par: number
  /** days it keeps once opened or delivered; waste advice uses it */
  shelfDays?: number
}

/** What a stock level means for the person counting it. */
export type StockLevel = 'out' | 'low' | 'ok'
export const levelOf = (ing: Pick<Ingredient, 'min'>, qty: number): StockLevel => (qty <= 0 ? 'out' : qty <= ing.min ? 'low' : 'ok')

/** A change to a branch's stock. Orders and waste take out; deliveries put in; a count sets it. */
export type StockMoveKind = 'receive' | 'count' | 'order' | 'cancel' | 'waste'
export interface StockMove { id: string; ts: number; ingredient: string; qty: number; kind: StockMoveKind; ref?: string; unitCost?: number }

export const costOf = (usage: Record<string, number>, ingredients: ReadonlyMap<string, Pick<Ingredient, 'cost'>>): number =>
  Math.round(Object.entries(usage).reduce((s, [id, q]) => s + q * (ingredients.get(id)?.cost ?? 0), 0) * 1000) / 1000
