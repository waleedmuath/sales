import { store } from '../lib/dom.js';
import { L, isAr, t } from '../lib/i18n.js';
import { CAFE } from '../config.js';

const PROFILE_KEY = 'marouf.profile.v2';
export const ALLERGENS = [
  { id: 'dairy', en: 'Milk & dairy', ar: 'الحليب ومشتقاته', wEn: 'dairy', wAr: 'الحليب' },
  { id: 'treenuts', en: 'Tree nuts', ar: 'المكسرات', wEn: 'tree nuts', wAr: 'المكسرات' },
  { id: 'peanuts', en: 'Peanuts', ar: 'الفول السوداني', wEn: 'peanuts', wAr: 'الفول السوداني' },
  { id: 'gluten', en: 'Gluten', ar: 'الغلوتين', wEn: 'gluten', wAr: 'الغلوتين' },
  { id: 'eggs', en: 'Eggs', ar: 'البيض', wEn: 'eggs', wAr: 'البيض' },
  { id: 'soy', en: 'Soy', ar: 'الصويا', wEn: 'soy', wAr: 'الصويا' },
  { id: 'sesame', en: 'Sesame', ar: 'السمسم', wEn: 'sesame', wAr: 'السمسم' }
];
export const MILKS = [{ id: 'whole', en: 'Whole', ar: 'كامل الدسم' }, { id: 'oat', en: 'Oat', ar: 'شوفان' }, { id: 'almond', en: 'Almond', ar: 'لوز' }, { id: 'lf', en: 'Lactose-free', ar: 'بدون لاكتوز' }];
export const SWEETS = [{ id: 'regular', en: 'Regular', ar: 'عادي' }, { id: 'less', en: 'Less sweet', ar: 'سكر خفيف' }, { id: 'none', en: 'No sugar', ar: 'بدون سكر' }];
export const DEFAULT_PROFILE = { name: null, phone: '', birthday: '', allergies: ['treenuts'], milk: 'oat', sweet: 'less' };
export const ITEM = {};
/** (Re)builds the id lookup after the menu changes, in place so every importer sees it. */
export function indexMenu() {
  Object.keys(ITEM).forEach(k => { delete ITEM[k]; });
  CAFE.menu.forEach(c => c.items.forEach(it => { ITEM[it.id] = it; }));
}
indexMenu();
export const ORDERS = [
  { ago: 0, h: 9, m: 14, items: [['spanish', 1], ['croissant', 1]] },
  { ago: 5, h: 16, m: 40, items: [['ipistachio', 1]] },
  { ago: 10, h: 11, m: 2, items: [['flat', 1], ['dates', 1]] },
  { ago: 17, h: 20, m: 25, items: [['turkish', 2], ['manaqish', 1]] }
];
function loadProfile() {
  const saved = store.get(PROFILE_KEY, {}) || {};
  const p = Object.assign({}, DEFAULT_PROFILE, saved);
  if (p.name != null && typeof p.name !== 'string') p.name = null;
  p.phone = typeof p.phone === 'string' ? p.phone : '';
  p.birthday = typeof p.birthday === 'string' ? p.birthday : '';
  p.allergies = Array.isArray(saved.allergies) ? saved.allergies.filter(id => ALLERGENS.some(a => a.id === id)) : DEFAULT_PROFILE.allergies.slice();
  if (!MILKS.some(m => m.id === p.milk)) p.milk = DEFAULT_PROFILE.milk;
  if (!SWEETS.some(s => s.id === p.sweet)) p.sweet = DEFAULT_PROFILE.sweet;
  return p;
}
export const profile = loadProfile();
export const saveProfile = () => store.set(PROFILE_KEY, profile);
export const displayName = () => (profile.name == null ? t('sampleName') : profile.name || t('guest'));
export function initials(n) {
  const w = String(n || '').trim().split(/\s+/).filter(Boolean);
  if (!w.length) return '?';
  if (/[؀-ۿ]/.test(w[0])) return w[0][0];
  return (w[0][0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase();
}
export const alName = id => L(ALLERGENS.find(a => a.id === id)) || id;
export const alWord = id => { const a = ALLERGENS.find(x => x.id === id); return a ? (isAr() ? a.wAr : a.wEn) : id; };
export const getBest = k => +(store.get('marouf.best.' + k, 0)) || 0;
export const setBest = (k, v) => store.set('marouf.best.' + k, v);
