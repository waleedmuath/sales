import qrcode from 'qrcode-generator';
import { store } from '../lib/dom.js';
import { isAr, t } from '../lib/i18n.js';
import { sfx, toast } from '../lib/feel.js';
import { CAFE } from '../config.js';
import { layers } from '../ui/state.js';
import { renderProfile } from '../ui/profile-view.js';
import { api } from './api.js';

/*
  The loyalty card. The phone makes its own member code once and keeps it, and shows it as a QR code.
  The code carries the guest's own details (name, birthday, allergies, milk, sweetness), so the café
  learns them only when the guest chooses to show the card to the cashier:

    MC1;m=K7M2Q9XD;n=Omar%20Haddad;b=1990-05-12;a=treenuts,dairy;k=oat;s=less

  It is plain ASCII on purpose: a keyboard-style scanner types it, and anything else would come out
  wrong on another keyboard layout. The café's reader of this format is backend/src/domain/card.js.
*/
const MEMBER_KEY = 'marouf.member.v1';
// no 0/O or 1/I, which are easy to misread when a code has to be read aloud or typed
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MEMBER_RE = /^[A-Z0-9]{6,12}$/;
const REFRESH_MS = 15000;
const ACCOUNT_KEY = 'marouf.account.v1';

function makeMember() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => ALPHABET[b % ALPHABET.length]).join('');
}

/** This phone's member code, made on first use. */
export function memberId() {
  const saved = store.get(MEMBER_KEY, '');
  if (MEMBER_RE.test(saved)) return saved;
  const id = makeMember();
  store.set(MEMBER_KEY, id);
  return id;
}

/**
 * The guest's account: the phone number they signed in with. Signing in on another phone with the same number
 * brings the same card (stamps, orders) there. Without it the card still works, tied to this phone only.
 */
export const getAccount = () => {
  const a = store.get(ACCOUNT_KEY, null);
  return a && typeof a.phone === 'string' && a.phone ? a : null;
};

/** The guest's orders as the café recorded them; null until the café has answered (the sample list shows meanwhile). */
export const history = { list: null };

function adopt(data) {
  const goal = data.goal > 0 ? data.goal : CAFE.loyalty.goal;
  if (data.member !== CAFE.loyalty.member) {
    store.set(MEMBER_KEY, data.member);
    CAFE.loyalty.member = data.member;
    history.list = null;
  }
  CAFE.loyalty.goal = goal;
  CAFE.loyalty.stamps = Math.max(0, Math.min(data.stamps, goal));
  counted = true;
}

/** Step 1: asks the café to text a code to this number. Resolves { ok: true } or { ok: false, reason: 'phone' | 'busy' | 'sms' | 'network' }. */
export async function requestCode(phone) {
  const r = await api.requestCode(phone, isAr() ? 'ar' : 'en');
  if (r.ok) return { ok: true };
  return { ok: false, reason: r.status === 400 ? 'phone' : r.status === 429 ? 'busy' : r.status === 502 ? 'sms' : 'network' };
}

/**
 * Step 2: signs in with the number and the code it received.
 * Resolves { ok: true, created, stamps } or { ok: false, reason: 'code' | 'expired' | 'busy' | 'network' }.
 */
export async function signIn(phone, code) {
  const r = await api.login(phone, code, CAFE.loyalty.member);
  if (!r.ok) return { ok: false, reason: r.status === 400 || r.status === 403 ? 'code' : r.status === 410 ? 'expired' : r.status === 429 ? 'busy' : 'network' };
  store.set(ACCOUNT_KEY, { phone: String(phone).trim() });
  adopt(r.data);
  void refreshHistory();
  return { ok: true, created: !!r.data.created, stamps: CAFE.loyalty.stamps };
}

/** Signs out of this phone: the card on the café's side stays, and signing in again brings it back. */
export function signOut() {
  store.remove(ACCOUNT_KEY);
  store.remove(MEMBER_KEY);
  CAFE.loyalty.member = memberId();
  CAFE.loyalty.stamps = 0;
  history.list = null;
}

/** A stable number from the member code, for the stamps' random tilt. */
export function seedOf(member) {
  let h = 7;
  for (const ch of String(member)) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
  return Math.abs(h) || 7;
}

export function cardText(profile, member) {
  const parts = ['MC1', `m=${member}`];
  const name = String(profile.name || '').trim().slice(0, 60);
  if (name) parts.push(`n=${encodeURIComponent(name)}`);
  if (/^\d{4}-\d{2}-\d{2}$/.test(profile.birthday)) parts.push(`b=${profile.birthday}`);
  if (profile.allergies.length) parts.push(`a=${profile.allergies.join(',')}`);
  if (profile.milk) parts.push(`k=${profile.milk}`);
  if (profile.sweet) parts.push(`s=${profile.sweet}`);
  return parts.join(';');
}

export function qrSvg(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}

/**
 * Keeps the card's stamps in step with what the café counted. Until the café answers (or when it is not
 * reachable) the sample stamps stay. A stamp that arrives while the page is open is announced.
 */
let counted = false;
async function refreshStamps() {
  const card = await api.card(CAFE.loyalty.member);
  if (!card) return;
  if (!card.known && getAccount()) {
    // the café lost this card (a reset): opening it again needs a new code, so the guest is signed out and asked to sign in
    store.remove(ACCOUNT_KEY);
    if (layers.profile) renderProfile(true);
  }
  const goal = card.goal > 0 ? card.goal : CAFE.loyalty.goal;
  const next = card.known ? Math.max(0, Math.min(card.stamps, goal)) : 0;
  const was = CAFE.loyalty.stamps;
  if (next === was && goal === CAFE.loyalty.goal) { counted = true; return; }
  CAFE.loyalty.goal = goal;
  CAFE.loyalty.stamps = next;
  if (counted && next > was) { toast(t('stampAdded')); sfx.success(); }
  counted = true;
  if (layers.profile) renderProfile(true);
}

async function refreshHistory() {
  const list = await api.orders(CAFE.loyalty.member);
  if (!list) return;
  const changed = JSON.stringify(list) !== JSON.stringify(history.list);
  history.list = list;
  if (changed && layers.profile) renderProfile(true);
}

function refreshAll() {
  void refreshStamps();
  void refreshHistory();
}

export function startLoyaltySync() {
  refreshAll();
  setInterval(refreshAll, REFRESH_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshAll(); });
}
