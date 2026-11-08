/*
  The words the guest page, the cashier and the manager must agree on. Ids travel over the wire; the names are
  for display and are served to the staff app by GET /api/config, so there is a single list.
*/
export const ALLERGENS = [
  { id: 'dairy', en: 'Milk & dairy', ar: 'الحليب ومشتقاته' },
  { id: 'treenuts', en: 'Tree nuts', ar: 'المكسرات' },
  { id: 'peanuts', en: 'Peanuts', ar: 'الفول السوداني' },
  { id: 'gluten', en: 'Gluten', ar: 'الغلوتين' },
  { id: 'eggs', en: 'Eggs', ar: 'البيض' },
  { id: 'soy', en: 'Soy', ar: 'الصويا' },
  { id: 'sesame', en: 'Sesame', ar: 'السمسم' }
];
export const MILKS = [
  { id: 'whole', en: 'Whole', ar: 'كامل الدسم' },
  { id: 'oat', en: 'Oat', ar: 'شوفان' },
  { id: 'almond', en: 'Almond', ar: 'لوز' },
  { id: 'lf', en: 'Lactose-free', ar: 'بدون لاكتوز' }
];
export const SWEETS = [
  { id: 'regular', en: 'Regular', ar: 'عادي' },
  { id: 'less', en: 'Less sweet', ar: 'سكر خفيف' },
  { id: 'none', en: 'No sugar', ar: 'بدون سكر' }
];
/* the chips on the guest's feedback form, in both languages */
export const FEEDBACK_TAGS = [
  { id: 'coffee', en: 'Coffee', ar: 'القهوة' },
  { id: 'food', en: 'Food', ar: 'الأكل' },
  { id: 'service', en: 'Service', ar: 'الخدمة' },
  { id: 'music', en: 'Music', ar: 'الموسيقى' },
  { id: 'seating', en: 'Seating', ar: 'الجلسات' },
  { id: 'cleanliness', en: 'Cleanliness', ar: 'النظافة' },
  { id: 'wait', en: 'Wait time', ar: 'وقت الانتظار' }
];

export const ALLERGEN_IDS = ALLERGENS.map(a => a.id);
export const MILK_IDS = MILKS.map(m => m.id);
export const SWEET_IDS = SWEETS.map(s => s.id);
export const PAGER_STATUSES = ['received', 'preparing', 'ready', 'done'];

/** Maps what the guest's phone sent ("Coffee" or "القهوة") to a tag id; unknown text maps to null. */
export function tagId(label) {
  const s = String(label).trim().toLowerCase();
  const hit = FEEDBACK_TAGS.find(t => t.id === s || t.en.toLowerCase() === s || t.ar === label.trim());
  return hit ? hit.id : null;
}
