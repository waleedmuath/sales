import { defaultSize, normalizeChoice, unitPrice } from '@shared/menu/logic.ts'
import { categoryOf, menuItem, takesMilk } from '../../data/menu/menu'
import type { OrderLine } from '@shared/orders/types.ts'

/** The order being rung up. A line is one item with one size and milk, so two lattes with different milk are two lines. */
export type Cart = OrderLine[]

const MAX_QTY = 99
const round = (n: number) => Math.round(n * 1000) / 1000

export const cartTotal = (cart: Cart) => round(cart.reduce((s, l) => s + l.price * l.qty, 0))

export const cartCount = (cart: Cart) => cart.reduce((s, l) => s + l.qty, 0)

const same = (a: Pick<OrderLine, 'id' | 'milk' | 'size'>, b: Pick<OrderLine, 'id' | 'milk' | 'size'>) => a.id === b.id && a.milk === b.milk && a.size === b.size

/** The line as the menu prices it; the Backend prices it again itself. */
function priced(l: Omit<OrderLine, 'price' | 'station'>): OrderLine {
  const item = menuItem(l.id)
  if (!item) return { ...l, price: 0, station: '' }
  const c = normalizeChoice(item, l)
  return { ...c, price: unitPrice(item, c), station: categoryOf(l.id)?.station ?? '' }
}

/** `milk` is the guest's usual milk; a drink that takes milk starts with it, otherwise with whole milk. */
export function addItem(cart: Cart, id: string, milk0 = 'whole'): Cart {
  const item = menuItem(id)
  if (!item) return cart
  const size = defaultSize(item)
  const line = priced({ id, qty: 1, ...(takesMilk(id) ? { milk: milk0 } : {}), ...(size ? { size } : {}) })
  const i = cart.findIndex(l => same(l, line))
  if (i >= 0) return cart.map((l, j) => (j === i ? { ...l, qty: Math.min(l.qty + 1, MAX_QTY) } : l))
  return [...cart, line]
}

/** Moves a line's quantity up or down. Zero or less removes the line. */
export function bumpQty(cart: Cart, index: number, delta: number): Cart {
  const line = cart[index]
  if (!line) return cart
  const qty = line.qty + delta
  if (qty <= 0) return cart.filter((_, j) => j !== index)
  return cart.map((l, j) => (j === index ? { ...l, qty: Math.min(qty, MAX_QTY) } : l))
}

/** Changes a line's milk or size; a line that becomes the same as another joins it. */
export function setChoice(cart: Cart, index: number, change: { milk?: string; size?: string }): Cart {
  const line = cart[index]
  if (!line) return cart
  const next = priced({ ...line, ...change })
  const twin = cart.findIndex((l, j) => j !== index && same(l, next))
  if (twin < 0) return cart.map((l, j) => (j === index ? next : l))
  return cart.map((l, j) => (j === twin ? { ...l, qty: Math.min(l.qty + line.qty, MAX_QTY) } : l)).filter((_, j) => j !== index)
}
