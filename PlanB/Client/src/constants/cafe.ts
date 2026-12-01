import { ALLERGENS as SHARED_ALLERGENS, DIETS as SHARED_DIETS, MILKS as SHARED_MILKS, SWEETS as SHARED_SWEETS } from '@shared/menu/catalog.ts';
import type { Allergen } from '../types';

import { DEFAULT_BRAND, sanitizeBrand, type Brand } from '@shared/brand/types.ts';
import { applyTheme } from '@shared/brand/theme.ts';
import { bootBrand } from '@shared/brand/boot.ts';

const BOOT = bootBrand();

/*
  Who the venue is (names, tagline, links, Wi-Fi default) comes from the Backend with the branch,
  as the owner set it in Admin. Until it arrives the demo venue's brand is shown.
*/
/** True inside the owner's live preview (Admin → Appearance shows this page in a phone frame). */
export const PREVIEW = typeof location !== 'undefined' && new URLSearchParams(location.search).get('preview') === '1';
const BRAND_KEY = 'salas.brand.v1';

// the look the guest saw last time is painted at once, so the page does not flash the demo look first
function cached(): Brand {
  if (PREVIEW) return BOOT;
  try {
    const raw = localStorage.getItem(BRAND_KEY);
    if (raw) return sanitizeBrand(JSON.parse(raw), DEFAULT_BRAND);
  } catch { /* private mode, or an old shape */ }
  return BOOT;
}

let brand: Brand = cached();
if (typeof document !== 'undefined' && brand !== DEFAULT_BRAND) applyTheme(brand);
const watchers = new Set<(b: Brand) => void>();
export const getBrand = (): Brand => brand;
/** Runs `fn` each time the venue's brand arrives or changes; returns the function that stops it. */
export const onBrand = (fn: (b: Brand) => void) => { watchers.add(fn); return () => { watchers.delete(fn); }; };
export const setBrand = (b: Brand | null | undefined) => {
  if (!b) return;
  brand = { ...DEFAULT_BRAND, ...b };
  applyTheme(brand);
  if (!PREVIEW) { try { localStorage.setItem(BRAND_KEY, JSON.stringify(brand)); } catch { /* storage full or off */ } }
  watchers.forEach(fn => fn(brand));
};

export const CAFE = {
  get links() { return brand.links; }
};

export const ALLERGENS: Allergen[] = SHARED_ALLERGENS.map(a => ({ ...a }));
export const DIETS = SHARED_DIETS;
export const MILKS = SHARED_MILKS;
export const SWEETS = SHARED_SWEETS;

export const SYM_IDS = ['g-cup', 'g-bean', 'g-croissant', 'g-cookie', 'g-cherry', 'g-moka'];
export const THEMES = ['auto', 'light', 'dark'] as const;
export const PREF_KEY = 'marouf.prefs.v2';
export const CART_KEY = 'marouf.cart.v1';
