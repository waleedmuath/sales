import { HttpError } from '../lib/http.js';
import { randomBytes } from 'node:crypto';
import { dayKey } from './stats.js';
import { MEMBER_RE } from './card.js';

/*
  Loyalty customers. A customer is created the first time the cashier scans their card and is identified by the
  member code on it. Each purchase adds a stamp; a full card (stamps >= goal) is worth one free drink.
*/
const HISTORY_MAX = 80;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // same as the guest page: no 0/O, 1/I
const UNDO_WINDOW_MS = 10 * 60 * 1000;
const DUPLICATE_WINDOW_MS = 20 * 1000;

export const initialCustomers = () => ({ members: {} });

/** "079 123 4567", "+962 79 123 4567" and "00962791234567" all become "962791234567"; null when it is not a phone number. */
export function normalizePhone(value) {
  let d = String(value ?? '').replace(/[\s().-]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  if (!/^\d+$/.test(d)) return null;
  if (d.startsWith('00')) d = d.slice(2);
  else if (/^0\d{9}$/.test(d)) d = `962${d.slice(1)}`; // Jordan: 07X XXX XXXX
  return d.length >= 8 && d.length <= 15 ? d : null;
}

const newMember = () => Array.from(randomBytes(8), b => ALPHABET[b % ALPHABET.length]).join('');

const money = v => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 10000 ? Math.round(n * 100) / 100 : null;
};
const shortText = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, max);

export function createCustomers({ store, stats, goal, welcome = () => 0, timeZone, now = () => Date.now() }) {
  const members = () => store.data.members;
  const find = member => members()[member] || null;
  const need = member => {
    const c = find(member);
    if (!c) throw new HttpError(404, 'unknown member');
    return c;
  };

  function birthday(c) {
    if (!c.birthday) return null;
    const today = dayKey(now(), timeZone()).slice(5);
    const month = today.slice(0, 2);
    return { date: c.birthday, today: c.birthday.slice(5) === today, thisMonth: c.birthday.slice(5, 7) === month };
  }

  /** The customer as the staff app shows them. */
  function view(c, { history = 12 } = {}) {
    const g = goal();
    return {
      member: c.member,
      name: c.name || '',
      phone: c.phone || '',
      birthday: birthday(c),
      allergies: c.allergies || [],
      milk: c.milk || '',
      sweet: c.sweet || '',
      stamps: c.stamps,
      goal: g,
      rewards: Math.floor(c.stamps / g),
      points: c.points,
      redeemed: c.redeemed,
      createdAt: c.createdAt,
      lastSeenAt: c.lastSeenAt,
      lastPurchaseAt: c.lastPurchaseAt || null,
      history: c.history.slice(0, history)
    };
  }

  /** A new card starts with the welcome stamps (config/cafe.json), recorded as the first entry. */
  const blank = (member, phone = '') => {
    const c = {
      member, name: '', phone, birthday: '', allergies: [], milk: '', sweet: '',
      stamps: welcome(), points: 0, redeemed: 0, createdAt: now(), lastSeenAt: now(), lastPurchaseAt: 0, history: []
    };
    if (c.stamps > 0) c.history.push({ id: `w${now().toString(36)}`, at: now(), kind: 'welcome', stampsAfter: c.stamps });
    return c;
  };

  return {
    view,

    /** Public: what a guest's own phone may know about its card. Nothing but the stamp count. */
    card(member) {
      const c = find(String(member).toUpperCase());
      const g = goal();
      return c ? { known: true, stamps: c.stamps, goal: g, rewards: Math.floor(c.stamps / g) } : { known: false, stamps: 0, goal: g, rewards: 0 };
    },

    /**
     * Sign-in by phone number from the guest page. A known number gets its card back (whatever phone it is on);
     * a new number opens a card, on the member code this phone already shows when that is free.
     */
    async login(phoneInput, memberHint) {
      const phone = normalizePhone(phoneInput);
      if (!phone) throw new HttpError(400, 'invalid phone number', { code: 'bad-phone' });
      return store.update(() => {
        const all = Object.values(members());
        const mine = all.find(c => c.phone === phone);
        if (mine) { mine.lastSeenAt = now(); return { member: mine.member, created: false, ...this.card(mine.member) }; }
        const hint = String(memberHint || '').toUpperCase();
        let c = MEMBER_RE.test(hint) ? find(hint) : null;
        if (c && !c.phone) {
          c.phone = phone; // this phone's card already existed (a cashier scanned it): keep its stamps
          c.lastSeenAt = now();
          return { member: c.member, created: false, ...this.card(c.member) };
        }
        let member = MEMBER_RE.test(hint) && !c ? hint : newMember();
        while (find(member)) member = newMember();
        c = blank(member, phone);
        members()[member] = c;
        return { member, created: true, ...this.card(member) };
      });
    },

    byPhone: phone => Object.values(members()).find(c => c.phone === normalizePhone(phone)) || null,

    /** Registers a scan: creates the customer if new and refreshes what their card says about them. */
    scan(card) {
      return store.update(() => {
        let isNew = false;
        let c = find(card.member);
        if (!c) { c = blank(card.member); members()[card.member] = c; isNew = true; }
        if (card.name !== undefined) c.name = card.name;
        if (card.birthday !== undefined) c.birthday = card.birthday;
        if (card.allergies !== undefined) c.allergies = card.allergies;
        if (card.milk !== undefined) c.milk = card.milk;
        if (card.sweet !== undefined) c.sweet = card.sweet;
        c.lastSeenAt = now();
        return { customer: view(c), isNew };
      }).then(async out => { await stats.bump('scans'); return out; });
    },

    get(member) {
      return view(need(member), { history: HISTORY_MAX });
    },

    list({ q = '', limit = 50, offset = 0 } = {}) {
      const needle = String(q).trim().toLowerCase();
      let all = Object.values(members());
      if (needle) all = all.filter(c => c.member.toLowerCase().includes(needle) || c.name.toLowerCase().includes(needle));
      all.sort((a, b) => b.lastSeenAt - a.lastSeenAt);
      const page = all.slice(offset, offset + Math.min(limit, 200)).map(c => view(c, { history: 0 }));
      return { total: all.length, customers: page };
    },

    /** Adds a stamp. `requestId` makes a retry harmless; a second tap within 20 s needs `force`. */
    purchase(member, { amount, note, requestId, force, by, orderId } = {}) {
      return store.update(() => {
        const c = need(member);
        const rid = shortText(requestId, 64);
        if (rid) {
          const earlier = c.history.find(h => h.requestId === rid);
          if (earlier) return { customer: view(c), entry: earlier, replayed: true, rewardReached: false };
        }
        if (!force && c.lastPurchaseAt && now() - c.lastPurchaseAt < DUPLICATE_WINDOW_MS) {
          throw new HttpError(409, 'a purchase was just added for this member', { code: 'duplicate', lastPurchaseAt: c.lastPurchaseAt });
        }
        const before = c.stamps;
        c.stamps += 1;
        c.points += 1;
        c.lastPurchaseAt = c.lastSeenAt = now();
        const entry = { id: `${now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, at: now(), kind: 'purchase', stampsAfter: c.stamps };
        const a = money(amount);
        if (a !== null && amount !== '' && amount !== null) entry.amount = a;
        const n = shortText(note, 80);
        if (n) entry.note = n;
        if (rid) entry.requestId = rid;
        if (orderId) entry.orderId = orderId;
        if (by) entry.by = by;
        c.history.unshift(entry);
        c.history.length = Math.min(c.history.length, HISTORY_MAX);
        return { customer: view(c), entry, replayed: false, rewardReached: before < goal() && c.stamps >= goal() };
      }).then(async out => { if (!out.replayed) await stats.bump('purchases'); return out; });
    },

    /** Spends a full card on a free drink. */
    redeem(member, { by } = {}) {
      return store.update(() => {
        const c = need(member);
        const g = goal();
        if (c.stamps < g) throw new HttpError(409, 'the card is not full yet', { code: 'not-full', stamps: c.stamps, goal: g });
        c.stamps -= g;
        c.redeemed += 1;
        c.lastSeenAt = now();
        const entry = { id: `${now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, at: now(), kind: 'redeem', stampsAfter: c.stamps };
        if (by) entry.by = by;
        c.history.unshift(entry);
        c.history.length = Math.min(c.history.length, HISTORY_MAX);
        return { customer: view(c), entry };
      }).then(async out => { await stats.bump('redeems'); return out; });
    },

    /** Takes back the latest entry when it was made a moment ago (a tap on the wrong customer). */
    undo(member, entryId) {
      return store.update(() => {
        const c = need(member);
        const entry = c.history[0];
        if (!entry || entry.id !== entryId) throw new HttpError(409, 'only the latest entry can be undone', { code: 'not-latest' });
        if (now() - entry.at > UNDO_WINDOW_MS) throw new HttpError(409, 'too late to undo', { code: 'too-late' });
        if (entry.kind === 'purchase') {
          c.stamps = Math.max(0, c.stamps - 1);
          c.points = Math.max(0, c.points - 1);
        } else {
          c.stamps += goal();
          c.redeemed = Math.max(0, c.redeemed - 1);
        }
        c.history.shift();
        const lastBuy = c.history.find(h => h.kind === 'purchase');
        c.lastPurchaseAt = lastBuy ? lastBuy.at : 0;
        return { customer: view(c), kind: entry.kind };
      }).then(async out => { await stats.bump(out.kind === 'purchase' ? 'purchases' : 'redeems', -1); return out; });
    },

    /** Forgets a customer completely (a guest asked to be removed). */
    remove(member) {
      return store.update(() => {
        need(member);
        delete members()[member];
        return { ok: true };
      });
    },

    count: () => Object.keys(members()).length
  };
}
