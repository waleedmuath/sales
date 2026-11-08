import { ALLERGENS as SHARED_ALLERGENS, DIETS as SHARED_DIETS, MILKS as SHARED_MILKS, SWEETS as SHARED_SWEETS } from '@shared/menu/catalog.ts';
import type { Allergen } from '../types';

/*
  The café's fixed links and the lists the guest chooses from. Everything that changes (the menu, the
  branch, its Wi-Fi, the guest's card and orders) comes from the Backend.
*/
export const CAFE = {
  links: {
    website: 'https://maroufcoffee.com/',
    review: 'https://www.google.com/maps/search/?api=1&query=Marouf%20Coffee',
    menu: 'https://maroufcoffee.com/menu-cafe/',
    findUs: 'https://maroufcoffee.com/find-us/',
    instagram: 'https://www.instagram.com/maroufcoffeeofficial/',
    facebook: 'https://www.facebook.com/MaroufCoffee',
    x: 'https://twitter.com/maroufcoffee',
    youtube: 'https://www.youtube.com/@MaroufOfficial'
  }
};

export const ALLERGENS: Allergen[] = SHARED_ALLERGENS.map(a => ({ ...a }));
export const DIETS = SHARED_DIETS;
export const MILKS = SHARED_MILKS;
export const SWEETS = SHARED_SWEETS;

export const SYM_IDS = ['g-cup', 'g-bean', 'g-croissant', 'g-cookie', 'g-cherry', 'g-moka'];
export const THEMES = ['auto', 'light', 'dark'] as const;
export const PREF_KEY = 'marouf.prefs.v2';
export const CART_KEY = 'marouf.cart.v1';
