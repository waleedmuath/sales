export type Language = 'en' | 'ar';
export type ThemeMode = 'auto' | 'light' | 'dark';

export interface Allergen {
  id: string;
  en: string;
  ar: string;
  wEn: string;
  wAr: string;
}

export interface MenuItem {
  id: string;
  en: string;
  ar: string;
  dEn: string;
  dAr: string;
  price: number;
  al: string[];
}

export interface MenuCategory {
  id: string;
  en: string;
  ar: string;
  items: MenuItem[];
}

export interface OrderItem {
  ago: number;
  h: number;
  m: number;
  items: [string, number][];
}

export interface UserProfile {
  name: string | null;
  phone: string;
  birthday: string;
  allergies: string[];
  milk: string;
  sweet: string;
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
  | 'sudoku';

export type PagerStatus = 'received' | 'preparing' | 'ready' | 'done';

