import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Customer, LoyaltyCard } from '@shared/customers/types.ts';
import type { MenuResponse } from '@shared/menu/types.ts';
import { seedMenu } from '@shared/menu/seed.ts';
import type { SystemOrder } from '@shared/orders/types.ts';
import { isOpen } from '@shared/orders/types.ts';
import type { LineChoice } from '@shared/menu/logic.ts';
import type { PairModel } from '@shared/menu/suggest.ts';
import { CART_KEY, PREVIEW, setBrand } from '../constants/cafe';
import { DEFAULT_BRAND, sanitizeBrand, type Brand } from '@shared/brand/types.ts';
import { bootBrand } from '@shared/brand/boot.ts';
import { api, ApiError, getToken, setToken } from '../services/api';
import { storage } from '../services/storage';
import type { UserProfile } from '../types';
import type { TableBill } from '@shared/bills/logic.ts';

/*
  Everything the guest's app knows from the Backend: the branch and table it was opened at (an NFC
  sticker or QR code opens /?b=<branch>&t=<table>), the menu, the guest's account and loyalty card,
  their orders, and the order they are putting together.
*/

export interface PublicBranch { id: string; ar: string; en: string; address: string | null; phone: string | null; lat: number | null; lng: number | null; wifi: { ssid: string; password: string } | null; mode: string }
export interface PublicConfig {
  branch: PublicBranch | null;
  branches: PublicBranch[];
  tables: { id: string; seats: number }[];
  settings: { currency: string; taxRate: number; openHour: number; closeHour: number; tz: string; cliqAlias?: string };
  brand: Brand;
  /** `locate`: this branch wants the phone's position before a table opens */
  presence: { locate: boolean; radius: number; minutes: number };
  sms: boolean;
  wallet: { apple: boolean; google: boolean };
}
export type ActiveOrder = SystemOrder & { eta: number | null };
export interface WalletLinks { apple: string | null; google: string | null }

/**
 * Whether this phone may order from its table now:
 *   unknown    not asked yet            ok        a table session is open
 *   locate     the position is needed   far       too far from the café
 *   empty      a camera sees nobody there   ended  the table was closed, scan again
 *   blocked    the café stopped this account    login  not signed in
 *   wait       the first phone at the table: the waiter lets it in
 *   refused    the guests at the table said this phone's order was not theirs
 */
export type Presence = 'unknown' | 'ok' | 'login' | 'locate' | 'far' | 'empty' | 'ended' | 'closed' | 'blocked' | 'offline' | 'wait' | 'refused';

/** A new phone's order the guests at this table are asked about ("is this yours?"). */
export interface TableAsk { id: string; no: number; ts: number; total: number; name: string; lines: { id: string; qty: number; size?: string }[] }

const here = (): Promise<{ lat: number; lng: number; acc: number } | null> =>
  new Promise(resolve => {
    if (!('geolocation' in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 }
    );
  });

const params = () => new URLSearchParams(window.location.search);
const SCANNED_KEY = 'marouf.scanned';

const DEFAULT_MENU: MenuResponse = {
  ...seedMenu(),
  rev: 1,
  soldOut: [],
  retired: [],
  ingredients: []
};

const DEFAULT_CONFIG: PublicConfig = {
  branch: {
    id: 'test',
    ar: 'فرع التجربة',
    en: 'Test branch',
    address: 'شارع مكة، عمان',
    phone: '+962 6 000 0000',
    lat: null,
    lng: null,
    wifi: { ssid: DEFAULT_BRAND.wifiSsid, password: DEFAULT_BRAND.wifiPassword },
    mode: 'open'
  },
  branches: [
    {
      id: 'test',
      ar: 'فرع التجربة',
      en: 'Test branch',
      address: 'شارع مكة، عمان',
      phone: '+962 6 000 0000',
      lat: null,
      lng: null,
      wifi: { ssid: DEFAULT_BRAND.wifiSsid, password: DEFAULT_BRAND.wifiPassword },
      mode: 'open'
    }
  ],
  tables: Array.from({ length: 10 }, (_, i) => ({ id: String(i + 1).padStart(2, '0'), seats: i < 4 ? 2 : i < 8 ? 4 : 6 })),
  settings: { currency: 'JOD', taxRate: 0.16, openHour: 7, closeHour: 24, tz: 'Asia/Amman' },
  // the brand baked into this venue's build (or the platform's), never another venue's name
  brand: bootBrand(),
  presence: { locate: false, radius: 100, minutes: 120 },
  sms: true,
  wallet: { apple: false, google: false }
};

const toProfile = (c: Customer | null): UserProfile => ({
  name: c?.name ?? '', phone: c?.phone ?? '', birthday: c?.birthday ?? '', allergies: c?.allergies ?? [], severe: c?.severe ?? [], diets: c?.diets ?? [], dislikes: c?.dislikes ?? [], note: c?.note ?? '',
  filter: c?.filter ?? 'warn', milk: c?.milk ?? 'whole', sweet: c?.sweet ?? 'regular', marketing: c?.marketing ?? false
});

export function useServer(lang: 'ar' | 'en') {
  const [config, setConfig] = useState<PublicConfig | null>(() => DEFAULT_CONFIG);
  const [configError, setConfigError] = useState(false);
  const [menu, setMenu] = useState<MenuResponse | null>(() => DEFAULT_MENU);
  const [pairs, setPairs] = useState<PairModel | null>(null);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [card, setCard] = useState<LoyaltyCard | null>(null);
  const [wallet, setWallet] = useState<WalletLinks>({ apple: null, google: null });
  const [signedIn, setSignedIn] = useState(() => !!getToken());
  const [orders, setOrders] = useState<ActiveOrder[]>([]);
  const [toRate, setToRate] = useState<SystemOrder | null>(null);
  const [history, setHistory] = useState<SystemOrder[]>([]);
  const [cart, setCartState] = useState<LineChoice[]>(() => storage.get<LineChoice[]>(CART_KEY, []));
  const [presence, setPresence] = useState<Presence>('unknown');
  const [away, setAway] = useState<number | null>(null);

  const tableNumber = useMemo(() => {
    const t = (params().get('t') ?? '').trim();
    return /^\d{2}$/.test(t) ? t : null;
  }, []);
  const branchId = config?.branch?.id ?? params().get('b');

  // the branch, its tables and the chain's settings
  useEffect(() => {
    let stop = false;
    const load = () => api<PublicConfig>(`/api/public/config${params().get('b') ? `?b=${encodeURIComponent(params().get('b')!)}` : ''}`)
      .then(c => { if (!stop) { setBrand(c.brand); if (c.brand) document.title = lang === 'ar' ? c.brand.nameAr : c.brand.nameEn; setConfig(c); setConfigError(false); } })
      .catch(() => { if (!stop) { setConfigError(true); setTimeout(load, 5000); } });
    load();
    return () => { stop = true; };
  }, []);

  // the owner's live preview: Admin → Appearance sends each change here before it is saved
  useEffect(() => {
    if (!PREVIEW) return;
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== location.origin || !e.data || e.data.type !== 'salas-brand') return;
      const b = sanitizeBrand(e.data.brand, DEFAULT_BRAND);
      setBrand(b);
      setConfig(c => (c ? { ...c, brand: b } : c));
    };
    window.addEventListener('message', onMsg);
    try { window.parent?.postMessage({ type: 'salas-preview-ready' }, location.origin); } catch { /* not framed */ }
    return () => window.removeEventListener('message', onMsg);
  }, []);

  // the menu, kept current (the owner may change it, the branch may run out of something)
  useEffect(() => {
    if (!config?.branch) return;
    let stop = false;
    const load = () => api<MenuResponse>(`/api/menu?b=${encodeURIComponent(config.branch!.id)}`).then(m => { if (!stop) setMenu(m); }).catch(() => { });
    load();
    const id = setInterval(load, 60_000);
    return () => { stop = true; clearInterval(id); };
  }, [config?.branch]);

  // what this branch's guests order together (counts only), for "goes well with your order"; without it the offers follow the menu
  const branchKey = config?.branch?.id;
  useEffect(() => {
    if (!branchKey) return;
    let stop = false;
    api<PairModel>(`/api/suggest?b=${encodeURIComponent(branchKey)}`).then(m => { if (!stop && m && typeof m.n === 'number') setPairs(m); }).catch(() => { });
    return () => { stop = true; };
  }, [branchKey]);

  // a guest who opened the app from a table's sticker is counted once per visit
  useEffect(() => {
    if (!config?.branch || !tableNumber) return;
    const key = `${config.branch.id}:${tableNumber}:${new Date().toDateString()}`;
    try { if (sessionStorage.getItem(SCANNED_KEY) === key) return; sessionStorage.setItem(SCANNED_KEY, key); } catch { /* counted anyway */ }
    void api('/api/scan', { body: { b: config.branch.id, t: tableNumber } }).catch(() => { });
  }, [config?.branch, tableNumber]);

  const loadMe = useCallback(async () => {
    if (!getToken()) { setSignedIn(false); setCustomer(null); setCard(null); return; }
    try {
      const me = await api<{ customer: Customer; card: LoyaltyCard; wallet: WalletLinks }>('/api/me');
      setCustomer(me.customer);
      setCard(me.card);
      setWallet(me.wallet);
      setSignedIn(true);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { setSignedIn(false); setCustomer(null); setCard(null); }
    }
  }, []);
  useEffect(() => { void loadMe(); }, [loadMe]);

  // the guest's open orders, and a finished one waiting for a rating
  const loadOrders = useCallback(async () => {
    if (!getToken()) return;
    try {
      const r = await api<{ orders: ActiveOrder[]; toRate: SystemOrder | null }>('/api/me/orders/active');
      setOrders(r.orders);
      setToRate(r.toRate);
    } catch { /* the next poll tries again */ }
  }, []);
  const hasOpen = orders.some(isOpen);
  useEffect(() => {
    if (!signedIn) { setOrders([]); return; }
    void loadOrders();
    // a locked phone or a hidden tab asks nothing (each ask is a paid request); it catches up when seen.
    // The wallet card's pager tells a guest whose phone is locked that the order is ready.
    const tick = () => { if (document.visibilityState !== 'hidden') void loadOrders(); };
    const id = setInterval(tick, hasOpen ? 5000 : 30_000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick); };
  }, [signedIn, hasOpen, loadOrders]);

  const loadHistory = useCallback(async () => {
    if (!getToken()) return;
    try { setHistory((await api<{ orders: SystemOrder[] }>('/api/me/orders')).orders); } catch { /* shown as empty */ }
  }, []);

  /* ---------- being at the table ---------- */

  /** Opens (or renews) this guest's session at their table, or at the counter without one. Returns where it stands. */
  const join = useCallback(async (): Promise<Presence> => {
    if (!getToken()) { setPresence('login'); return 'login'; }
    if (!config?.branch) return 'offline';
    const pos = config.presence.locate ? await here() : null;
    if (config.presence.locate && !pos) { setPresence('locate'); return 'locate'; }
    try {
      const r = await api<{ state?: string }>('/api/table/join', { body: { b: config.branch.id, t: tableNumber ?? 'counter', k: (params().get('k') ?? '').trim(), ...(pos ?? {}) } });
      setAway(null);
      // the first phone at a table waits for the waiter to let it in
      if (r.state === 'seat') { setPresence('wait'); return 'wait'; }
      setPresence('ok');
      return 'ok';
    } catch (e) {
      const err = e instanceof ApiError ? e : null;
      const why = String(err?.body.error ?? '');
      const p: Presence = why === 'too far' ? 'far' : why === 'location required' ? 'locate' : why === 'table empty' ? 'empty' : why === 'blocked' ? 'blocked' : why === 'table closed' || why === 'old link' ? 'closed' : why === 'refused by table' ? 'refused' : err?.status === 401 ? 'login' : 'offline';
      if (p === 'far') setAway(Number(err?.body.metres) || null);
      setPresence(p);
      return p;
    }
  }, [config, tableNumber]);

  const joinRef = useRef<(() => Promise<Presence>) | null>(null);
  joinRef.current = join;
  // coming back to the page renews an hour that ran out
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible' && getToken()) void joinRef.current?.(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);

  // opening the app from a sticker (or the counter) while signed in opens the table by itself
  const joined = useRef(false);
  useEffect(() => {
    if (!signedIn || !config?.branch || joined.current) return;
    joined.current = true;
    void join();
  }, [signedIn, config?.branch, join]);
  useEffect(() => { if (!signedIn) { joined.current = false; setPresence('unknown'); } }, [signedIn]);

  /** A server answer that means "no table session": remember it, so the app can say so. */
  const ended = useCallback((e: unknown) => {
    // the guest's hour ran out: renew it by itself on the same link; only a closed table stays 'ended'
    if (e instanceof ApiError && e.status === 403 && e.body.error === 'scan table') { setPresence('ended'); void joinRef.current?.(); }
    if (e instanceof ApiError && e.status === 403 && e.body.error === 'blocked') setPresence('blocked');
    if (e instanceof ApiError && e.status === 403 && e.body.error === 'wait waiter') setPresence('wait');
    if (e instanceof ApiError && e.status === 403 && e.body.error === 'refused by table') setPresence('refused');
  }, []);

  // waiting for the waiter: ask again every few seconds, so the page opens by itself once they let the phone in
  useEffect(() => {
    if (presence !== 'wait') return;
    const id = setInterval(() => { if (document.visibilityState !== 'hidden') void joinRef.current?.(); }, 5000);
    return () => clearInterval(id);
  }, [presence]);

  /* ---------- the table answers for a new phone ---------- */

  const [asks, setAsks] = useState<TableAsk[]>([]);
  const [waitingTable, setWaitingTable] = useState<string[]>([]);
  const loadAsks = useCallback(async () => {
    if (!config?.branch || !tableNumber || !getToken()) return;
    try {
      const r = await api<{ asks: TableAsk[]; mine: string[] }>(`/api/table/asks?b=${encodeURIComponent(config.branch.id)}&t=${tableNumber}`);
      setAsks(r.asks); setWaitingTable(r.mine);
    } catch (e) { ended(e); }
  }, [config?.branch, tableNumber, ended]);
  useEffect(() => {
    if (presence !== 'ok' || !tableNumber || !signedIn) { setAsks([]); setWaitingTable([]); return; }
    void loadAsks();
    const id = setInterval(() => { if (document.visibilityState !== 'hidden') void loadAsks(); }, 5000);
    return () => clearInterval(id);
  }, [presence, tableNumber, signedIn, loadAsks]);
  /** "yes, ours" or "not ours" for a new phone's order at this table. */
  const vouch = useCallback(async (order: string, yes: boolean) => {
    if (!config?.branch || !tableNumber) return;
    setAsks(a => a.filter(x => x.id !== order));
    try { await api('/api/table/vouch', { body: { b: config.branch.id, t: tableNumber, order, yes } }); } catch (e) { ended(e); }
    void loadAsks();
  }, [config?.branch, tableNumber, ended, loadAsks]);

  /* ---------- signing in with the phone ---------- */

  const requestCode = useCallback((phone: string) => api<{ phone: string; expiresIn: number }>('/api/auth/code', { body: { phone, lang } }), [lang]);

  const afterSignIn = useCallback(async (token: string) => {
    setToken(token);
    setSignedIn(true);
    await loadMe();
    await loadOrders();
  }, [loadMe, loadOrders]);

  /** Resolves 'in' when the phone belongs to a member, or the ticket a new guest signs up with. */
  const verifyCode = useCallback(async (phone: string, code: string): Promise<{ registered: true } | { registered: false; ticket: string }> => {
    const r = await api<{ token?: string; registered?: false; ticket?: string }>('/api/auth/verify', { body: { phone, code } });
    if (r.token) { await afterSignIn(r.token); return { registered: true }; }
    return { registered: false, ticket: r.ticket! };
  }, [afterSignIn]);

  const register = useCallback(async (phone: string, ticket: string, p: { name: string; birthday: string; allergies: string[]; marketing: boolean }) => {
    const r = await api<{ token: string }>('/api/auth/register', { body: { phone, ticket, ...p, lang } });
    await afterSignIn(r.token);
  }, [afterSignIn, lang]);

  /** Ordering with only a name: no SMS, no loyalty card, and the cashier accepts each order first. */
  const quickStart = useCallback(async (name: string) => {
    const r = await api<{ token: string }>('/api/auth/quick', { body: { name, lang } });
    await afterSignIn(r.token);
  }, [afterSignIn, lang]);

  const signOut = useCallback(async () => {
    await api('/api/auth/logout', { body: {} }).catch(() => { });
    setToken(null);
    setSignedIn(false);
    setCustomer(null);
    setCard(null);
    setOrders([]);
    setHistory([]);
  }, []);

  /** Deletes the guest's account on the Backend, then forgets the session here. */
  const deleteAccount = useCallback(async () => {
    await api('/api/me', { method: 'DELETE', body: { confirm: 'delete' } });
    await signOut();
  }, [signOut]);

  const saveProfile = useCallback(async (p: Partial<UserProfile>) => {
    const r = await api<{ customer: Customer; card: LoyaltyCard }>('/api/me', { method: 'PUT', body: p });
    setCustomer(r.customer);
    setCard(r.card);
  }, []);

  /* ---------- the order being put together, and sending it ---------- */

  const setCart = useCallback((next: LineChoice[] | ((c: LineChoice[]) => LineChoice[])) => {
    setCartState(prev => {
      const v = typeof next === 'function' ? next(prev) : next;
      storage.set(CART_KEY, v);
      return v;
    });
  }, []);

  const draftId = useRef<string | null>(null);
  useEffect(() => { draftId.current = null; }, [cart]);

  /** Sends the cart to the kitchen from this table (or the counter, to take away). */
  const placeOrder = useCallback(async (opts: { takeaway: boolean; note?: string; reward?: boolean }) => {
    if (!config?.branch) throw new ApiError(0, { error: 'no branch' });
    // kept across a failed send so a retry cannot create the order twice
    draftId.current ??= `g-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    let r: { order: SystemOrder; customer?: Customer };
    // the café checks the phone is still inside it with every order, not only when the table opened
    const pos = config.presence.locate ? await here() : null;
    if (config.presence.locate && !pos) { setPresence('locate'); throw new ApiError(403, { error: 'location required' }); }
    try {
      r = await api<{ order: SystemOrder; customer?: Customer }>('/api/me/orders', {
        body: { b: config.branch.id, id: draftId.current, table: opts.takeaway || !tableNumber ? 'counter' : tableNumber, lines: cart, note: opts.note, reward: opts.reward, ...(pos ?? {}) }
      });
    } catch (e) {
      const why = e instanceof ApiError && e.status === 403 ? String(e.body.error ?? '') : '';
      if (why === 'too far') { setAway(Number((e as ApiError).body.metres) || null); setPresence('far'); }
      else if (why === 'location required') setPresence('locate');
      else ended(e);
      throw e;
    }
    draftId.current = null;
    setCart([]);
    if (r.customer) { setCustomer(r.customer); void loadMe(); }
    void loadOrders();
    return r.order;
  }, [config?.branch, config?.presence.locate, tableNumber, cart, setCart, loadMe, loadOrders, ended]);

  const collected = useCallback(async (id: string) => {
    await api(`/api/me/orders/${encodeURIComponent(id)}/collected`, { body: {} });
    await loadOrders();
  }, [loadOrders]);

  const rate = useCallback(async (id: string, rating: number, tags: string[], text: string) => {
    await api(`/api/me/orders/${encodeURIComponent(id)}/review`, { body: { rating, tags, text } });
    setToRate(null);
  }, []);

  /** The table's quick buttons: the waiter, the bill, water, cutlery. */
  const requestService = useCallback(async (kind: 'waiter' | 'bill' | 'water' | 'cutlery') => {
    if (!config?.branch || !tableNumber) throw new ApiError(0, { error: 'no table' });
    try {
      return await api<{ already: boolean }>('/api/table/request', { body: { b: config.branch.id, t: tableNumber, kind } });
    } catch (e) { ended(e); throw e; }
  }, [config?.branch, tableNumber, ended]);

  /* ---------- the table's shared bill ---------- */

  const billPath = useCallback(() => {
    if (!config?.branch || !tableNumber) throw new ApiError(0, { error: 'no table' });
    return { b: config.branch.id, t: tableNumber };
  }, [config?.branch, tableNumber]);

  /** The table's bill: everyone's unpaid orders at this table, the split, and each share. */
  const loadBill = useCallback(async () => {
    const { b, t } = billPath();
    try {
      return await api<{ me: string; bill: TableBill }>(`/api/table/bill?b=${encodeURIComponent(b)}&t=${encodeURIComponent(t)}`);
    } catch (e) { ended(e); throw e; }
  }, [billPath, ended]);

  /** Changes the split ({mode} or {people}), claims an item ({claim}) or asks for the bill ({request: 'cash' | 'card'}). */
  const updateBill = useCallback(async (change: { mode?: string; people?: number; claim?: { unit: string; on: boolean }; request?: 'cash' | 'card' | 'room' | 'room' }) => {
    try {
      return await api<{ me: string; bill: TableBill }>('/api/table/bill', { body: { ...billPath(), ...change } });
    } catch (e) { ended(e); throw e; }
  }, [billPath, ended]);

  /** The guest changes their mind before the kitchen starts. */
  const cancelOrder = useCallback(async (id: string) => {
    await api(`/api/me/orders/${encodeURIComponent(id)}/cancel`, { body: {} });
    await loadOrders();
    void loadMe();
  }, [loadOrders, loadMe]);

  const sendFeedback = useCallback((rating: number, tags: string[], text: string) =>
    api('/api/feedback', { body: { b: config?.branch?.id, t: tableNumber, rating, tags, text } }), [config?.branch, tableNumber]);

  return {
    config, configError, menu, pairs, branchId, tableNumber,
    signedIn, customer, profile: toProfile(customer), card, wallet,
    orders, toRate, history, loadHistory,
    requestCode, verifyCode, register, quickStart, signOut, deleteAccount, saveProfile, signInWithToken: afterSignIn,
    cart, setCart, placeOrder, collected, cancelOrder, rate, requestService, sendFeedback, loadBill, updateBill,
    presence, away, join, asks, waitingTable, vouch, loadAsks
  };
}

export type Server = ReturnType<typeof useServer>;
