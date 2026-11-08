export type Language = 'en' | 'ar';
export type ThemeMode = 'auto' | 'light' | 'dark';

export interface Allergen {
  id: string;
  en: string;
  ar: string;
  wEn: string;
  wAr: string;
}

/** What the guest set about themselves: their account on the Backend once they have signed in. */
export interface UserProfile {
  name: string;
  phone: string;
  birthday: string;
  allergies: string[];
  diets: string[];
  /** the menu hides what clashes, or only warns */
  filter: 'warn' | 'hide';
  milk: string;
  sweet: string;
  marketing: boolean;
}

export interface UserPrefs {
  theme: ThemeMode;
  lang: Language;
  sound: boolean;
  vib: boolean;
}

export type SheetType =
  | 'review'
  | 'menu'
  | 'wifi'
  | 'feedback'
  | 'games'
  | 'allergies'
  | 'editProfile'
  | 'wallet'
  | 'match'
  | 'catch'
  | 'sudoku'
  | 'login'
  | 'rate';

export type PagerStatus = 'received' | 'preparing' | 'ready' | 'done';
