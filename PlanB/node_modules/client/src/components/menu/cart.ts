import { allergyConflicts, normalizeChoice, unitPrice, type LineChoice } from '@shared/menu/logic.ts';
import type { MenuItem, MenuResponse } from '@shared/menu/types.ts';

/** A line of the guest's cart as the checkout shows it. */
export interface CartView {
  name: string;
  qty: number;
  price: number;
  /** size, milk, left-out and doubled parts, in words */
  mods: string[];
  /** what in it the guest is allergic to, in words; empty when nothing */
  warn: string;
}

const same = (a: LineChoice, b: LineChoice) =>
  a.id === b.id && a.size === b.size && a.milk === b.milk && (a.without ?? []).join() === (b.without ?? []).join() && (a.extra ?? []).join() === (b.extra ?? []).join();

/** Adds a choice to the cart; the same choice again adds to its quantity. */
export function addLine(cart: LineChoice[], item: MenuItem, c: Omit<LineChoice, 'id' | 'qty'>): LineChoice[] {
  const line = normalizeChoice(item, { id: item.id, qty: 1, ...c });
  const i = cart.findIndex(l => same(l, line));
  if (i >= 0) return cart.map((l, j) => (j === i ? { ...l, qty: Math.min(99, l.qty + 1) } : l));
  return [...cart, line];
}

export function bumpLine(cart: LineChoice[], index: number, delta: number): LineChoice[] {
  const l = cart[index];
  if (!l) return cart;
  const qty = l.qty + delta;
  return qty <= 0 ? cart.filter((_, j) => j !== index) : cart.map((x, j) => (j === index ? { ...x, qty: Math.min(99, qty) } : x));
}

/** The cart in words and prices, against the menu as it is now. Lines whose item left the menu are dropped. */
export function viewCart(cart: LineChoice[], menu: MenuResponse | null, ar: boolean, allergies: string[], words: {
  milk: (id: string) => string; ing: (id: string) => string; allergen: (id: string) => string
}): { lines: CartView[]; subtotal: number; valid: LineChoice[] } {
  const items = new Map((menu?.categories ?? []).flatMap(c => c.items).map(i => [i.id, i]));
  const sold = new Set(menu?.soldOut ?? []);
  const valid = cart.filter(l => items.has(l.id) && !sold.has(l.id));
  const sep = ar ? '، ' : ', ';
  const lines = valid.map(l => {
    const item = items.get(l.id)!;
    const size = item.sizes?.find(s => s.id === l.size && s.price !== 0);
    const mods = [
      ...(size ? [ar ? size.ar : size.en] : []),
      ...(l.milk && l.milk !== 'whole' ? [words.milk(l.milk)] : []),
      ...(l.without ?? []).map(i => `${ar ? 'بدون' : 'no'} ${words.ing(i)}`),
      ...(l.extra ?? []).map(i => `${ar ? 'زيادة' : 'extra'} ${words.ing(i)}`)
    ];
    const hit = allergyConflicts(item, l, allergies);
    return { name: ar ? item.ar : item.en, qty: l.qty, price: unitPrice(item, l), mods, warn: [...hit.contains, ...hit.may].map(words.allergen).join(sep) };
  });
  return { lines, subtotal: Math.round(lines.reduce((s, l) => s + l.price * l.qty, 0) * 1000) / 1000, valid };
}
