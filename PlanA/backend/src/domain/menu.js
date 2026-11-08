import fs from 'node:fs';
import { HttpError, isObject } from '../lib/http.js';
import { ALLERGEN_IDS } from './vocab.js';

/*
  The café's menu: categories of items, each with Arabic and English names, a price, allergens and an
  availability flag ("sold out" items stay on the menu but are shown muted). It is served as it is to the guest
  page and replaced as a whole by the manager, with a revision number so two people cannot overwrite each other.
*/
const SLUG = /^[a-z0-9][a-z0-9-]{0,31}$/;
const MAX_CATEGORIES = 6;
const MAX_ITEMS = 60;

const fail = message => { throw new HttpError(400, message); };
function text(value, label, { min = 0, max }) {
  if (typeof value !== 'string') fail(`${label} must be text`);
  const s = value.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
  if (s.length < min) fail(`${label} is required`);
  if (s.length > max) fail(`${label} is longer than ${max} characters`);
  return s;
}

/** Checks a menu coming from the manager and returns a clean copy; throws a 400 naming the first problem. */
export function sanitizeMenu(input) {
  if (!isObject(input) || !Array.isArray(input.categories)) fail('categories are required');
  const cats = input.categories;
  if (cats.length < 1 || cats.length > MAX_CATEGORIES) fail(`the menu needs 1 to ${MAX_CATEGORIES} sections`);
  const catIds = new Set();
  const itemIds = new Set();
  return cats.map((c, ci) => {
    if (!isObject(c)) fail(`section ${ci + 1} is invalid`);
    if (!SLUG.test(c.id || '') || catIds.has(c.id)) fail(`section ${ci + 1} needs a unique id (a-z, 0-9, -)`);
    catIds.add(c.id);
    if (!Array.isArray(c.items) || c.items.length > MAX_ITEMS) fail(`section ${ci + 1} has too many items`);
    return {
      id: c.id,
      en: text(c.en, `section ${ci + 1} English name`, { min: 1, max: 40 }),
      ar: text(c.ar, `section ${ci + 1} Arabic name`, { min: 1, max: 40 }),
      items: c.items.map((it, ii) => {
        const where = `${c.id} item ${ii + 1}`;
        if (!isObject(it)) fail(`${where} is invalid`);
        if (!SLUG.test(it.id || '') || itemIds.has(it.id)) fail(`${where} needs a unique id (a-z, 0-9, -)`);
        itemIds.add(it.id);
        const price = Number(it.price);
        if (!Number.isFinite(price) || price < 0 || price > 999) fail(`${where} price must be between 0 and 999`);
        const al = Array.isArray(it.al) ? [...new Set(it.al)] : [];
        if (al.some(a => !ALLERGEN_IDS.includes(a))) fail(`${where} has an unknown allergen`);
        return {
          id: it.id,
          en: text(it.en, `${where} English name`, { min: 1, max: 60 }),
          ar: text(it.ar, `${where} Arabic name`, { min: 1, max: 60 }),
          dEn: text(it.dEn ?? '', `${where} English description`, { max: 120 }),
          dAr: text(it.dAr ?? '', `${where} Arabic description`, { max: 120 }),
          price: Math.round(price * 100) / 100,
          al,
          available: it.available !== false
        };
      })
    };
  });
}

export const initialMenu = seedFile => () => {
  const seed = JSON.parse(fs.readFileSync(seedFile, 'utf8'));
  return { rev: 1, updatedAt: Date.now(), categories: sanitizeMenu(seed) };
};

export function createMenu({ store, now = () => Date.now() }) {
  return {
    get: () => ({ rev: store.data.rev, updatedAt: store.data.updatedAt, categories: store.data.categories }),

    /** Replaces the whole menu. `rev` must be the revision the editor started from. */
    async save(rev, input) {
      const categories = sanitizeMenu(input);
      return store.update(data => {
        if (rev !== data.rev) throw new HttpError(409, 'the menu was changed by someone else', { code: 'stale', rev: data.rev });
        data.rev += 1;
        data.updatedAt = now();
        data.categories = categories;
        return { rev: data.rev, updatedAt: data.updatedAt, categories };
      });
    }
  };
}
