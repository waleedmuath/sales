import type { MenuCategory } from './types.ts'

/*
  "Goes well with your order": what to offer a guest next, learnt from what this branch's guests really
  order together. It is the classic market-basket method, kept honest for a small place:

    1. A visit is everything one table (or one guest) ordered within a few hours. The Backend counts,
       per branch, how many visits each item was in and how many visits each pair was in together
       (PairModel). Counts only: nothing about who ordered.
    2. For an item j and what is in the cart, the chance a guest who has the cart also takes j is
       estimated from those counts, pulled towards j's usual popularity while the counts are small
       (a new branch with ten orders must not "learn" from one odd table). The part of the day is a
       second, separate hint: breakfast things rise in the morning, desserts in the evening.
    3. An item is worth offering when the cart makes it MORE likely than usual (its lift), not just when
       it is popular: nobody needs a second coffee suggested with their coffee. Something from a kind
       the cart does not have yet (food with drinks, a drink with food) gets a push, another item of a
       category already in the cart is held back.

  With no history at all the same code still answers sensibly: the most usual items of the kind the
  cart lacks, in menu order. The scoring runs on the guest's phone, so the offer follows the cart at once.
*/

export interface PairModel {
  /** visits counted */
  n: number
  /** visits each item was in */
  items: Record<string, number>
  /** visits two items were in together; the key is "a|b" with a before b */
  pairs: Record<string, number>
  /** visits in each part of the day (DAY_PARTS), and each item's visits in it */
  parts: number[]
  byPart: Record<string, number[]>
}

/** morning 5-11, midday 11-16, evening 16-21, night 21-5 */
export const dayPart = (hour: number) => (hour >= 5 && hour < 11 ? 0 : hour >= 11 && hour < 16 ? 1 : hour >= 16 && hour < 21 ? 2 : 3)

export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

export const EMPTY_MODEL: PairModel = { n: 0, items: {}, pairs: {}, parts: [0, 0, 0, 0], byPart: {} }

/** Counts the visits. `hour` is the local hour the visit started. */
export function buildPairModel(visits: Iterable<{ hour: number; items: Iterable<string> }>): PairModel {
  const m: PairModel = { n: 0, items: {}, pairs: {}, parts: [0, 0, 0, 0], byPart: {} }
  for (const v of visits) {
    const ids = [...new Set(v.items)].sort()
    if (!ids.length) continue
    const part = dayPart(v.hour)
    m.n++
    m.parts[part]++
    for (let i = 0; i < ids.length; i++) {
      m.items[ids[i]] = (m.items[ids[i]] ?? 0) + 1
      ;(m.byPart[ids[i]] ??= [0, 0, 0, 0])[part]++
      for (let j = i + 1; j < ids.length; j++) m.pairs[`${ids[i]}|${ids[j]}`] = (m.pairs[`${ids[i]}|${ids[j]}`] ?? 0) + 1
    }
  }
  return m
}

export interface Suggestion {
  id: string
  score: number
  /**
   * why it is offered: `pair` guests who took `with` often took this too (seen `together` times);
   * `again` this guest orders it often; `usual` it is what guests usually add (little or no history yet)
   */
  reason: 'pair' | 'again' | 'usual'
  with?: string
  together?: number
}

export interface SuggestOptions {
  /** the local hour now */
  hour: number
  /** how many to return */
  limit?: number
  /** only items this allows (sold out, allergies and diets are the caller's to rule out) */
  allow?: (id: string) => boolean
  /** items the guest ordered on earlier visits, with how many visits each */
  mine?: Record<string, number>
}

/** How strongly small counts are pulled towards the usual: this many imagined visits at the usual rate. */
const PRIOR = 6
/** A pair must have been seen this often, and be this much more likely than usual, to be called a pair. */
const PAIR_MIN = 3
const PAIR_LIFT = 1.25

/** What to offer next, best first. `cart` is the ids of the items already chosen. */
export function suggest(model: PairModel | null, categories: readonly Pick<MenuCategory, 'id' | 'kind' | 'items'>[], cart: readonly string[], o: SuggestOptions): Suggestion[] {
  const m = model ?? EMPTY_MODEL
  const part = dayPart(o.hour)
  const catOf = new Map<string, Pick<MenuCategory, 'id' | 'kind'>>()
  const order = new Map<string, number>()
  for (const c of categories) for (const it of c.items) { catOf.set(it.id, c); order.set(it.id, order.size) }
  const inCart = new Set(cart.filter(id => catOf.has(id)))
  const cartKinds = new Set([...inCart].map(id => catOf.get(id)!.kind))
  const cartCats = new Set([...inCart].map(id => catOf.get(id)!.id))
  const size = Math.max(1, catOf.size)

  /** the share of all visits an item is in, never zero */
  const share = (j: string) => ((m.items[j] ?? 0) + 1) / (m.n + size)
  /** how much more (or less) usual an item is at this time of day than over the whole day */
  const hourly = (j: string, all: number) => ((m.byPart[j]?.[part] ?? 0) + PRIOR * all) / (m.parts[part] + PRIOR) / all

  const out: Suggestion[] = []
  for (const j of catOf.keys()) {
    if (inCart.has(j) || (o.allow && !o.allow(j))) continue
    const base = share(j)
    let miss = 1 // the chance none of the cart's items brings j along
    let best: { id: string; n: number; lift: number } | null = null
    for (const i of inCart) {
      const together = m.pairs[pairKey(i, j)] ?? 0
      const conf = Math.min(0.98, (together + PRIOR * base) / ((m.items[i] ?? 0) + PRIOR))
      miss *= 1 - conf
      const lift = conf / base
      if (together >= PAIR_MIN && lift >= PAIR_LIFT && (!best || lift > best.lift)) best = { id: i, n: together, lift }
    }
    // what the cart says and what the hour says are counted as two separate hints
    const chance = Math.min(0.98, (inCart.size ? 1 - miss : base) * hourly(j, base))
    // against what the same number of unrelated items would give
    const lift = inCart.size ? (1 - miss) / (1 - (1 - base) ** inCart.size) : 1
    const cat = catOf.get(j)!
    const fit = !inCart.size ? 1 : !cartKinds.has(cat.kind) ? 1.35 : cartCats.has(cat.id) ? 0.55 : 1
    const mine = o.mine?.[j] ?? 0
    const again = mine >= 2 ? 1 + Math.min(0.6, 0.2 * mine) : 1
    const score = chance * Math.sqrt(lift) * fit * again
    out.push({ id: j, score, ...(best ? { reason: 'pair' as const, with: best.id, together: best.n } : mine >= 2 ? { reason: 'again' as const } : { reason: 'usual' as const }) })
  }
  // equal scores (no history yet) keep the menu's own order
  out.sort((a, b) => b.score - a.score || order.get(a.id)! - order.get(b.id)!)
  return out.slice(0, o.limit ?? 3)
}

/** The pairs that really go together, strongest first, for the owner's view. */
export function topPairs(m: PairModel, limit = 12): { a: string; b: string; together: number; lift: number }[] {
  const out: { a: string; b: string; together: number; lift: number }[] = []
  for (const [key, together] of Object.entries(m.pairs)) {
    if (together < PAIR_MIN) continue
    const [a, b] = key.split('|')
    const expected = ((m.items[a] ?? 0) * (m.items[b] ?? 0)) / Math.max(1, m.n)
    const lift = together / Math.max(expected, 0.5)
    if (lift >= PAIR_LIFT) out.push({ a, b, together, lift: Math.round(lift * 100) / 100 })
  }
  return out.sort((x, y) => y.together * Math.log(y.lift + 1) - x.together * Math.log(x.lift + 1)).slice(0, limit)
}
