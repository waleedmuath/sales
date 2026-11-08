import { randomUUID } from 'node:crypto';
import { HttpError, isObject } from '../lib/http.js';
import { FEEDBACK_TAGS, tagId } from './vocab.js';

/*
  Anonymous feedback from the guest page. Nothing that identifies the guest is asked for or kept: no name, phone,
  address or device. The table number is kept because it says where in the café a note came from, not who wrote it.
*/
const KEEP = 5000;
const SEEN_IDS = 500;

export const initialFeedback = () => ({ items: [], seen: [] });

const control = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>]/g;

/** Checks one note from a phone; returns a clean record or throws a 400. */
export function sanitizeNote(input) {
  if (!isObject(input)) throw new HttpError(400, 'invalid note');
  const rating = Number.isInteger(input.rating) ? input.rating : 0;
  if (rating < 0 || rating > 5) throw new HttpError(400, 'rating must be 0 to 5');
  const text = String(input.text ?? '').replace(control, '').trim().slice(0, 400);
  if (rating === 0 && text.length < 3) throw new HttpError(400, 'a rating or a few words are required');
  const rawTags = Array.isArray(input.tags) ? input.tags.slice(0, FEEDBACK_TAGS.length) : [];
  const tags = [...new Set(rawTags.filter(t => typeof t === 'string' && t.length <= 40).map(t => tagId(t) ?? t.replace(control, '').trim()).filter(Boolean))];
  const table = String(input.table ?? '').replace(/\D/g, '').slice(0, 3);
  const lang = input.lang === 'ar' ? 'ar' : 'en';
  const clientId = typeof input.clientId === 'string' && /^[\w-]{8,64}$/.test(input.clientId) ? input.clientId : '';
  return { rating, tags, text, table, lang, clientId };
}

export function createFeedback({ store, stats, now = () => Date.now() }) {
  return {
    /** Stores a note. A phone that retries the same note (same clientId) is told it worked without a duplicate. */
    async add(input) {
      const note = sanitizeNote(input);
      return store.update(data => {
        if (note.clientId && data.seen.includes(note.clientId)) return { id: null, duplicate: true };
        const record = { id: randomUUID(), at: now(), rating: note.rating, tags: note.tags, text: note.text, table: note.table, lang: note.lang, read: false };
        data.items.unshift(record);
        data.items.length = Math.min(data.items.length, KEEP);
        if (note.clientId) { data.seen.push(note.clientId); data.seen = data.seen.slice(-SEEN_IDS); }
        return { id: record.id, duplicate: false };
      }).then(async out => { if (!out.duplicate) await stats.bump('feedback'); return out; });
    },

    list({ unread = false, rating = 0, limit = 30, before = 0 } = {}) {
      let items = store.data.items;
      if (unread) items = items.filter(i => !i.read);
      if (rating) items = items.filter(i => i.rating === rating);
      if (before) items = items.filter(i => i.at < before);
      const page = items.slice(0, Math.min(limit, 100));
      return { items: page, next: items.length > page.length ? page[page.length - 1].at : null };
    },

    summary() {
      const items = store.data.items;
      const rated = items.filter(i => i.rating > 0);
      const distribution = [0, 0, 0, 0, 0];
      const tags = {};
      let sum = 0;
      for (const i of rated) { distribution[i.rating - 1] += 1; sum += i.rating; }
      for (const i of items) for (const t of i.tags) tags[t] = (tags[t] || 0) + 1;
      const week = now() - 7 * 24 * 3600 * 1000;
      return {
        total: items.length,
        unread: items.filter(i => !i.read).length,
        rated: rated.length,
        average: rated.length ? Math.round((sum / rated.length) * 100) / 100 : null,
        distribution,
        tags,
        lastWeek: items.filter(i => i.at >= week).length
      };
    },

    setRead(id, read) {
      return store.update(data => {
        const item = data.items.find(i => i.id === id);
        if (!item) throw new HttpError(404, 'unknown note');
        item.read = !!read;
        return item;
      });
    },

    markAllRead() {
      return store.update(data => {
        let n = 0;
        for (const i of data.items) if (!i.read) { i.read = true; n += 1; }
        return { updated: n };
      });
    },

    remove(id) {
      return store.update(data => {
        const at = data.items.findIndex(i => i.id === id);
        if (at < 0) throw new HttpError(404, 'unknown note');
        data.items.splice(at, 1);
        return { ok: true };
      });
    }
  };
}
