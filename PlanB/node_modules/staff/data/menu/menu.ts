import { ALLERGENS, MILKS, SWEETS } from '@shared/menu/catalog.ts'
import { allergyConflicts, lineAllergens } from '@shared/menu/logic.ts'
import type { MenuCategory, MenuItem, MenuResponse, Station } from '@shared/menu/types.ts'
import type { OrderLine } from '@shared/orders/types.ts'
import type { Lang } from '../../shared/strings'

/*
  The menu as the screens read it: the chain's one menu from the Backend (edited by the owner in
  Admin), with what ran out at this branch. useMenuSync keeps it current; the arrays below are changed
  in place, so every screen reads the same ones and sees a change on its next render.
*/

export const MENU: MenuCategory[] = []
export const STATIONS: Station[] = []
const ITEMS = new Map<string, MenuItem>()
const INGREDIENTS = new Map<string, { ar: string; en: string }>()
const CATEGORY_OF = new Map<string, MenuCategory>()
export const soldOut = new Set<string>()

export function applyMenu(m: MenuResponse) {
  MENU.splice(0, MENU.length, ...m.categories)
  STATIONS.splice(0, STATIONS.length, ...m.stations)
  ITEMS.clear()
  CATEGORY_OF.clear()
  // removed items stay readable for orders and reports made while they were on the menu
  for (const it of m.retired ?? []) ITEMS.set(it.id, it)
  for (const c of m.categories) for (const it of c.items) { ITEMS.set(it.id, it); CATEGORY_OF.set(it.id, c) }
  soldOut.clear()
  for (const id of m.soldOut) soldOut.add(id)
  INGREDIENTS.clear()
  for (const i of m.ingredients ?? []) INGREDIENTS.set(i.id, i)
}

/** Every ingredient the recipes can use, by id and name. */
export const ingredientList = () => [...INGREDIENTS].map(([id, n]) => ({ id, ...n }))

export function ingName(id: string, lang: Lang): string {
  const i = INGREDIENTS.get(id)
  return i ? (lang === 'ar' ? i.ar : i.en) : id === 'milk' ? (lang === 'ar' ? 'الحليب' : 'milk') : id
}

export const menuItem = (id: string): MenuItem | undefined => ITEMS.get(id)
export const categoryOf = (id: string): MenuCategory | undefined => CATEGORY_OF.get(id)
export const priceOf = (id: string): number => ITEMS.get(id)?.price ?? 0
export const isSoldOut = (id: string) => soldOut.has(id)

export function itemName(id: string, lang: Lang): string {
  const it = ITEMS.get(id)
  return it ? (lang === 'ar' ? it.ar : it.en) : id
}

export const categoryName = (c: MenuCategory, lang: Lang) => (lang === 'ar' ? c.ar : c.en)

export function stationName(id: string, lang: Lang): string {
  const s = STATIONS.find(x => x.id === id)
  return s ? (lang === 'ar' ? s.ar : s.en) : id
}

export const MILK_IDS: string[] = MILKS.map(m => m.id)

export function milkLabel(id: string, lang: Lang): string {
  const m = MILKS.find(x => x.id === id)
  return m ? (lang === 'ar' ? m.ar : m.en) : id
}

/** Milk label for a ticket, or null for whole milk, which needs no note. */
export function milkName(id: string | undefined, lang: Lang): string | null {
  return !id || id === 'whole' ? null : milkLabel(id, lang)
}

/** The item lets the guest choose the milk. */
export const takesMilk = (id: string): boolean => !!ITEMS.get(id)?.milk

export function sweetLabel(id: string, lang: Lang): string {
  const s = SWEETS.find(x => x.id === id)
  return s ? (lang === 'ar' ? s.ar : s.en) : id
}

export function allergenLabel(id: string, lang: Lang): string {
  const a = ALLERGENS.find(x => x.id === id)
  return a ? (lang === 'ar' ? a.ar : a.en) : id
}

/** Allergens present in a set of lines (with their milk), in the fixed order. */
export function allergensOf(lines: readonly Pick<OrderLine, 'id' | 'milk'>[], lang: Lang): string[] {
  const present = new Set(lines.flatMap(l => { const it = ITEMS.get(l.id); return it ? lineAllergens(it, l).contains : [] }))
  return ALLERGENS.filter(a => present.has(a.id)).map(a => (lang === 'ar' ? a.ar : a.en))
}

/** Which of a guest's allergens a line contains, and which it may carry. */
export function conflictsWith(line: Pick<OrderLine, 'id' | 'milk'>, allergies: readonly string[]): { contains: string[]; may: string[] } {
  const it = ITEMS.get(line.id)
  return it ? allergyConflicts(it, line, allergies) : { contains: [], may: [] }
}

/** Names of a line's left-out and doubled ingredients ("without onion", "extra cheese"). */
export function modsOf(line: Pick<OrderLine, 'id' | 'without' | 'extra' | 'size'>, lang: Lang): string[] {
  const out: string[] = []
  const item = ITEMS.get(line.id)
  const size = line.size && item?.sizes?.find(s => s.id === line.size && s.price !== 0)
  if (size) out.push(lang === 'ar' ? size.ar : size.en)
  for (const i of line.without ?? []) out.push(`${lang === 'ar' ? 'بدون' : 'no'} ${ingName(i, lang)}`)
  for (const i of line.extra ?? []) out.push(`${lang === 'ar' ? 'زيادة' : 'extra'} ${ingName(i, lang)}`)
  return out
}

/** What one serving of an item is made of, by name. */
export const recipeOf = (id: string, lang: Lang): string[] => (ITEMS.get(id)?.recipe ?? []).map(r => ingName(r.ing, lang))
