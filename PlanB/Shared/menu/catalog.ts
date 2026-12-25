import type { Named } from './types.ts'

/* The fixed lists the menu, the guest's profile and the screens choose from. */

export interface Allergen extends Named { id: string; /** short word for sentences ("contains {w}") */ wAr: string; wEn: string }

export const ALLERGENS: readonly Allergen[] = [
  { id: 'dairy', en: 'Milk & dairy', ar: 'الحليب ومشتقاته', wEn: 'dairy', wAr: 'الحليب' },
  { id: 'treenuts', en: 'Tree nuts', ar: 'المكسرات', wEn: 'tree nuts', wAr: 'المكسرات' },
  { id: 'peanuts', en: 'Peanuts', ar: 'الفول السوداني', wEn: 'peanuts', wAr: 'الفول السوداني' },
  { id: 'gluten', en: 'Gluten', ar: 'الغلوتين', wEn: 'gluten', wAr: 'الغلوتين' },
  { id: 'eggs', en: 'Eggs', ar: 'البيض', wEn: 'eggs', wAr: 'البيض' },
  { id: 'soy', en: 'Soy', ar: 'الصويا', wEn: 'soy', wAr: 'الصويا' },
  { id: 'sesame', en: 'Sesame', ar: 'السمسم', wEn: 'sesame', wAr: 'السمسم' }
]
export const ALLERGEN_IDS: readonly string[] = ALLERGENS.map(a => a.id)

export interface Diet extends Named { id: string }

/** Diets a guest can ask the menu to respect. An item suits a diet only when the owner marked it so. */
export const DIETS: readonly Diet[] = [
  { id: 'vegetarian', en: 'Vegetarian', ar: 'نباتي' },
  { id: 'vegan', en: 'Vegan', ar: 'نباتي صرف' },
  { id: 'halal', en: 'Halal only', ar: 'حلال فقط' }
]
export const DIET_IDS: readonly string[] = DIETS.map(d => d.id)

export const MILKS: readonly (Named & { id: string })[] = [
  { id: 'whole', en: 'Whole', ar: 'كامل الدسم' },
  { id: 'oat', en: 'Oat', ar: 'شوفان' },
  { id: 'almond', en: 'Almond', ar: 'لوز' },
  { id: 'lf', en: 'Lactose-free', ar: 'بدون لاكتوز' }
]
export const MILK_IDS: readonly string[] = MILKS.map(m => m.id)

/** Allergens each milk brings into a drink. */
export const MILK_ALLERGENS: Record<string, string[]> = { whole: ['dairy'], lf: ['dairy'], almond: ['treenuts'], oat: [] }

/** Allergens a milk may carry (oat drinks are often processed with wheat). */
export const MILK_MAY_CONTAIN: Record<string, string[]> = { oat: ['gluten'] }

/** The ingredient each milk is kept as in the stock. A recipe line `milk` takes the guest's choice. */
export const MILK_INGREDIENT: Record<string, string> = { whole: 'milk_whole', oat: 'milk_oat', almond: 'milk_almond', lf: 'milk_lf' }

export const SWEETS: readonly (Named & { id: string })[] = [
  { id: 'regular', en: 'Regular', ar: 'عادي' },
  { id: 'less', en: 'Less sweet', ar: 'سكر خفيف' },
  { id: 'none', en: 'No sugar', ar: 'بدون سكر' }
]
export const SWEET_IDS: readonly string[] = SWEETS.map(s => s.id)

export const label = (list: readonly (Named & { id: string })[], id: string | undefined, lang: 'ar' | 'en') => {
  const x = list.find(i => i.id === id)
  return x ? x[lang] : id ?? ''
}

/**
 * Ready kinds the owner can give a section to describe its items by, one tap each; the owner can add their own too.
 * The ids are fixed so a kind keeps its icon whatever the owner renames it to.
 */
export const DESC_PRESETS: readonly (Named & { id: string; icon: string })[] = [
  { id: 'veg', ar: 'خضار', en: 'Vegetables', icon: '🥬' },
  { id: 'fruit', ar: 'فواكه', en: 'Fruit', icon: '🍓' },
  { id: 'nuts', ar: 'مكسرات', en: 'Nuts', icon: '🥜' },
  { id: 'cheese', ar: 'أجبان', en: 'Cheese', icon: '🧀' },
  { id: 'meat', ar: 'لحوم ودجاج', en: 'Meat & chicken', icon: '🍗' },
  { id: 'sauce', ar: 'صوصات', en: 'Sauces', icon: '🥫' },
  { id: 'bread', ar: 'خبز وعجين', en: 'Bread & dough', icon: '🍞' },
  { id: 'spice', ar: 'بهارات وأعشاب', en: 'Spices & herbs', icon: '🌿' },
  { id: 'cream', ar: 'كريمة وشوكولاتة', en: 'Cream & chocolate', icon: '🍫' },
  { id: 'beans', ar: 'البن', en: 'Coffee beans', icon: '☕' },
  { id: 'milk', ar: 'الحليب', en: 'Milk', icon: '🥛' },
  { id: 'flavor', ar: 'النكهات', en: 'Flavours', icon: '✨' },
  { id: 'topping', ar: 'الإضافات', en: 'Toppings', icon: '➕' }
]

/** The icon of a kind: a ready kind's own, a dot for the owner's. */
export const descIcon = (id: string) => DESC_PRESETS.find(p => p.id === id)?.icon ?? '•'
