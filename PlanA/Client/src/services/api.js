import { store } from '../lib/dom.js';

/*
  The link to the café server (PlanA/backend). The guest's phone reads the café's settings, menu, its own
  stamps and the status of the table's order from it, and sends back what happens at the table.

  The address comes from VITE_API_URL (set once in backend/config/.env). Left empty, requests go to the
  page's own origin, which is what the dev proxy and the production server both answer.

  Everything here is best effort: with no server reachable the page behaves exactly like the standalone
  preview, and feedback waits in an outbox on the phone until it can be delivered.
*/
const BASE = String(import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const TIMEOUT_MS = 6000;
const OUTBOX_KEY = 'marouf.outbox.v1';
const OUTBOX_MAX = 20;

async function request(path, { method = 'GET', body, keepalive = false } = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(BASE + path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      keepalive,
      signal: ctl.signal
    });
    if (!res.ok) return { ok: false, status: res.status, data: null };
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    return { ok: true, status: res.status, data };
  } catch (e) {
    return { ok: false, status: 0, data: null };
  } finally {
    clearTimeout(timer);
  }
}

const newId = () => {
  try { if (crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
};

let flushing = false;
async function flushOutbox() {
  if (flushing) return;
  flushing = true;
  try {
    let box = store.get(OUTBOX_KEY, []);
    if (!Array.isArray(box)) box = [];
    const keep = [];
    for (const note of box) {
      const r = await request('/api/feedback', { method: 'POST', body: note });
      // a 4xx means the server will never accept this note, so retrying only fills the outbox
      if (!r.ok && (r.status === 0 || r.status >= 500 || r.status === 429)) keep.push(note);
    }
    store.set(OUTBOX_KEY, keep);
  } finally {
    flushing = false;
  }
}

export const api = {
  /** Café settings (wifi, links, loyalty goal, pager timing), or null when the server cannot be reached. */
  async config() {
    const r = await request('/api/config');
    return r.ok ? r.data : null;
  },

  /** The café's current menu: { rev, categories }, or null. */
  async menu() {
    const r = await request('/api/menu');
    return r.ok && r.data && Array.isArray(r.data.categories) ? r.data : null;
  },

  /** This member's card as the café counted it: { known, stamps, goal }, or null when it cannot be reached. */
  async card(member) {
    const r = await request(`/api/loyalty/card?m=${encodeURIComponent(member)}`);
    return r.ok ? r.data : null;
  },

  /** Status of this guest's open order (by card, and by table as a fallback), or null when there is none. */
  async pager(member, table) {
    const r = await request(`/api/pager?m=${encodeURIComponent(member)}&table=${encodeURIComponent(table)}`);
    const d = r.ok ? r.data : null;
    return d && d.status && d.status !== 'done' ? { status: d.status, no: d.no || 0 } : null;
  },

  /** This guest's orders, newest first, or null when the café cannot be reached. */
  async orders(member) {
    const r = await request(`/api/loyalty/orders?m=${encodeURIComponent(member)}`);
    return r.ok && r.data && Array.isArray(r.data.orders) ? r.data.orders : null;
  },

  /** Step 1 of signing in: the café texts a six-digit code to the number. { ok, status }. */
  requestCode(phone, lang) {
    return request('/api/loyalty/code', { method: 'POST', body: { phone, lang } });
  },

  /** Step 2: the code proves the number. { ok, status, data } where data is { member, created, known, stamps, goal }. */
  login(phone, code, member) {
    return request('/api/loyalty/login', { method: 'POST', body: { phone, code, member } });
  },

  /** Tells the café something happened at the table: 'scan' (page opened) or 'collected' (order picked up). */
  event(type, payload) {
    void request('/api/events', { method: 'POST', body: { type, payload }, keepalive: true });
  },

  /** Anonymous feedback. Kept in an outbox and retried until the server takes it. */
  sendFeedback(note) {
    const box = store.get(OUTBOX_KEY, []);
    const next = (Array.isArray(box) ? box : []).concat({ ...note, clientId: newId() }).slice(-OUTBOX_MAX);
    store.set(OUTBOX_KEY, next);
    void flushOutbox();
  },

  flushOutbox
};

window.addEventListener('online', () => { void flushOutbox(); });
