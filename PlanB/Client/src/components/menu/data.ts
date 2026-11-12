import { allergyConflicts, suitsDiets } from '@shared/menu/logic.ts';
import type { MenuItem, MenuResponse } from '@shared/menu/types.ts';
import { asset } from '../../utils/asset';

/*
  The guest's menu as the visual menu lays it out: drinks on the wheel, treats beside them. It is the
  chain's menu from the Backend (Shared/menu: first the Client's own menu, then what the owner edits),
  less what ran out at this branch and, when the guest asked, what clashes with their allergies or diet.
  `loadMenu` fills the arrays in place each time the menu opens, so every page reads the same lists.
*/

export interface CoffeeItemData {
  id: string;
  name: string;
  nameAr: string;
  description: string;
  descriptionAr: string;
  image: string;
  w: number;
  h: number;
  price: number;
  item: MenuItem;
}

export interface TreatItemData extends CoffeeItemData {
  calories: string;
}

export const COFFEE_ITEMS: CoffeeItemData[] = [];
export const TREAT_ITEMS: TreatItemData[] = [];

/** A picture for an item the owner added without one. */
const FALLBACK = { image: asset('emblem.png'), w: 600, h: 600 };

function view(it: MenuItem): CoffeeItemData {
  const pic = it.image ? { image: it.image.startsWith('/') ? asset(it.image) : it.image, w: it.w ?? 700, h: it.h ?? 766 } : FALLBACK;
  return { id: it.id, name: it.en, nameAr: it.ar, description: it.dEn, descriptionAr: it.dAr, price: it.price, item: it, ...pic };
}

export interface GuestFilter { allergies: string[]; severe?: string[]; diets: string[]; filter: 'warn' | 'hide' }

/** Fills the menu for this visit. Returns how many items were left out for the guest's allergies or diet. */
export function loadMenu(menu: MenuResponse, guest: GuestFilter | null): number {
  const sold = new Set(menu.soldOut);
  let hidden = 0;
  const keep = (it: MenuItem) => {
    if (sold.has(it.id)) return false;
    if (!guest) return true;
    // a dangerous allergy hides what contains it whatever the filter says; the rest follows the guest's choice
    const severe = guest.severe ?? [];
    if (severe.length && allergyConflicts(it, {}, severe).contains.length) { hidden++; return false; }
    if (guest.filter !== 'hide') return true;
    const hit = allergyConflicts(it, {}, guest.allergies);
    const ok = !hit.contains.length && !hit.may.length && suitsDiets(it, guest.diets);
    if (!ok) hidden++;
    return ok;
  };
  const drinks = menu.categories.filter(c => c.kind === 'drink').flatMap(c => c.items).filter(keep);
  const food = menu.categories.filter(c => c.kind === 'food').flatMap(c => c.items).filter(keep);
  COFFEE_ITEMS.splice(0, COFFEE_ITEMS.length, ...drinks.map(view));
  TREAT_ITEMS.splice(0, TREAT_ITEMS.length, ...food.map(it => ({ ...view(it), calories: it.calories ?? '' })));
  return hidden;
}

/* every cup and treat fetched up front, so heroes never fly an empty picture */
export function preloadMenuImages(menu: MenuResponse | null) {
  for (const c of menu?.categories ?? []) {
    for (const it of c.items) {
      if (!it.image) continue;
      const img = new Image();
      img.decoding = 'async';
      img.src = it.image.startsWith('/') ? asset(it.image) : it.image;
    }
  }
}
