import { sizeOf, unitPrice } from '@shared/menu/logic.ts';
import type { MenuResponse } from '@shared/menu/types.ts';
import { COFFEE_ITEMS, TREAT_ITEMS } from './data';
import type { CoffeeItemData, TreatItemData } from './data';

export type Stage = { W: number; Hs: number; H: number }; // stage width, stage height, full screen height
/** a cup size id from the menu (S, M, L) */
export type Size = string;
export type Kind = 'coffee' | 'treat'; // the two menu tabs
export type View = 'wheel' | 'list'; // coffee-master's wheel, or a plain list

/** TreatsListWidget's initialPage, and CofeeListWidget's: the middle of the list, so there is room either side. */
export const treatStart = () => Math.max(0, Math.min(2, TREAT_ITEMS.length - 1));
export const wheelStart = (k: Kind) => Math.max(0, Math.min(k === 'coffee' ? 4 : 3, itemsOf(k).length - 1));

export const itemsOf = (k: Kind): ReadonlyArray<CoffeeItemData | TreatItemData> => (k === 'coffee' ? COFFEE_ITEMS : TREAT_ITEMS);
export const itemName = (k: Kind, i: number, ar: boolean) => (ar ? itemsOf(k)[i].nameAr : itemsOf(k)[i].name);
export const itemDesc = (k: Kind, i: number, ar: boolean) => (ar ? itemsOf(k)[i].descriptionAr : itemsOf(k)[i].description);
export const coffeeName = (i: number, ar: boolean) => itemName('coffee', i, ar);
export const treatName = (i: number, ar: boolean) => itemName('treat', i, ar);

/** A cup grows with its size, as the size it is sold in. */
export const sizeScale = (i: number, size: Size) => sizeOf(COFFEE_ITEMS[i].item, size)?.scale ?? 1.36;
export const coffeePrice = (i: number, size: Size) => unitPrice(COFFEE_ITEMS[i].item, { size });

/** The default size of a drink (the one that adds nothing to its price). */
export const baseSize = (i: number): Size => sizeOf(COFFEE_ITEMS[i]?.item)?.id ?? 'M';

let currency = '';
/** Sets the currency every price is shown in (the owner's setting in Admin). */
export const setCurrency = (c: string) => { currency = c; };

/** A price as the menu shows it. */
export const euro = (n: number) => `${n.toFixed(2)} ${currency}`.trim();

/** A price with the chain's currency, for pages outside the menu. */
export const money = (config: { settings: { currency: string } } | null, n: number) => `${n.toFixed(2)} ${config?.settings.currency ?? ''}`.trim();

/** An item's name in the guest's language, including items since taken off the menu. */
export function itemLabel(menu: MenuResponse | null, id: string, ar: boolean): string {
  const it = menu?.categories.flatMap(c => c.items).find(x => x.id === id) ?? menu?.retired.find(x => x.id === id);
  return it ? (ar ? it.ar : it.en) : id;
}
