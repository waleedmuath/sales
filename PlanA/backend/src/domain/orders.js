import { randomUUID } from 'node:crypto';
import { HttpError, isObject } from '../lib/http.js';
import { dayKey } from './stats.js';

/*
  Orders. The cashier scans the guest's card, picks what the guest ordered, and one action does all of it:
    - the order joins the cashier's board (GET /api/orders) and the guest's own order history
    - the guest's card gets its loyalty stamp
    - the guest's pager starts following the order (received -> preparing -> ready -> done)
  "ready" is what rings the pager on the guest's phone.
*/
const KEEP = 3000;
const ACTIVE = ['received', 'preparing', 'ready'];
export const ORDER_STATUSES = [...ACTIVE, 'done'];
const PAGER_WINDOW_MS = 6 * 3600 * 1000;
const MAX_LINES = 30;
const MAX_QTY = 20;

export const initialOrders = () => ({ seq: 0, items: [] });

const tableOf = v => {
  const d = String(v ?? '').replace(/\D/g, '').slice(0, 3);
  return d ? d.padStart(2, '0') : '';
};

export function createOrders({ store, customers, menu, stats, timeZone, now = () => Date.now() }) {
  const all = () => store.data.items;
  const need = id => {
    const o = all().find(x => x.id === id);
    if (!o) throw new HttpError(404, 'unknown order');
    return o;
  };

  /** The menu lines for what the cashier picked, as they were when ordered (names and prices are copied). */
  function resolveLines(input) {
    if (!Array.isArray(input) || !input.length) throw new HttpError(400, 'pick at least one item');
    if (input.length > MAX_LINES) throw new HttpError(400, 'too many lines');
    const index = new Map();
    for (const c of menu.get().categories) for (const it of c.items) index.set(it.id, it);
    const merged = new Map();
    for (const line of input) {
      if (!isObject(line)) throw new HttpError(400, 'invalid item');
      const q = line.q;
      if (!Number.isInteger(q) || q < 1 || q > MAX_QTY) throw new HttpError(400, `quantity must be 1 to ${MAX_QTY}`);
      const it = index.get(line.id);
      if (!it) throw new HttpError(400, `unknown item: ${String(line.id).slice(0, 40)}`);
      if (it.available === false) throw new HttpError(409, `${it.ar} is sold out`, { code: 'sold-out', item: it.id });
      merged.set(it.id, (merged.get(it.id) || 0) + q);
    }
    return [...merged].map(([id, q]) => {
      const it = index.get(id);
      return { id, ar: it.ar, en: it.en, price: it.price, q, al: it.al };
    });
  }

  const publicLine = l => ({ ar: l.ar, en: l.en, price: l.price, q: l.q });

  return {
    ORDER_STATUSES,

    /** Takes the order, stamps the card, opens the pager. `requestId` makes a retried tap harmless. */
    async create({ member, table, items, note, requestId, by }) {
      const rid = String(requestId ?? '').slice(0, 64);
      if (rid) {
        const again = all().find(o => o.requestId === rid);
        if (again) return { order: again, customer: customers.get(again.member), replayed: true };
      }
      const lines = resolveLines(items);
      const customer = customers.get(member); // 404 for a card nobody scanned
      const total = Math.round(lines.reduce((s, l) => s + l.price * l.q, 0) * 100) / 100;
      const id = randomUUID();
      const bought = await customers.purchase(member, {
        amount: total, note: String(note ?? '').slice(0, 80) || undefined, requestId: rid ? `o-${rid}` : undefined, force: true, by, orderId: id
      });
      const order = await store.update(data => {
        const day = dayKey(now(), timeZone());
        data.seq += 1;
        const dayNo = 1 + data.items.reduce((m, o) => (o.day === day ? Math.max(m, o.dayNo) : m), 0);
        const rec = {
          id, seq: data.seq, dayNo, day, at: now(), member, name: customer.name, table: tableOf(table),
          items: lines, total, note: String(note ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 80),
          status: 'received', statusAt: now(), entryId: bought.entry.id, requestId: rid, by
        };
        data.items.unshift(rec);
        data.items.length = Math.min(data.items.length, KEEP);
        return rec;
      });
      await stats.bump('orders');
      return { order, customer: bought.customer, rewardReached: bought.rewardReached, replayed: false };
    },

    /** The cashier's board. `active` = not yet handed over. */
    list({ active = true, member = '', limit = 50 } = {}) {
      let rows = all();
      if (active) rows = rows.filter(o => ACTIVE.includes(o.status));
      else rows = rows.filter(o => o.status !== 'cancelled');
      if (member) rows = rows.filter(o => o.member === member);
      return { orders: rows.slice(0, Math.min(limit, 200)) };
    },

    /** Moves an order along. Moving to "ready" is what rings the guest's pager (the guest's phone polls it). */
    async setStatus(id, status) {
      if (!ORDER_STATUSES.includes(status)) throw new HttpError(400, `status must be one of ${ORDER_STATUSES.join(', ')}`);
      const order = await store.update(() => {
        const o = need(id);
        if (o.status === 'cancelled') throw new HttpError(409, 'this order was cancelled');
        o.status = status;
        o.statusAt = now();
        return o;
      });
      if (status === 'ready') await stats.bump('ready');
      return order;
    },

    /** Cancels an order made by mistake and takes its stamp back (only while it is the card's latest entry). */
    async cancel(id) {
      const o = need(id);
      if (o.status === 'cancelled') return o;
      await customers.undo(o.member, o.entryId);
      return store.update(() => {
        o.status = 'cancelled';
        o.statusAt = now();
        return o;
      });
    },

    /** What a guest's pager shows: the newest open order of this card (or, without a card, of this table). */
    pagerFor({ member = '', table = '' } = {}) {
      const t = tableOf(table);
      const cutoff = now() - PAGER_WINDOW_MS;
      const open = all().find(o => ACTIVE.includes(o.status) && o.at >= cutoff && (member ? o.member === member : t && o.table === t));
      return open ? { status: open.status, no: open.seq, dayNo: open.dayNo } : { status: null, no: 0 };
    },

    /** The guest says they picked it up. Only the owner of the order (by card) may do this. */
    async collect({ member, no }) {
      const o = all().find(x => x.seq === no && x.member === member);
      if (!o || o.status === 'cancelled' || o.status === 'done') return false;
      await store.update(() => { o.status = 'done'; o.statusAt = now(); });
      return true;
    },

    /** The guest's own history, newest first, without staff details. */
    historyFor(member, limit = 12) {
      return all().filter(o => o.member === member && o.status !== 'cancelled').slice(0, limit)
        .map(o => ({ at: o.at, no: o.dayNo, lines: o.items.map(publicLine), total: o.total, status: o.status }));
    },

    activeCount: () => all().filter(o => ACTIVE.includes(o.status)).length
  };
}
