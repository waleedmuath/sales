import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useApp } from '../../hooks/useApp';
import { sfx } from '../../utils/sfx';
import { buzz } from '../../utils/helpers';
import { reduceMotion } from '../../utils/motion';
import { useBackLevels } from '../../utils/backStack';
import { storage } from '../../services/storage';
import type { SystemOrder } from '@shared/orders/types.ts';
import { COFFEE_ITEMS, loadMenu, TREAT_ITEMS } from '../menu/data';
import { allergyConflicts } from '@shared/menu/logic.ts';
import { addLine, bumpLine, viewCart } from '../menu/cart';
import { ALLERGENS, MILKS } from '../../constants/cafe';
import { ApiError } from '../../services/api';
import { flyHeroes, snapshotHeroes } from '../menu/hero';
import type { HeroSnap } from '../menu/hero';
import type { PagedWheel } from '../menu/wheel';
import {
  CheckoutPage,
  DetailsPage,
  HomePage,
  IconBag,
  IconCheckCircle,
  IconChevronLeft,
  IconClose,
  IconLayers,
  IconList,
  IconX,
  IntroPage,
  TreatsPage
} from '../menu/pages';
import { cafeHour, euro, habits, itemLabel, itemsOf, learnt, offersFor, setCurrency, treatStart, wheelStart } from '../menu/model';
import type { Offer } from '../menu/model';
import { unitPrice } from '@shared/menu/logic.ts';
import type { Kind, Size, Stage, View } from '../menu/model';

/* coffee-master's Navigator: a stack of pages that fade over each other (300 ms, 800 ms into the
   menu) while shared cups and names fly between them as Heroes. */
type RouteData =
  | { name: 'intro' }
  | { name: 'home' }
  | { name: 'details'; kind: Kind; index: number }
  | { name: 'treats'; coffee: number; start: number; pick: Offer | null; only: number[] | null }
  | { name: 'drinks'; from: number; start: number; only: number[] }
  | { name: 'checkout'; coffee: number | null; treat: number | null };
type Route = RouteData & { key: number };
type Receipt = { order: SystemOrder; date: string };

const RECEIPT_MS = 400;
const VIEW_KEY = 'marouf.menuView';
const INTRO_HOLD_MS = 280; // the intro shows for a beat while the menu grows in, then flows into the list by itself

/* DateTime.now() as the receipt prints it: 2026-10-30 14:05:09 */
function timestamp() {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

/** the small suggestion cards in the bag are off: the owner's suggestion page after an item is the way to offer */
const SHOW_CART_CARDS = false

export const MenuSheet: React.FC<{ closing?: boolean }> = ({ closing = false }) => {
  const { closeSheet, showToast, isAr, prefs, server, profile, signedIn, openSheet, tableNumber, t: tr, L } = useApp();
  const [ar, setAr] = useState(isAr);
  const [takeaway, setTakeaway] = useState(!tableNumber);
  const [sending, setSending] = useState(false);
  // "do you confirm the order?": the guest sees exactly what goes before it is sent
  const [confirming, setConfirming] = useState(false);
  const [useReward, setUseReward] = useState(false);
  // the menu for this visit: what this branch has, less what the guest asked to hide
  const [ready, setReady] = useState(() => {
    if (server.menu) {
      setCurrency(server.config?.settings.currency ?? 'JOD');
      loadMenu(server.menu, signedIn ? profile : null);
    }
    return COFFEE_ITEMS.length + TREAT_ITEMS.length > 0;
  });

  useEffect(() => {
    if (server.menu) {
      setCurrency(server.config?.settings.currency ?? 'JOD');
      const hidden = loadMenu(server.menu, signedIn ? profile : null);
      if (hidden && signedIn) setTimeout(() => showToast(tr('hiddenItems', { n: hidden })), 900);
      setReady(COFFEE_ITEMS.length + TREAT_ITEMS.length > 0);
    }
  }, [server.menu, server.config, signedIn, profile, showToast, tr]);
  const [stack, setStack] = useState<Route[]>([{ key: 0, name: 'intro' }]);
  const [stage, setStage] = useState<Stage | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [tab, setTab] = useState<Kind>('coffee');
  const [view, setView] = useState<View>(() => (storage.get<string>(VIEW_KEY, 'wheel') === 'list' ? 'list' : 'wheel'));

  const appRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const flightsRef = useRef<HTMLDivElement | null>(null);
  const receiptElRef = useRef<HTMLDivElement | null>(null);
  const backRef = useRef<() => void>(() => {});
  const stackRef = useRef(stack);
  const keyRef = useRef(1);
  const pages = useRef(new Map<number, HTMLDivElement>());
  const wheels = useRef(new Map<number, PagedWheel>());
  const sizes = useRef(new Map<number, Size>());
  const wheelAt = useRef<Record<Kind, number>>({ coffee: wheelStart('coffee'), treat: wheelStart('treat') }); // each tab's wheel comes back where it was left
  const tabRef = useRef(tab);
  const busy = useRef(false);
  const queuedBack = useRef(false);
  const receiptRef = useRef<Receipt | null>(null);
  const receiptTimer = useRef(0);
  const vibRef = useRef(prefs.vib);
  const pending = useRef<{ fromKey: number; toKey: number; duration: number; replace: boolean; snap: Map<string, HeroSnap> } | null>(null);

  useLayoutEffect(() => {
    vibRef.current = prefs.vib;
    receiptRef.current = receipt;
    tabRef.current = tab;
  });

  // the stage is measured, not assumed: fullscreen, rotation and the URL bar all resize it
  useLayoutEffect(() => {
    const app = appRef.current;
    const st = stageRef.current;
    if (!app || !st) return;
    const measure = () => {
      const W = st.clientWidth;
      const Hs = st.clientHeight;
      const H = app.clientHeight;
      if (!W || !Hs) return;
      setStage(prev => (prev && prev.W === W && prev.Hs === Hs && prev.H === H ? prev : { W, Hs, H }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(app);
    ro.observe(st);
    return () => ro.disconnect();
  }, []);

  /* while pages swap the stage ignores touches; a back press waits for the swap to end */
  const setBusy = useCallback((on: boolean) => {
    busy.current = on;
    stageRef.current?.classList.toggle('busy', on);
  }, []);

  const settle = useCallback(() => {
    setBusy(false);
    if (queuedBack.current) {
      queuedBack.current = false;
      backRef.current();
    }
  }, [setBusy]);

  const popTo = useCallback((index: number, duration = 300) => {
    const s = stackRef.current;
    const st = stageRef.current;
    const fl = flightsRef.current;
    if (busy.current || index < 0 || index >= s.length - 1 || !st || !fl) return;
    const topEl = pages.current.get(s[s.length - 1].key);
    const destEl = pages.current.get(s[index].key);
    if (!topEl || !destEl) return;
    setBusy(true);
    const d = reduceMotion() ? 0 : duration;
    destEl.style.visibility = 'visible';
    const clip = st.getBoundingClientRect();
    const from = snapshotHeroes(topEl, clip);
    const to = snapshotHeroes(destEl, clip);
    const fade = d ? topEl.animate([{ opacity: 1 }, { opacity: 0 }], { duration: d, easing: 'linear', fill: 'forwards' }).finished.catch(() => {}) : null;
    sfx.swap(true);
    buzz(5, vibRef.current);
    Promise.all([flyHeroes(fl, from, to, d), fade]).then(() => {
      stackRef.current = s.slice(0, index + 1);
      flushSync(() => setStack(stackRef.current));
      destEl.style.visibility = '';
      settle();
    });
  }, [setBusy, settle]);

  /* replace: the page underneath leaves the stack once covered (the intro is never gone back to) */
  const push = useCallback((data: RouteData, duration = 300, replace = false) => {
    const s = stackRef.current;
    const st = stageRef.current;
    if (busy.current || !st) return;
    const fromEl = pages.current.get(s[s.length - 1].key);
    if (!fromEl) return;
    setBusy(true);
    const key = keyRef.current++;
    pending.current = {
      fromKey: s[s.length - 1].key,
      toKey: key,
      duration: reduceMotion() ? 0 : duration,
      replace,
      snap: snapshotHeroes(fromEl, st.getBoundingClientRect())
    };
    stackRef.current = [...s, { ...data, key }];
    setStack(stackRef.current);
    if (!replace) {
      sfx.swap();
      buzz(6, vibRef.current);
    }
  }, [setBusy]);

  // the pushed page is in the DOM: fade it in over the old one while the heroes fly
  useLayoutEffect(() => {
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    const fromEl = pages.current.get(p.fromKey);
    const toEl = pages.current.get(p.toKey);
    const st = stageRef.current;
    const fl = flightsRef.current;
    if (!fromEl || !toEl || !st || !fl) {
      settle();
      return;
    }
    fromEl.style.visibility = 'visible';
    const to = snapshotHeroes(toEl, st.getBoundingClientRect());
    const fade = p.duration ? toEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: p.duration, easing: 'linear' }).finished.catch(() => {}) : null;
    Promise.all([flyHeroes(fl, p.snap, to, p.duration), fade]).then(() => {
      fromEl.style.visibility = '';
      if (p.replace) {
        stackRef.current = stackRef.current.filter(r => r.key !== p.fromKey);
        flushSync(() => setStack(stackRef.current));
      }
      settle();
    });
  }, [stack, settle]);

  /* ---------- receipt: slides up as a dialog over everything (showGeneralDialog) ---------- */
  const openReceipt = (order: SystemOrder) => {
    if (receiptRef.current) return;
    clearTimeout(receiptTimer.current);
    setReceipt({ order, date: timestamp() });
    sfx.success();
    buzz(10, vibRef.current);
  };

  const closeReceipt = useCallback((after?: () => void) => {
    receiptElRef.current?.classList.remove('in');
    clearTimeout(receiptTimer.current);
    receiptTimer.current = window.setTimeout(() => {
      setReceipt(null);
      after?.();
    }, reduceMotion() ? 0 : RECEIPT_MS);
  }, []);

  // mounted below the screen, then slid in
  useLayoutEffect(() => {
    const el = receiptElRef.current;
    if (!receipt || !el) return;
    el.getBoundingClientRect();
    el.classList.add('in');
  }, [receipt]);

  const back = useCallback(() => {
    if (receiptRef.current) {
      closeReceipt();
      return;
    }
    if (busy.current) {
      queuedBack.current = true;
      return;
    }
    const s = stackRef.current;
    if (s.length <= 1) closeSheet();
    else popTo(s.length - 2);
  }, [closeSheet, closeReceipt, popTo]);

  useLayoutEffect(() => {
    backRef.current = back;
  }, [back]);

  useEffect(() => () => clearTimeout(receiptTimer.current), []);

  const finishOrder = () => {
    showToast(ar ? 'وصل طلبك للمطبخ، تابعه من البيجر في ملفك ☕' : 'Your order is in the kitchen; follow it on the pager in your profile ☕');
    closeReceipt(() => {
      const homeAt = stackRef.current.findIndex(r => r.name === 'home');
      if (homeAt >= 0) popTo(homeAt);
    });
  };

  // the phone's back button walks back through the pages, then closes the menu (intro and home are one level)
  const levels = stack.filter(r => r.name !== 'intro').length || 1;
  useBackLevels(closing ? 0 : levels + (receipt ? 1 : 0), back);

  const enterHome = useCallback(() => {
    const s = stackRef.current;
    if (s[s.length - 1].name === 'intro') push({ name: 'home' }, 800, true);
  }, [push]);

  // no waiting on a tap: the menu opens straight into the list
  useEffect(() => {
    const id = window.setTimeout(enterHome, reduceMotion() ? 0 : INTRO_HOLD_MS);
    return () => clearTimeout(id);
  }, [enterHome]);

  const openItem = useCallback((kind: Kind, index: number) => push({ name: 'details', kind, index }), [push]);

  const changeTab = (k: Kind) => {
    if (k === tab || busy.current) return;
    setTab(k);
    sfx.swap(k === 'coffee');
    buzz(5, vibRef.current);
  };

  const toggleView = () => {
    if (busy.current) return;
    const next: View = view === 'wheel' ? 'list' : 'wheel';
    setView(next);
    storage.set(VIEW_KEY, next);
    sfx.tap();
    buzz(6, vibRef.current);
  };

  useEffect(() => {
    if (closing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        back();
        return;
      }
      if (busy.current || receiptRef.current) return;
      const top = stackRef.current[stackRef.current.length - 1];
      const wheel = wheels.current.get(top.key);
      if (wheel && (e.key === 'ArrowDown' || e.key === 'ArrowRight')) {
        e.preventDefault();
        wheel.step(1);
      } else if (wheel && (e.key === 'ArrowUp' || e.key === 'ArrowLeft')) {
        e.preventDefault();
        wheel.step(-1);
      } else if (top.name === 'home' && wheel && e.key === 'Enter') {
        e.preventDefault();
        openItem(tabRef.current, wheelAt.current[tabRef.current]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closing, back, openItem]);

  const registerWheel = (key: number) => (w: PagedWheel | null) => {
    if (w) wheels.current.set(key, w);
    else wheels.current.delete(key);
  };

  const words = {
    milk: (id: string) => L(MILKS.find(m => m.id === id)),
    ing: (id: string) => { const i = server.menu?.ingredients.find(x => x.id === id); return i ? (ar ? i.ar : i.en) : id; },
    allergen: (id: string) => L(ALLERGENS.find(a => a.id === id))
  };
  const cartView = viewCart(server.cart, server.menu, ar, profile.allergies, words);

  /* "goes well with your order": what this branch's guests take with what is in the cart (Shared/menu/suggest.ts) */
  const loadHistory = server.loadHistory;
  useEffect(() => { if (signedIn) void loadHistory(); }, [signedIn, loadHistory]);
  const mine = useMemo(() => (signedIn ? habits(server.history) : {}), [signedIn, server.history]);
  const hour = cafeHour(server.config?.settings.tz);
  const avoid = signedIn ? profile.allergies : [];
  const offersWith = (ids: string[], more: { limit: number; only?: Kind }) => offersFor(server.pairs, server.menu, ids, { hour, mine, allergies: avoid, ...more });
  /** why an item is offered, in the guest's words; nothing is claimed that the counts do not show */
  const whyOf = (o: Offer) => (o.reason === 'owner' && o.with
    ? (ar ? `يُقدَّم مع ${itemLabel(server.menu, o.with, true)}` : `Goes with ${itemLabel(server.menu, o.with, false)}`)
    : o.reason === 'pair' && o.with
    ? (ar ? `يُطلب كثيراً مع ${itemLabel(server.menu, o.with, true)}` : `Often with ${itemLabel(server.menu, o.with, false)}`)
    : o.reason === 'again' ? (ar ? 'من طلباتك المعتادة' : 'One of your usuals') : '');
  // at the checkout an offer must earn its place: something the counts tie to this cart or to this guest, or
  // else the kind the cart still lacks (food with drinks, a drink with food). A second coffee "because it sells" is noise.
  /** the food the owner put with this item's section, as places in TREAT_ITEMS */
  const sectionTreats = (id: string): number[] => {
    const cats = server.menu?.categories ?? [];
    const secs = cats.find(c => c.items.some(i => i.id === id))?.goesWith ?? [];
    return cats.filter(c => secs.includes(c.id)).flatMap(c => c.items.map(i => TREAT_ITEMS.findIndex(t => t.id === i.id))).filter(i => i >= 0);
  };
  const cartIds = cartView.valid.map(l => l.id);
  /** the drinks the owner put with the section of this item (places in COFFEE_ITEMS) */
  const sectionDrinks = (id: string): number[] => {
    const cats = server.menu?.categories ?? [];
    const secs = cats.find(c => c.items.some(i => i.id === id))?.goesWith ?? [];
    return cats.filter(c => secs.includes(c.id)).flatMap(c => c.items.map(i => COFFEE_ITEMS.findIndex(x => x.id === i.id))).filter(i => i >= 0);
  };
  const has = { coffee: COFFEE_ITEMS.some(c => cartIds.includes(c.id)), treat: TREAT_ITEMS.some(t => cartIds.includes(t.id)) };
  // the owner's own pairings come first: each section the owner put with a section in the cart (coffee → sweets,
  // food → juices) offers its first items the guest has not taken, one section after another
  const ownerOffers: Offer[] = [];
  {
    const cats = server.menu?.categories ?? [];
    const catOf = (id: string) => cats.find(c => c.items.some(i => i.id === id));
    const queues: { from: string; ids: string[]; with: string }[] = [];
    for (const id of cartIds) {
      for (const g of catOf(id)?.goesWith ?? []) {
        const sec = cats.find(c => c.id === g);
        if (sec && !queues.some(q => q.from === g)) queues.push({ from: g, ids: sec.items.map(i => i.id), with: id });
      }
    }
    for (let round = 0; ownerOffers.length < 3 && round < 8; round++) {
      let added = false;
      for (const q of queues) {
        if (ownerOffers.length >= 3) break;
        const g = q.ids.find(x => !cartIds.includes(x) && !ownerOffers.some(o => o.id === x) && (COFFEE_ITEMS.some(c => c.id === x) || TREAT_ITEMS.some(t => t.id === x)) &&
          !(avoid.length && allergyConflicts([...COFFEE_ITEMS, ...TREAT_ITEMS].find(i => i.id === x)!.item, {}, avoid).contains.length));
        if (!g) continue;
        q.ids = q.ids.filter(x => x !== g);
        const ci = COFFEE_ITEMS.findIndex(x => x.id === g);
        ownerOffers.push({ id: g, kind: ci >= 0 ? 'coffee' : 'treat', index: ci >= 0 ? ci : TREAT_ITEMS.findIndex(x => x.id === g), reason: 'owner', with: q.with });
        added = true;
      }
      if (!added) break;
    }
  }
  const learnt3 = cartIds.length ? offersWith(cartIds, { limit: 12 }).filter(o => o.reason !== 'usual' || !has[o.kind]) : [];
  const offers = [...ownerOffers, ...learnt3.filter(o => !ownerOffers.some(x => x.id === o.id))].slice(0, 3);
  const taxRate = server.config?.settings.taxRate ?? 0;
  const tax = Math.round(cartView.subtotal * taxRate * 10) / 1000;

  /** Asks "do you confirm the order?" first: only a signed-in guest at their table gets that far. */
  const checkout = async () => {
    if (sending || !cartView.lines.length) return;
    if (!signedIn) {
      showToast(ar ? 'سجّل برقم جوالك لإتمام الطلب، سلتك محفوظة' : 'Sign in with your phone to order; your cart is kept');
      openSheet('login', { from: 'menu' });
      return;
    }
    // not at the table (yet, or any more): confirm that first, and only then show the order to confirm
    if (server.presence !== 'ok') {
      setSending(true);
      const p = await server.join().finally(() => setSending(false));
      if (p !== 'ok') { showToast(tr(`pres_${p}`)); return; }
    }
    setConfirming(true);
  };

  /** Sends the cart: only a signed-in guest orders, so the order, the stamp and the pager are theirs. */
  const send = async () => {
    if (sending) return;
    setConfirming(false);
    setSending(true);
    try {
      openReceipt(await server.placeOrder({ takeaway, reward: useReward && (server.card?.rewards ?? 0) > 0 }));
      // the pager can ring even when the app is in the background
      try { if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission(); } catch { /* not offered */ }
    } catch (e) {
      const err = e instanceof ApiError ? e : null;
      // the visit ended under them (the check was paid, or the table was closed): say exactly why
      if (err?.status === 403 && err.body.error === 'scan table') {
        // the guest's hour ran out: on the same link of a still open table it renews by itself, and the order goes
        const p = await server.join();
        if (p !== 'ok') { showToast(tr(`pres_${p}`)); return; }
        try {
          openReceipt(await server.placeOrder({ takeaway, reward: useReward && (server.card?.rewards ?? 0) > 0 }));
        } catch { showToast(ar ? 'تعذّر الإرسال، حاول مرة أخرى' : 'Could not send, try again'); }
        return;
      }
      showToast(err?.status === 409 && err.body.error === 'sold out'
        ? (ar ? 'صنف في سلتك خلص للتو' : 'Something in your cart just ran out')
        : err?.status === 409 ? (ar ? 'المقهى لا يستقبل طلبات الآن' : 'The café is not taking orders right now')
        : err?.status === 403 && err.body.error === 'scan table' ? tr('pres_ended')
        : err?.status === 403 && err.body.error === 'blocked' ? tr('pres_blocked')
        : err?.status === 403 && err.body.error === 'wait waiter' ? tr('pres_wait')
        : err?.status === 403 && err.body.error === 'refused by table' ? tr('pres_refused')
        : err?.status === 403 && err.body.error === 'too far' ? tr('pres_far')
        : err?.status === 403 && err.body.error === 'location required' ? tr('pres_locate')
        : err?.status === 429 && err.body.error === 'unpaid orders' ? tr('unpaidMax')
        : err?.status === 402 ? (ar ? 'الطلب من الموبايل موقوف هسا. اطلب من الكاشير أو النادل' : 'Ordering from the phone is paused. Please order with the cashier or the waiter')
        : (ar ? 'تعذّر الإرسال، حاول مرة أخرى' : 'Could not send, try again'));
    } finally {
      setSending(false);
    }
  };

  /* the bag: from a drink or a sweet straight to the order, from the order to sending it */
  const handleBag = () => {
    if (busy.current) return;
    const top = stackRef.current[stackRef.current.length - 1];
    if (top.name === 'details') push({ name: 'checkout', coffee: top.kind === 'coffee' ? top.index : null, treat: top.kind === 'treat' ? top.index : null });
    else if (top.name === 'treats') push({ name: 'checkout', coffee: top.coffee, treat: null });
    else if (top.name === 'drinks') push({ name: 'checkout', coffee: null, treat: top.from });
    else if (top.name === 'checkout') void checkout();
    else push({ name: 'checkout', coffee: null, treat: null });
  };

  const renderPage = (r: Route) => {
    if (!stage) return null;
    switch (r.name) {
      case 'intro':
        return <IntroPage stage={stage} onEnter={enterHome} />;
      case 'home':
        return (
          <HomePage
            stage={stage}
            ar={ar}
            tab={tab}
            view={view}
            getStart={k => wheelAt.current[k]}
            onTab={changeTab}
            onIndex={i => { wheelAt.current[tabRef.current] = i; }}
            onOpen={openItem}
            register={registerWheel(r.key)}
          />
        );
      case 'details':
        return (
          <DetailsPage
            stage={stage}
            ar={ar}
            kind={r.kind}
            index={r.index}
            allergies={signedIn ? profile.allergies : []}
            dislikes={signedIn ? profile.dislikes : []}
            milk0={profile.milk || 'whole'}
            ingName={words.ing}
            allergenName={words.allergen}
            milks={MILKS.map(m => ({ id: m.id, label: L(m) }))}
            onSize={sz => sizes.current.set(r.key, sz)}
            onAdd={choice => {
              const item = (r.kind === 'coffee' ? COFFEE_ITEMS : TREAT_ITEMS)[r.index].item;
              server.setCart(c => addLine(c, item, choice));
              if (r.kind === 'coffee' && TREAT_ITEMS.length) {
                // the owner's sections that go with this drink come first, and alone; else what guests take with it
                const owner = sectionTreats(item.id);
                const best = offersWith([...server.cart.map(l => l.id), item.id], { limit: 1, only: 'treat' })[0] ?? null;
                const led = best && (best.reason !== 'usual' || learnt(server.pairs));
                if (owner.length) push({ name: 'treats', coffee: r.index, start: owner[0], pick: null, only: owner });
                else push({ name: 'treats', coffee: r.index, start: led ? best.index : treatStart(), pick: led && best.reason !== 'usual' ? best : null, only: null });
              }
              else if (r.kind === 'treat' && sectionDrinks(item.id).length) {
                // after a plate: the drinks the owner put with its section, as the page after a drink
                const drinks = sectionDrinks(item.id);
                push({ name: 'drinks', from: r.index, start: drinks[0], only: drinks });
              }
              else push({ name: 'checkout', coffee: r.kind === 'coffee' ? r.index : null, treat: r.kind === 'treat' ? r.index : null });
            }}
          />
        );
      case 'treats':
        return (
          <TreatsPage
            stage={stage}
            ar={ar}
            coffee={r.coffee}
            start={r.start}
            hint={r.pick ? { index: r.pick.index, text: whyOf(r.pick) } : null}
            register={registerWheel(r.key)}
            onPick={treat => { server.setCart(c => addLine(c, TREAT_ITEMS[treat].item, r.pick?.index === treat ? { sug: true } : {})); push({ name: 'checkout', coffee: r.coffee, treat }); }}
            onSkip={() => push({ name: 'checkout', coffee: r.coffee, treat: null })}
            only={r.only}
          />
        );
      case 'drinks':
        return (
          <TreatsPage
            stage={stage}
            ar={ar}
            kind="coffee"
            from={{ kind: 'treat', index: r.from }}
            coffee={0}
            start={r.start}
            hint={null}
            register={registerWheel(r.key)}
            only={r.only}
            onPick={drink => { server.setCart(c => addLine(c, COFFEE_ITEMS[drink].item, { milk: profile.milk || 'whole' })); push({ name: 'checkout', coffee: drink, treat: r.from }); }}
            onSkip={() => push({ name: 'checkout', coffee: null, treat: r.from })}
          />
        );
      case 'checkout':
        return (
          <CheckoutPage
            stage={stage}
            ar={ar}
            coffee={r.coffee}
            treat={r.treat}
            lines={cartView.lines}
            total={Math.round((cartView.subtotal + tax) * 1000) / 1000}
            tax={tax}
            table={tableNumber}
            takeaway={takeaway}
            onTakeaway={setTakeaway}
            onQty={(i, d) => server.setCart(() => bumpLine(cartView.valid, i, d))}
            busy={sending}
            reward={useReward}
            onReward={(server.card?.rewards ?? 0) > 0 ? setUseReward : undefined}
            offers={SHOW_CART_CARDS ? offers.map(o => {
              const it = itemsOf(o.kind)[o.index];
              return { key: o.id, name: ar ? it.nameAr : it.name, image: it.image, price: unitPrice(it.item, {}), why: whyOf(o) };
            }) : []}
            onOffer={i => {
              const o = offers[i];
              if (!o) return;
              server.setCart(c => addLine(c, itemsOf(o.kind)[o.index].item, { sug: true, milk: profile.milk || 'whole' }));
              sfx.tap();
              buzz(6, vibRef.current);
            }}
            onCheckout={() => { void checkout(); }}
          />
        );
    }
  };

  const topName = stack[stack.length - 1].name;
  const onHome = topName === 'home' || topName === 'intro';
  const rc = receipt;
  const rcOrder = rc?.order;
  const rcTax = rcOrder ? Math.round((rcOrder.total - rcOrder.subtotal + (rcOrder.discount ?? 0)) * 1000) / 1000 : 0;

  if (!ready) {
    return (
      <div className="cm-app cm-empty" ref={appRef} dir={ar ? 'rtl' : 'ltr'}>
        <p>{server.menu ? (ar ? 'لا يوجد ما يُعرض في المنيو الآن.' : 'There is nothing on the menu right now.') : (ar ? 'جارٍ تحميل المنيو…' : 'Loading the menu…')}</p>
        <button className="cm-btn" type="button" onClick={closeSheet}>{ar ? 'إغلاق' : 'Close'}</button>
      </div>
    );
  }

  return (
    <div className="cm-app" ref={appRef} dir="ltr" lang={ar ? 'ar' : 'en'}>
      <header className="cm-bar">
        <button className="cm-ib" type="button" onClick={back} aria-label={ar ? 'رجوع' : 'Back'}>
          <IconChevronLeft />
        </button>
        <div className="cm-bar-end">
          <button
            className={`cm-ib cm-view-btn${onHome ? '' : ' off'}`}
            type="button"
            onClick={toggleView}
            tabIndex={onHome ? 0 : -1}
            aria-hidden={!onHome}
            aria-label={view === 'wheel' ? (ar ? 'عرض كقائمة' : 'Show as a list') : (ar ? 'عرض العجلة' : 'Show the wheel')}
          >
            <span key={view} className="cm-view-ico">{view === 'wheel' ? <IconList /> : <IconLayers />}</span>
          </button>
          <button className="cm-lang" type="button" lang={ar ? 'en' : 'ar'} onClick={() => setAr(v => !v)}>
            {ar ? 'EN' : 'ع'}
          </button>
          <button className="cm-ib" type="button" onClick={handleBag} aria-label={ar ? 'السلة' : 'Bag'}>
            <IconBag />
          </button>
          <button className="cm-ib" type="button" onClick={closeSheet} aria-label={ar ? 'إغلاق المنيو' : 'Close menu'}>
            <IconX />
          </button>
        </div>
      </header>

      <div className="cm-stage" ref={stageRef}>
        {stack.map((r, i) => (
          <div
            key={r.key}
            className={`cm-page${i === stack.length - 1 ? ' top' : ''}`}
            ref={el => {
              if (el) pages.current.set(r.key, el);
              else pages.current.delete(r.key);
            }}
          >
            {renderPage(r)}
          </div>
        ))}
        <div className="cm-flights" ref={flightsRef} aria-hidden="true" />
      </div>

      {confirming && (
        <div className="tq" role="alertdialog" aria-modal="true" aria-labelledby="cf-h" onClick={e => { if (e.target === e.currentTarget) setConfirming(false); }}>
          <div className="tq-card">
            <p className="tq-kicker">{takeaway || !tableNumber ? (ar ? 'سفري' : 'Take away') : (ar ? `طاولة ${tableNumber}` : `Table ${tableNumber}`)}</p>
            <h2 id="cf-h" className="tq-h">{ar ? 'بتحبوا تأكدوا الطلب؟' : 'Confirm your order?'}</h2>
            <p className="tq-from">{ar ? 'هاد اللي رح ينبعت بالضبط:' : 'This is exactly what will be sent:'}</p>
            <ul className="tq-lines">
              {cartView.lines.map((l, i) => (
                <li key={i}>
                  <b dir="ltr">{l.qty}×</b>
                  <span dir="auto">{l.name}{l.mods.length ? <small>{l.mods.join(ar ? '، ' : ', ')}</small> : null}</span>
                </li>
              ))}
            </ul>
            {tax > 0 && <p className="tq-note">{ar ? 'الضريبة' : 'Tax'}: {euro(tax)}</p>}
            <p className="tq-total"><span>{ar ? 'المجموع' : 'Total'}</span><b dir="ltr">{euro(Math.round((cartView.subtotal + tax) * 1000) / 1000)}</b></p>
            <div className="tq-btns">
              <button type="button" className="tq-btn yes" disabled={sending} onClick={() => { void send(); }}>{ar ? 'أكّد وابعت' : 'Confirm and send'}</button>
              <button type="button" className="tq-btn no" onClick={() => setConfirming(false)}>{ar ? 'عدّل' : 'Edit'}</button>
            </div>
          </div>
        </div>
      )}

      {rc && (
        <div className="cm-rc" ref={receiptElRef} role="dialog" aria-modal="true" aria-label={ar ? 'الفاتورة' : 'Receipt'}>
          <div className="cm-rc-barrier" />
          <div className="cm-rc-screen">
            <div className="cm-rc-inner">
              <div className="cm-rc-head">
                <span>{ar ? 'الفاتورة' : 'Receipt'}</span>
                <button className="cm-ib cm-ib-light" type="button" onClick={() => closeReceipt()} aria-label={ar ? 'إغلاق' : 'Close'}>
                  <IconClose />
                </button>
              </div>
              <div className="cm-rc-card">
                <div className="cm-rc-ok"><IconCheckCircle /></div>
                <h2 className="cm-rc-title">{ar ? 'وصل طلبك!' : 'Order sent!'}</h2>
                <p className="cm-rc-sub">{ar ? 'شكراً لطلبك' : 'Thank you for your purchase'}</p>
                <hr />
                <h3 className="cm-rc-h">{ar ? `طلب رقم ${rcOrder?.no ?? ''}` : `Order #${rcOrder?.no ?? ''}`}</h3>
                {rcOrder?.lines.map((l, i) => (
                  <div key={i} className="cm-rc-item">
                    <span dir="auto">{itemLabel(server.menu, l.id, ar)}{l.qty > 1 ? ` ×${l.qty}` : ''}{l.size && l.size !== 'M' ? ` (${l.size})` : ''}</span>
                    <b>{euro(l.price * l.qty)}</b>
                  </div>
                ))}
                <hr />
                <div className="cm-rc-row"><span>{ar ? 'المجموع الفرعي' : 'Subtotal'}</span><b>{euro(rcOrder?.subtotal ?? 0)}</b></div>
                {rcOrder?.discount ? <div className="cm-rc-row"><span>{ar ? 'مكافأة الولاء' : 'Loyalty reward'}</span><b>−{euro(rcOrder.discount)}</b></div> : null}
                {rcTax > 0 && <div className="cm-rc-row"><span>{ar ? 'الضريبة' : 'Tax'}</span><b>{euro(rcTax)}</b></div>}
                <hr />
                <div className="cm-rc-row cm-rc-total"><span>{ar ? 'الإجمالي' : 'Total'}</span><b>{euro(rcOrder?.total ?? 0)}</b></div>
                {rcOrder?.vouch === 'ask' && <p className="cm-rc-sub">{tr('ask_waiting')}</p>}
                <p className="cm-rc-sub">{rcOrder?.paid ? '' : rcOrder?.table === 'counter' ? (ar ? 'الدفع عند الكاشير' : 'Pay at the till') : (ar ? `النادل سيأتي إلى طاولتك ${rcOrder?.table} ليحصّل الدفع` : `The waiter will come to your table ${rcOrder?.table} to collect payment`)}</p>
                <div className="cm-grow" />
                <p className="cm-rc-date">{ar ? 'التاريخ' : 'Date'}: {rc.date}</p>
                <button className="cm-btn cm-rc-done" type="button" onClick={finishOrder}>{ar ? 'تم' : 'Done'}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
