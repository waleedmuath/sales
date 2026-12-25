import { allergyConflicts, suitsDiets } from '@shared/menu/logic.ts';
import type { MenuCategory, MenuItem, MenuResponse } from '@shared/menu/types.ts';
import { descIcon } from '@shared/menu/catalog.ts';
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
  /** the owner's category it sits in (its id) */
  cat?: string;
  /** the description in parts, one line per kind, in the section's order */
  parts: PartView[];
}

/** One line of an item's description: the kind's icon and name, and what the item has of it. */
export interface PartView { g: string; icon: string; ar: string; en: string; list: string[] }

export interface TreatItemData extends CoffeeItemData {
  calories: string;
  /** how much of its box the picture should fill: the built-in treats carry their own margin, a photo of a plate does not */
  k: number;
}

export const COFFEE_ITEMS: CoffeeItemData[] = [];
export const TREAT_ITEMS: TreatItemData[] = [];
/** the owner's categories as the guest can jump to them: which wheel, and where in it the category starts */
export interface CatView { id: string; ar: string; en: string; kind: 'coffee' | 'treat'; first: number; count: number }
export const CATS: CatView[] = [];

/** A picture for an item the owner added without one. */
const FALLBACK = { image: '/media/emblem.png', w: 600, h: 600 };
/** The built-in menu pictures also come as WebP, 6x lighter: menus saved before the change still name the PNG. */
const light = (src: string) => (/^\/assets\/images\/.+\.png$/.test(src) ? src.replace(/\.png$/, '.webp') : src);

function partsOf(it: MenuItem, c?: MenuCategory): PartView[] {
  const out: PartView[] = [];
  for (const g of c?.descGroups ?? []) {
    const p = it.parts?.find(x => x.g === g.id);
    if (p?.list.length) out.push({ g: g.id, icon: descIcon(g.id), ar: g.ar, en: g.en, list: p.list });
  }
  return out;
}

function view(it: MenuItem, c?: MenuCategory): CoffeeItemData {
  const pic = it.image ? { image: it.image.startsWith('/') ? asset(light(it.image)) : it.image, w: it.w ?? 700, h: it.h ?? 766 } : FALLBACK;
  const parts = partsOf(it, c);
  // with no written description, the list shows the parts on one short line instead
  const short = (ar: boolean) => parts.map(p => p.list.join(ar ? '، ' : ', ')).join(' · ');
  return { id: it.id, name: it.en, nameAr: it.ar, description: it.dEn || short(false), descriptionAr: it.dAr || short(true), price: it.price, item: it, parts, ...pic };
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
  const drinkCats = menu.categories.filter(c => c.kind === 'drink');
  const foodCats = menu.categories.filter(c => c.kind === 'food');
  const drinks = drinkCats.flatMap(c => c.items.filter(keep).map(it => ({ ...view(it, c), cat: c.id })));
  const food = foodCats.flatMap(c => c.items.filter(keep).map(it => { const v = view(it, c); return { ...v, cat: c.id, calories: it.calories ?? '', k: /\/assets\/images\/treat\//.test(v.image) ? 1 : 0.58 }; }));
  COFFEE_ITEMS.splice(0, COFFEE_ITEMS.length, ...drinks);
  TREAT_ITEMS.splice(0, TREAT_ITEMS.length, ...food);
  const cats: CatView[] = [];
  for (const [list, cs, kind] of [[drinks, drinkCats, 'coffee'], [food, foodCats, 'treat']] as const) {
    for (const c of cs) { const first = list.findIndex(x => x.cat === c.id); if (first >= 0) cats.push({ id: c.id, ar: c.ar, en: c.en, kind, first, count: list.filter(x => x.cat === c.id).length }); }
  }
  CATS.splice(0, CATS.length, ...cats);
  return hidden;
}

/** What the owner offers with an item, as places in TREAT_ITEMS (only the food the guest can have); empty when none. */
export function pairedTreats(item: MenuItem | undefined): number[] {
  const want = item?.goesWith ?? [];
  return want.map(id => TREAT_ITEMS.findIndex(t => t.id === id)).filter(i => i >= 0);
}

/* every cup and treat fetched up front, so heroes never fly an empty picture */
export function preloadMenuImages(menu: MenuResponse | null) {
  for (const c of menu?.categories ?? []) {
    for (const it of c.items) {
      if (!it.image) continue;
      const img = new Image();
      img.decoding = 'async';
      img.src = it.image.startsWith('/') ? asset(light(it.image)) : it.image;
    }
  }
}
