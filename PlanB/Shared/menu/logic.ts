import { ALLERGEN_IDS, DIET_IDS, MILK_ALLERGENS, MILK_IDS, MILK_INGREDIENT, MILK_MAY_CONTAIN } from './catalog.ts'
import type { MenuCategory, MenuData, MenuItem, MenuSize, RecipeLine, DescGroup, DescPart, Station } from './types.ts'

/** Amounts are kept to the fils, which also removes float noise from sums like 0.1 + 0.2. */
export const money = (v: number) => Math.round(v * 1000) / 1000

/** What the guest or the cashier chose for one line. */
export interface LineChoice {
  id: string
  qty: number
  size?: string
  milk?: string
  /** ingredient ids of removable recipe lines left out */
  without?: string[]
  /** ingredient ids of recipe lines doubled */
  extra?: string[]
  /** added from a "goes well with your order" offer */
  sug?: true
}

export interface MenuIndex {
  items: Map<string, MenuItem>
  categoryOf: Map<string, MenuCategory>
}

export function indexMenu(menu: Pick<MenuData, 'categories'>, retired: readonly MenuItem[] = []): MenuIndex {
  const items = new Map<string, MenuItem>()
  const categoryOf = new Map<string, MenuCategory>()
  for (const it of retired) items.set(it.id, it)
  for (const c of menu.categories) for (const it of c.items) { items.set(it.id, it); categoryOf.set(it.id, c) }
  return { items, categoryOf }
}

export const sizeOf = (item: MenuItem, size?: string): MenuSize | undefined =>
  item.sizes?.length ? item.sizes.find(s => s.id === size) ?? item.sizes.find(s => s.price === 0) ?? item.sizes[0] : undefined

/** The default size of an item: the one that adds nothing to the price. */
export const defaultSize = (item: MenuItem) => sizeOf(item)?.id

/**
 * Cleans a choice against the item: an unknown size falls back to the default, milk only where the
 * item takes it, and only recipe lines that allow it can be left out or doubled.
 */
export function normalizeChoice(item: MenuItem, c: LineChoice): Required<Pick<LineChoice, 'id' | 'qty'>> & LineChoice {
  const size = sizeOf(item, c.size)?.id
  const milk = item.milk && c.milk && MILK_IDS.includes(c.milk) ? c.milk : undefined
  const recipe = item.recipe ?? []
  const without = [...new Set(c.without ?? [])].filter(ing => recipe.some(r => r.ing === ing && r.removable))
  const extra = [...new Set(c.extra ?? [])].filter(ing => !without.includes(ing) && recipe.some(r => r.ing === ing && r.extra !== undefined))
  return {
    id: item.id, qty: Math.min(99, Math.max(1, Math.floor(c.qty) || 1)),
    ...(size ? { size } : {}), ...(milk ? { milk } : {}), ...(without.length ? { without } : {}), ...(extra.length ? { extra } : {}),
    ...(c.sug === true ? { sug: true as const } : {})
  }
}

/** Price of one serving with its size and extras. */
export function unitPrice(item: MenuItem, c: Pick<LineChoice, 'size' | 'extra'>): number {
  const size = sizeOf(item, c.size)
  const extras = (c.extra ?? []).reduce((s, ing) => s + (item.recipe?.find(r => r.ing === ing)?.extra ?? 0), 0)
  return money(Math.max(0, item.price + (size?.price ?? 0) + extras))
}

/** The allergens a line contains, and those it may carry, with the guest's milk taken into account. */
export function lineAllergens(item: MenuItem, c: Pick<LineChoice, 'milk'>): { contains: string[]; may: string[] } {
  const contains = new Set(item.al)
  const may = new Set(item.mayContain ?? [])
  if (item.milk && c.milk) {
    // the drink's dairy came from its milk: a plant milk takes it out and brings its own
    if (!MILK_ALLERGENS[c.milk]?.includes('dairy')) contains.delete('dairy')
    for (const a of MILK_ALLERGENS[c.milk] ?? []) contains.add(a)
    for (const a of MILK_MAY_CONTAIN[c.milk] ?? []) may.add(a)
  }
  for (const a of contains) may.delete(a)
  return { contains: [...contains], may: [...may] }
}

/** What a guest with these allergies must be told about an item: what it contains, and what it may carry. */
export function allergyConflicts(item: MenuItem, c: Pick<LineChoice, 'milk'>, allergies: readonly string[]) {
  const { contains, may } = lineAllergens(item, c)
  return { contains: contains.filter(a => allergies.includes(a)), may: may.filter(a => allergies.includes(a)) }
}

/** Whether an item suits every diet the guest asked for. */
export const suitsDiets = (item: MenuItem, diets: readonly string[]) => diets.every(d => item.diet?.includes(d))

/** Ingredients a line uses from the stock: its recipe, scaled by size, minus what was left out, plus extras. */
export function lineUsage(item: MenuItem, c: LineChoice): Record<string, number> {
  const out: Record<string, number> = {}
  const factor = sizeOf(item, c.size)?.factor ?? 1
  for (const r of item.recipe ?? []) {
    if (c.without?.includes(r.ing)) continue
    const id = r.ing === 'milk' ? MILK_INGREDIENT[c.milk ?? 'whole'] : r.ing
    const portions = c.extra?.includes(r.ing) ? 2 : 1
    out[id] = money((out[id] ?? 0) + r.qty * factor * portions * c.qty)
  }
  return out
}

export function addUsage(into: Record<string, number>, more: Record<string, number>) {
  for (const [k, v] of Object.entries(more)) into[k] = money((into[k] ?? 0) + v)
  return into
}

/* ---------- checking a whole menu the owner saves ---------- */

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const ID = /^[a-z0-9_-]{1,40}$/
const num = (v: unknown, min: number, max: number) => { const n = Number(v); return Number.isFinite(n) && n >= min && n <= max ? money(n) : null }
const ids = (v: unknown, allowed: readonly string[]) => (Array.isArray(v) ? [...new Set(v.filter((a): a is string => typeof a === 'string' && allowed.includes(a)))] : [])

function parseSizes(v: unknown): MenuSize[] | undefined {
  if (!Array.isArray(v) || !v.length) return undefined
  const out: MenuSize[] = []
  for (const raw of v.slice(0, 5)) {
    const x = (raw ?? {}) as Record<string, unknown>
    const id = text(x.id, 4)
    const price = num(x.price, -100, 100)
    if (!id || price === null || out.some(s => s.id === id)) return undefined
    out.push({ id, ar: text(x.ar, 20) || id, en: text(x.en, 20) || id, price, scale: num(x.scale, 0.5, 3) ?? 1.36, factor: num(x.factor, 0.1, 5) ?? 1 })
  }
  return out
}

function parseRecipe(v: unknown, ingredients: ReadonlySet<string>): RecipeLine[] {
  if (!Array.isArray(v)) return []
  const out: RecipeLine[] = []
  for (const raw of v.slice(0, 30)) {
    const x = (raw ?? {}) as Record<string, unknown>
    const ing = text(x.ing, 40)
    const qty = num(x.qty, 0.001, 100000)
    if (!(ing === 'milk' || ingredients.has(ing)) || qty === null || out.some(r => r.ing === ing)) continue
    const extra = x.extra === undefined || x.extra === null || x.extra === '' ? null : num(x.extra, 0, 100)
    out.push({ ing, qty, ...(x.removable === true ? { removable: true } : {}), ...(extra !== null ? { extra } : {}) })
  }
  return out
}

function parseItem(raw: unknown, ingredients: ReadonlySet<string>): MenuItem | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const id = text(r.id, 40)
  const price = num(r.price, 0, 1000)
  const ar = text(r.ar, 60)
  const en = text(r.en, 60)
  if (!ID.test(id) || !(ar || en) || price === null) return null
  const image = text(r.image, 300)
  const w = num(r.w, 1, 10000)
  const h = num(r.h, 1, 10000)
  const sizes = parseSizes(r.sizes)
  const recipe = parseRecipe(r.recipe, ingredients)
  const mayContain = ids(r.mayContain, ALLERGEN_IDS)
  const diet = ids(r.diet, DIET_IDS)
  const calories = text(r.calories, 20)
  const goesWith = [...new Set((Array.isArray(r.goesWith) ? r.goesWith : []).map(x => text(x, 40)).filter(x => ID.test(x) && x !== id))].slice(0, 8)
  const parts = parseParts(r.parts)
  return {
    id, ar: ar || en, en: en || ar, dAr: text(r.dAr, 600), dEn: text(r.dEn, 600), price, al: ids(r.al, ALLERGEN_IDS),
    ...(mayContain.length ? { mayContain } : {}), ...(diet.length ? { diet } : {}),
    ...(image && (image.startsWith('/') || image.startsWith('https://')) ? { image } : {}), ...(w && h ? { w, h } : {}),
    ...(calories ? { calories } : {}), ...(sizes ? { sizes } : {}), ...(r.milk === true ? { milk: true } : {}),
    ...(recipe.length ? { recipe } : {}), ...(goesWith.length ? { goesWith } : {}), ...(parts.length ? { parts } : {})
  }
}

/** An item's description in parts: up to 10 kinds, up to 15 words each; empty kinds are dropped. */
function parseParts(v: unknown): DescPart[] {
  if (!Array.isArray(v)) return []
  const out: DescPart[] = []
  for (const raw of v.slice(0, 10)) {
    const x = (raw ?? {}) as Record<string, unknown>
    const g = text(x.g, 40)
    const list = [...new Set((Array.isArray(x.list) ? x.list : []).map(w => text(w, 40)).filter(Boolean))].slice(0, 15)
    if (ID.test(g) && list.length && !out.some(p => p.g === g)) out.push({ g, list })
  }
  return out
}

/** The kinds a section is described by: up to 10, each with a name. */
function parseGroups(v: unknown): DescGroup[] {
  if (!Array.isArray(v)) return []
  const out: DescGroup[] = []
  for (const raw of v.slice(0, 10)) {
    const x = (raw ?? {}) as Record<string, unknown>
    const id = text(x.id, 40)
    const ar = text(x.ar, 30), en = text(x.en, 30)
    if (ID.test(id) && (ar || en) && !out.some(g => g.id === id)) out.push({ id, ar: ar || en, en: en || ar })
  }
  return out
}

/**
 * Checks a whole menu sent by the owner; null if it is not one. Ids stay unique across categories.
 * Anything wrong rejects the save rather than dropping parts of it, and a menu with nothing to sell is never accepted.
 */
export function parseMenu(raw: unknown, ingredients: ReadonlySet<string>): MenuData | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const stations: Station[] = []
  for (const s of Array.isArray(r.stations) ? r.stations.slice(0, 10) : []) {
    const x = (s ?? {}) as Record<string, unknown>
    const id = text(x.id, 20)
    if (!ID.test(id) || stations.some(k => k.id === id)) return null
    stations.push({ id, ar: text(x.ar, 30) || id, en: text(x.en, 30) || id })
  }
  if (!stations.length) return null
  if (!Array.isArray(r.categories) || r.categories.length < 1 || r.categories.length > 20) return null
  const seen = new Set<string>()
  const categories: MenuCategory[] = []
  for (const c of r.categories) {
    if (!c || typeof c !== 'object') return null
    const x = c as Record<string, unknown>
    const id = text(x.id, 40)
    if (!ID.test(id) || categories.some(k => k.id === id)) return null
    const list = Array.isArray(x.items) ? x.items : []
    if (list.length > 80) return null
    const items: MenuItem[] = []
    for (const it of list) {
      const parsed = parseItem(it, ingredients)
      if (!parsed || seen.has(parsed.id)) return null
      seen.add(parsed.id)
      items.push(parsed)
    }
    const station = stations.find(s => s.id === x.station)?.id ?? stations[0].id
    const pairs = [...new Set((Array.isArray(x.goesWith) ? x.goesWith : []).map(g => text(g, 40)).filter(g => ID.test(g) && g !== id))].slice(0, 8)
    const descGroups = parseGroups(x.descGroups)
    // an item keeps only the parts of kinds its section still has
    for (const it of items) {
      if (!it.parts) continue
      it.parts = it.parts.filter(p => descGroups.some(g => g.id === p.g))
      if (!it.parts.length) delete it.parts
    }
    categories.push({ id, ar: text(x.ar, 40) || text(x.en, 40) || id, en: text(x.en, 40) || text(x.ar, 40) || id, kind: x.kind === 'food' ? 'food' : 'drink', station, items, ...(pairs.length ? { goesWith: pairs } : {}), ...(descGroups.length ? { descGroups } : {}) })
  }
  if (seen.size < 1) return null
  // a pairing may only name a section, or an item, that is on the menu
  for (const c of categories) {
    if (!c.goesWith) continue
    const ok = c.goesWith.filter(g => categories.some(k => k.id === g))
    if (ok.length) c.goesWith = ok
    else delete c.goesWith
  }
  for (const c of categories) for (const it of c.items) {
    if (!it.goesWith) continue
    const ok = it.goesWith.filter(g => seen.has(g))
    if (ok.length) it.goesWith = ok
    else delete it.goesWith
  }
  return { categories, stations }
}

export const menuItemIds = (m: Pick<MenuData, 'categories'>): Set<string> => new Set(m.categories.flatMap(c => c.items.map(i => i.id)))
