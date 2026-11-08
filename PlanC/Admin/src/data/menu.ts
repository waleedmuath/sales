import { indexMenu, lineUsage, normalizeChoice } from '@shared/menu/logic.ts'
import type { MenuData, MenuItem } from '@shared/menu/types.ts'
import type { Ingredient } from '@shared/inventory/types.ts'

/*
  The chain's menu as the owner's pages read it: the Backend's, loaded with the history (store.tsx).
  The arrays and maps below are changed in place, so every page reads the same ones.
*/

export const COUNTER = 'counter'

export const MENU: MenuData['categories'] = []
export const MENU_MAP: Record<string, MenuItem> = {}
export const CAT_OF: Record<string, string> = {}

export function applyMenu(menu: MenuData, retired: MenuItem[]) {
  MENU.splice(0, MENU.length, ...menu.categories)
  for (const k of Object.keys(MENU_MAP)) delete MENU_MAP[k]
  for (const k of Object.keys(CAT_OF)) delete CAT_OF[k]
  const { items, categoryOf } = indexMenu(menu, retired)
  for (const [id, it] of items) MENU_MAP[id] = it
  for (const [id, c] of categoryOf) CAT_OF[id] = c.id
}

/** What one serving of a line cost in ingredients, by the recipe as it is now. 0 without a recipe. */
export function lineCost(line: { id: string; qty: number; size?: string; milk?: string; without?: string[]; extra?: string[] }, ing: Record<string, Ingredient>): number {
  const item = MENU_MAP[line.id]
  if (!item?.recipe?.length) return 0
  const usage = lineUsage(item, normalizeChoice(item, { ...line, qty: 1 }))
  return Object.entries(usage).reduce((s, [id, q]) => s + q * (ing[id]?.cost ?? 0), 0)
}
