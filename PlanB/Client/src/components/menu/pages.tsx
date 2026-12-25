import { getBrand } from '../../constants/cafe';
import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { CATS, COFFEE_ITEMS, TREAT_ITEMS } from './data';
import type { CatView, TreatItemData } from './data';
import { PagedWheel } from './wheel';
import { allergyConflicts, unitPrice } from '@shared/menu/logic.ts';
import { baseSize, euro, itemDesc, itemName, itemsOf, sizeScale } from './model';
import type { CartView } from './cart';
import type { Kind, Size, Stage, View } from './model';

/* The coffee-master screens. Every number below is the Flutter original's
   (coffee-master/lib), measured against the stage the way MediaQuery and Stack measure it there. */

const BROWN = '159,134,106';

/* Flutter's constrainSizeAndAttemptToPreserveAspectRatio for an Image with no size of its own */
function fitNatural(w: number, h: number, maxW: number, maxH: number) {
  let cw = w;
  let ch = h;
  if (cw > maxW) { cw = maxW; ch = cw * (h / w); }
  if (ch > maxH) { ch = maxH; cw = ch * (w / h); }
  return { w: cw, h: ch };
}

/* Flutter's LinearGradient(begin, end) as a CSS angle for a box of w x h */
const gradAngle = (dx: number, dy: number) => (Math.atan2(dx, -dy) * 180) / Math.PI;

/* ---------- Feather / Material icons (as drawn by flutter_feather_icons) ---------- */
const Feather: React.FC<{ size: number; children: React.ReactNode; className?: string }> = ({ size, children, className }) => (
  <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
export const IconChevronLeft = () => <Feather size={30}><polyline points="15 18 9 12 15 6" /></Feather>;
export const IconBag = () => <Feather size={30}><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" /><line x1="3" y1="6" x2="21" y2="6" /><path d="M16 10a4 4 0 0 1-8 0" /></Feather>;
export const IconX = () => <Feather size={26}><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></Feather>;
export const IconList = () => <Feather size={26}><line x1="8" y1="6" x2="21" y2="6" /><line x1="8" y1="12" x2="21" y2="12" /><line x1="8" y1="18" x2="21" y2="18" /><line x1="3" y1="6" x2="3.01" y2="6" /><line x1="3" y1="12" x2="3.01" y2="12" /><line x1="3" y1="18" x2="3.01" y2="18" /></Feather>;
export const IconLayers = () => <Feather size={26}><polygon points="12 2 2 7 12 12 22 7 12 2" /><polyline points="2 17 12 22 22 17" /><polyline points="2 12 12 17 22 12" /></Feather>;
const IconCoffee = () => <Feather size={30}><path d="M18 8h1a4 4 0 0 1 0 8h-1" /><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z" /><line x1="6" y1="1" x2="6" y2="4" /><line x1="10" y1="1" x2="10" y2="4" /><line x1="14" y1="1" x2="14" y2="4" /></Feather>;
const IconZap = () => <Feather size={26}><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" /></Feather>;
const IconChevrons = () => <Feather size={18}><polyline points="13 17 18 12 13 7" /><polyline points="6 17 11 12 6 7" /></Feather>;
const IconStar = () => <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" /></svg>;
const IconPlus = () => <Feather size={32}><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></Feather>;
const IconBagOutlined = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M18 6h-2c0-2.21-1.79-4-4-4S8 3.79 8 6H6c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-6-2c1.1 0 2 .9 2 2h-4c0-1.1.9-2 2-2zm6 16H6V8h2v2c0 .55.45 1 1 1s1-.45 1-1V8h4v2c0 .55.45 1 1 1s1-.45 1-1V8h2v12z" />
  </svg>
);
export const IconCheckCircle = () => (
  <svg width="50" height="50" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
  </svg>
);
export const IconClose = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
  </svg>
);

/* fades the new value in over the old one, the way AnimatedSwitcher does */
const Crossfade: React.FC<{ value: string; className: string }> = ({ value, className }) => {
  const [state, setState] = useState({ cur: value, prev: '', k: 0 });
  if (value !== state.cur) setState({ cur: value, prev: state.cur, k: state.k + 1 });
  return (
    <div className={`${className} cm-xfade`}>
      {state.prev && <span key={`p${state.k}`} className="cm-xfade-out" aria-hidden="true">{state.prev}</span>}
      <span key={`c${state.k}`} className={state.k ? 'cm-xfade-in' : undefined}>{state.cur}</span>
    </div>
  );
};

/* ---------- 1. Intro: four cups climbing out of the gradient (IntroWidget); it flows into the menu by itself ---------- */
export const IntroPage: React.FC<{ stage: Stage; onEnter: () => void }> = ({ stage, onEnter }) => (
  <div className="cm-intro" onClick={onEnter} aria-hidden="true">
    {[1, 2, 3, 4].map(i => {
      const c = COFFEE_ITEMS[i % Math.max(1, COFFEE_ITEMS.length)];
      if (!c) return null;
      const box = fitNatural(c.w, c.h, stage.W, stage.Hs);
      const scale = 1 + (i - 1) * 0.32 + (i === 4 ? 0.3 : 0);
      const ty = (i - 1) * 100 + (i === 4 ? 160 : 0);
      return (
        <img
          key={`${c.id}-${i}`}
          className="cm-intro-cup"
          data-hero={`coffee_${c.id}`}
          data-w={c.w}
          data-h={c.h}
          src={c.image}
          alt=""
          draggable={false}
          style={{ width: box.w, height: box.h, transform: `translate(10px, ${ty}px) scale(${scale})` }}
        />
      );
    })}
    <div className="cm-brand">
      <div className="cm-brand-in">
        <span className="cm-brand-script">{getBrand().shortEn}</span>
        <span className="cm-brand-word">{getBrand().nameEn.replace(getBrand().shortEn, '').trim()}</span>
        <img className="cm-bean" src="/media/emblem.png" alt="" draggable={false} />
      </div>
    </div>
  </div>
);

/* ---------- 2. Menu home: Coffee / Sweets tabs over the wheel or the plain list ---------- */
const TABS_H = 52;
const CHIPS_H = 42;
/** the owner's categories show as a row of chips under the tabs when there are more than two */
const hasChips = () => CATS.length > 2;
const TOP = () => TABS_H + (hasChips() ? CHIPS_H : 0);

export const HomePage: React.FC<{
  stage: Stage;
  ar: boolean;
  tab: Kind;
  view: View;
  getStart: (kind: Kind) => number;
  onTab: (tab: Kind) => void;
  onIndex: (index: number) => void;
  onOpen: (kind: Kind, index: number) => void;
  register: (wheel: PagedWheel | null) => void;
}> = ({ stage, ar, tab, view, getStart, onTab, onIndex, onOpen, register }) => {
  const wheel = useRef<PagedWheel | null>(null);
  const reg = useCallback((w: PagedWheel | null) => { wheel.current = w; register(w); }, [register]);
  const cats = hasChips() ? CATS.filter(c => c.kind === tab) : [];
  /** each of the owner's sections shows on its own: the wheel and the list hold only the chosen one */
  const catAt = (i: number) => [...cats].reverse().find(c => c.first <= i) ?? cats[0];
  const [sel, setSel] = useState<{ tab: Kind; id?: string }>(() => ({ tab, id: catAt(getStart(tab))?.id }));
  const picked = sel.tab === tab ? cats.find(c => c.id === sel.id) : undefined;
  const at = getStart(tab);
  const cat = picked && at >= picked.first && at < picked.first + picked.count ? picked : catAt(at);
  const range = cat ? { from: cat.first, to: cat.first + cat.count } : null;
  const onIdx = useCallback((i: number) => { onIndex(i); }, [onIndex]);
  const goCat = (c: CatView) => {
    if (c.kind !== tab) { onTab(c.kind); return; }
    onIndex(c.first);
    setSel({ tab, id: c.id });
  };
  // a tab change slides the new content in from its side (mirrored in Arabic), a view change just fades
  const [swap, setSwap] = useState({ tab, view, dx: 0, k: 0 });
  if (swap.tab !== tab || swap.view !== view) {
    setSwap({ tab, view, dx: swap.tab !== tab ? (tab === 'treat' ? 28 : -28) : 0, k: swap.k + 1 });
  }

  return (
    <div className="cm-home">
      <div
        key={`${tab}-${view}-${cat?.id ?? ''}`}
        className={`cm-home-body${swap.k ? ' cm-swap' : ''}`}
        style={{ '--dx': `${swap.dx * (ar ? -1 : 1)}px` } as React.CSSProperties}
      >
        {view === 'wheel'
          ? <WheelView stage={stage} ar={ar} kind={tab} range={range} getStart={getStart} onIndex={onIdx} onOpen={onOpen} register={reg} />
          : <ListView ar={ar} kind={tab} range={range} onOpen={onOpen} />}
      </div>
      <div className="cm-tabs-row">
        <div className="cm-tabs" role="tablist" dir={ar ? 'rtl' : 'ltr'} data-i={tab === 'coffee' ? 0 : 1}>
          <span className="cm-tabs-ind" aria-hidden="true" />
          {(['coffee', 'treat'] as const).map(k => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              className={`cm-tab${tab === k ? ' on' : ''}`}
              onClick={() => onTab(k)}
            >
              {k === 'coffee' ? (ar ? 'المشروبات' : 'Drinks') : (ar ? 'الأكل والحلويات' : 'Food & sweets')}
            </button>
          ))}
        </div>
      </div>
      {hasChips() && (
        <div className="cm-cats" dir={ar ? 'rtl' : 'ltr'} role="group" aria-label={ar ? 'أقسام المنيو' : 'Menu sections'}>
          {cats.map(c => (
            <button key={c.id} type="button" className={`cm-cat${cat?.id === c.id ? ' on' : ''}`} aria-pressed={cat?.id === c.id} onClick={() => goCat(c)}>{ar ? c.ar : c.en}</button>
          ))}
        </div>
      )}
    </div>
  );
};

/* the vertical wheel of CofeeListWidget, for coffee or for sweets */
const WheelView: React.FC<{
  stage: Stage;
  ar: boolean;
  kind: Kind;
  /** the part of the kind's items to show (one owner section); places reported outside stay global */
  range: { from: number; to: number } | null;
  getStart: (kind: Kind) => number;
  onIndex: (index: number) => void;
  onOpen: (kind: Kind, index: number) => void;
  register: (wheel: PagedWheel | null) => void;
}> = ({ stage, ar, kind, range, getStart, onIndex, onOpen, register }) => {
  const off = range?.from ?? 0;
  const items = range ? itemsOf(kind).slice(range.from, range.to) : itemsOf(kind);
  const local = (g: number) => Math.max(0, Math.min(items.length - 1, g - off));
  const [active, setActive] = useState(() => local(getStart(kind)));
  const hostRef = useRef<HTMLDivElement | null>(null);
  const cards = useRef<Array<HTMLDivElement | null>>([]);
  const stageRef = useRef(stage);
  const latest = useRef({ onOpen, onIndex, register, kind, items, off, local });
  const getStartRef = useRef(getStart);
  const wheelRef = useRef<PagedWheel | null>(null);

  useLayoutEffect(() => {
    stageRef.current = stage;
    latest.current = { onOpen, onIndex, register, kind, items, off, local };
  });

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const list = latest.current.items;
    /* PageView(viewportFraction .4) under Transform.scale(2.3, bottomCenter), each page padded .1H at
       the bottom and transformed about its bottom centre; computed straight into screen space so the
       pictures are drawn at their final size instead of being blown up 2.3x */
    const layout = (pos: number) => {
      const { W, Hs, H } = stageRef.current;
      const extent = 0.4 * Hs;
      const bh = Math.max(40, extent - 0.1 * H);
      const hc = 2.3 * bh;
      list.forEach((c, i) => {
        const el = cards.current[i];
        if (!el) return;
        const d = Math.abs(pos - i);
        const above = pos - i > 0;
        const s = above ? 1 - d * 0.345 : 1 + d * 0.345;
        const ty = above ? (d * 0.345 * H) / 1.5 + 20 * Math.min(1, Math.max(0, d - 1)) : 0;
        const top = 0.3 * Hs + (i + 1 - pos) * extent;
        const by = Hs - 2.3 * (Hs - (top + bh + ty));
        const wc = hc * (c.w / c.h);
        const visible = s > 0.02 && by > -20 && by - hc * s < Hs + 20;
        el.style.visibility = visible ? '' : 'hidden';
        if (!visible) return;
        // a photo of a whole plate fills its box: drawn smaller about the same centre
        const k = 'k' in c ? (c as { k: number }).k : 1;
        el.style.width = `${wc * k}px`;
        el.style.height = `${hc * k}px`;
        el.style.transform = `translate3d(${(W - wc * k) / 2}px, ${by - hc + (hc * (1 - k)) / 2}px, 0) scale(${s})`;
      });
    };
    const wheel = new PagedWheel({
      count: list.length,
      initial: latest.current.local(getStartRef.current(latest.current.kind)),
      scale: 2.3,
      pageExtent: () => 0.4 * stageRef.current.Hs,
      onFrame: layout,
      onIndex: i => {
        setActive(i);
        latest.current.onIndex(latest.current.off + i);
      },
      // a tap opens whichever row it lands on, the front-most first (GestureDetector per page)
      onTap: (_x, y) => {
        if (y < (hostRef.current?.getBoundingClientRect().top ?? 0) + TOP()) return;
        for (let i = list.length - 1; i >= 0; i--) {
          const el = cards.current[i];
          if (!el || el.style.visibility === 'hidden') continue;
          const r = el.getBoundingClientRect();
          if (y >= r.top && y <= r.bottom) {
            latest.current.onOpen(latest.current.kind, latest.current.off + i);
            return;
          }
        }
      }
    });
    wheelRef.current = wheel;
    latest.current.register(wheel);
    wheel.render();
    const detach = wheel.attach(host);
    return () => {
      detach();
      wheel.stop();
      wheelRef.current = null;
      latest.current.register(null);
    };
    // one wheel per mount (the view is re-keyed on tab changes); stage changes are applied below
  }, []);

  useLayoutEffect(() => {
    wheelRef.current?.render();
  }, [stage]);

  const { W, Hs } = stage;
  const g1 = W * 0.5;
  const g1d = g1 + 180;
  const g1cy = Hs / 2 + (1.7 * (Hs - g1)) / 2;
  const g2cx = W / 2 + (-1.35 * (W - 60)) / 2 + 5;
  const g2cy = Hs / 2 + (-0.5 * (Hs - 200)) / 2;
  const g3cx = W / 2 + (6.8 * (W - 350)) / 2 + 5;
  const g3cy = Hs / 2 + (0.55 * (Hs - 350)) / 2;

  return (
    <div className="cm-list" ref={hostRef}>
      <div className="cm-glow" style={{ width: g1d, height: g1d, left: W / 2 - g1d / 2, top: g1cy - g1d / 2, borderRadius: '50%', filter: 'blur(52px)' }} />
      <div className="cm-glow" style={{ width: 100, height: 240, left: g2cx - 50, top: g2cy - 120, borderRadius: '0 70px 70px 0', filter: 'blur(29px)' }} />
      <div className="cm-glow" style={{ width: 390, height: 390, left: g3cx - 195, top: g3cy - 195, borderRadius: '50%', background: `rgba(${BROWN},.4)`, filter: 'blur(35px)' }} />

      {items.map((c, i) => (
        <div key={c.id} className="cm-cup" ref={el => { cards.current[i] = el; }}>
          <img data-hero={`${kind}_${c.id}`} data-w={c.w} data-h={c.h} src={c.image} alt={itemName(kind, off + i, ar)} draggable={false} />
        </div>
      ))}

      <div className="cm-head" style={{ top: TOP() }}>
        <div className="cm-strip" style={{ transform: `translateX(${-100 * active}%)` }}>
          {items.map((c, i) => (
            <div key={c.id} className="cm-strip-cell">
              <span className="cm-name" dir="auto" data-hero={`${kind}_${c.id}_name`} style={nameFit(itemName(kind, off + i, ar))}>{itemName(kind, off + i, ar)}</span>
            </div>
          ))}
        </div>
        <Crossfade className="cm-list-price" value={euro(items[active].price)} />
      </div>
      <div className="cm-shade" />
    </div>
  );
};

/** A long name gets a smaller font, so it stays on two lines above the cups instead of running into them. */
const nameFit = (name: string): React.CSSProperties => {
  const n = name.length;
  return n > 22 ? { fontSize: 20 } : n > 15 ? { fontSize: 24 } : n > 11 ? { fontSize: 27 } : {};
};

/* the same items as a plain menu list: picture, name, a line of description, price */
const ListView: React.FC<{ ar: boolean; kind: Kind; range: { from: number; to: number } | null; onOpen: (kind: Kind, index: number) => void }> = ({ ar, kind, range, onOpen }) => (
  <div className="cm-lv" dir={ar ? 'rtl' : 'ltr'} style={{ paddingTop: TOP() }}>
    <ul className="cm-lv-list">
      {itemsOf(kind).map((it, i) => (!range || (i >= range.from && i < range.to)) && (
        <React.Fragment key={it.id}>
        <li className="cm-lv-item" style={{ '--k': i - (range?.from ?? 0) } as React.CSSProperties}>
          <button type="button" className="cm-lv-row" onClick={() => onOpen(kind, i)}>
            <span className={`cm-lv-thumb${'k' in it && (it as { k: number }).k < 1 ? ' tight' : ''}`}>
              <img data-hero={`${kind}_${it.id}`} data-w={it.w} data-h={it.h} src={it.image} alt="" draggable={false} />
            </span>
            <span className="cm-lv-text">
              <span className="cm-lv-name" dir="auto" data-hero={`${kind}_${it.id}_name`}>{itemName(kind, i, ar)}</span>
              <span className="cm-lv-desc" dir="auto">{itemDesc(kind, i, ar)}</span>
            </span>
            <span className="cm-lv-price">{euro(it.price)}</span>
          </button>
        </li>
        </React.Fragment>
      ))}
    </ul>
  </div>
);

/* ---------- 3. Details: size, milk and parts; the cup grows with the size (CoffeeDetailsPage); sweets show their energy instead ---------- */
export interface Choice { size?: string; milk?: string; without: string[]; extra: string[] }

export const DetailsPage: React.FC<{
  stage: Stage;
  ar: boolean;
  kind: Kind;
  index: number;
  /** what the guest must avoid; the page warns about what the item contains or may carry */
  allergies: string[];
  /** ingredients the guest does not like: left out by themselves where the recipe allows */
  dislikes?: string[];
  milk0: string;
  ingName: (id: string) => string;
  allergenName: (id: string) => string;
  milks: { id: string; label: string }[];
  onSize: (size: Size) => void;
  onAdd: (choice: Choice) => void;
}> = ({ stage, ar, kind, index, allergies, dislikes = [], milk0, ingName, allergenName, milks, onSize, onAdd }) => {
  const isCoffee = kind === 'coffee';
  const [size, setSize] = useState<Size>(() => (isCoffee ? baseSize(index) : 'M'));
  const it = itemsOf(kind)[index];
  const item = it.item;
  const [milk, setMilk] = useState(item.milk ? milk0 : '');
  // what the guest said they do not like is already taken out; they can put it back with one tap
  const autoOut = (item.recipe ?? []).filter(r => r.removable && dislikes.includes(r.ing)).map(r => r.ing);
  const [without, setWithout] = useState<string[]>(autoOut);
  const [extra, setExtra] = useState<string[]>([]);
  const { W, Hs, H } = stage;
  const half = Hs / 2;
  const sizes = item.sizes ?? [];
  const current = sizes.find(s => s.id === size);
  const label = current ? (ar ? current.ar : current.en) : '';
  const price = unitPrice(item, { size, extra });
  const hit = allergyConflicts(item, { milk: milk || undefined }, allergies);
  const sep = ar ? '، ' : ', ';
  const parts = (item.recipe ?? []).filter(r => r.removable || r.extra !== undefined);
  const toggle = (list: string[], set: (v: string[]) => void, id: string) => set(list.includes(id) ? list.filter(x => x !== id) : [...list, id]);

  return (
    <div className="cm-details">
      <div className="cm-half" style={{ top: 0, background: `linear-gradient(${gradAngle(W, -half)}deg, rgba(${BROWN},.7) 0%, rgba(${BROWN},0) 50%)` }} />
      <div className="cm-half" style={{ bottom: 0, background: `linear-gradient(${gradAngle(W, half)}deg, rgba(${BROWN},.5) 0%, rgba(${BROWN},0) 40%)` }} />

      <div className="cm-d-col">
        <h1 className="cm-title" dir="auto" data-hero={`${kind}_${it.id}_name`} style={{ width: W * 0.6 }}>{itemName(kind, index, ar)}</h1>
        {it.parts.length > 0 ? (
          <>
            {(ar ? item.dAr : item.dEn) && <p className="cm-d-desc" dir="auto">{ar ? item.dAr : item.dEn}</p>}
            <ul className="cm-d-parts" dir={ar ? 'rtl' : 'ltr'}>
              {it.parts.map(p => (
                <li key={p.g}>
                  <span className="cm-dp-k"><i aria-hidden="true">{p.icon}</i>{ar ? p.ar : p.en}</span>
                  <span className="cm-dp-v">{p.list.map((w, n) => <b key={n} dir="auto">{w}</b>)}</span>
                </li>
              ))}
            </ul>
          </>
        ) : <p className="cm-d-desc" dir="auto">{itemDesc(kind, index, ar)}</p>}
        {hit.contains.length > 0 && <p className="cm-warn" role="alert" dir="auto">⚠ {ar ? 'يحتوي على ما عندك حساسية منه: ' : 'Contains what you are allergic to: '}{hit.contains.map(allergenName).join(sep)}</p>}
        {hit.may.length > 0 && <p className="cm-warn may" role="alert" dir="auto">⚠ {ar ? 'يُحضَّر على نفس السطح مع: ' : 'Prepared on the same surface as: '}{hit.may.map(allergenName).join(sep)}</p>}
        {autoOut.length > 0 && <p className="cm-parts cm-auto" dir="auto">✓ {ar ? 'أزلنا ' : 'We left out '}{autoOut.map(ingName).join(sep)}{ar ? ' حسب تفضيلاتك' : ' (your preferences)'}</p>}
        {(item.recipe?.length ?? 0) > 0 && !it.parts.length && <p className="cm-parts" dir="auto">{ar ? 'المكونات: ' : 'Made with: '}{item.recipe!.map(r => r.ing === 'milk' ? (ar ? 'حليب' : 'milk') : ingName(r.ing)).join(sep)}</p>}
        <div className="cm-grow" />
        <div className="cm-d-price">{euro(price)}</div>
        {isCoffee && sizes.length > 0 && (
          <>
            <div className="cm-size-label">
              <IconCoffee />
              <span>{label}</span>
            </div>
            <div className="cm-chips">
              {sizes.map(sz => (
                <button
                  key={sz.id}
                  type="button"
                  className={`cm-chip${size === sz.id ? ' on' : ''}`}
                  aria-pressed={size === sz.id}
                  onClick={() => {
                    setSize(sz.id);
                    onSize(sz.id);
                  }}
                >
                  {sz.id}
                </button>
              ))}
            </div>
          </>
        )}
        {!isCoffee && (
          <div className="cm-size-label cm-energy">
            <IconZap />
            <span>{(it as { calories?: string }).calories}</span>
          </div>
        )}
        {item.milk && (
          <div className="cm-chips cm-opts" role="group" aria-label={ar ? 'الحليب' : 'Milk'}>
            {milks.map(m => (
              <button key={m.id} type="button" className={`cm-chip${milk === m.id ? ' on' : ''}`} aria-pressed={milk === m.id} onClick={() => setMilk(m.id)}>{m.label}</button>
            ))}
          </div>
        )}
        {parts.length > 0 && (
          <div className="cm-chips cm-opts" role="group" aria-label={ar ? 'عدّل الطبق' : 'Change it'}>
            {parts.map(r => (
              <React.Fragment key={r.ing}>
                {r.removable && <button type="button" className={`cm-chip${without.includes(r.ing) ? ' on' : ''}`} aria-pressed={without.includes(r.ing)} onClick={() => { toggle(without, setWithout, r.ing); setExtra(e => e.filter(x => x !== r.ing)); }}>{ar ? 'بدون ' : 'No '}{ingName(r.ing)}</button>}
                {r.extra !== undefined && !without.includes(r.ing) && <button type="button" className={`cm-chip${extra.includes(r.ing) ? ' on' : ''}`} aria-pressed={extra.includes(r.ing)} onClick={() => toggle(extra, setExtra, r.ing)}>{ar ? 'زيادة ' : 'Extra '}{ingName(r.ing)}{r.extra ? ` +${euro(r.extra)}` : ''}</button>}
              </React.Fragment>
            ))}
          </div>
        )}
        <button type="button" className="cm-btn cm-add" onClick={() => onAdd({ size: isCoffee ? size : undefined, milk: milk || undefined, without, extra })}>
          <span>{ar ? 'أضف إلى السلة' : 'Add to cart'}</span>
          <IconChevrons />
        </button>
      </div>

      <div className="cm-d-cup" style={{ left: W * 0.38, top: Hs + 0.15 * H - 0.7 * H, width: W, height: 0.7 * H }}>
        <div className="cm-d-scale" style={{ transform: `scale(${isCoffee ? sizeScale(index, size) : 1.36 * ('k' in it ? (it as { k: number }).k : 1)})` }}>
          <img data-hero={`${kind}_${it.id}`} data-w={it.w} data-h={it.h} src={it.image} alt="" draggable={false} />
        </div>
      </div>
    </div>
  );
};

/* ---------- 4. Sweet treats: the cup slides left, treats roll in from the right (SweetTreatsWidget) ---------- */
export const TreatsPage: React.FC<{
  stage: Stage;
  ar: boolean;
  coffee: number;
  /** the treat the wheel opens on: the one this branch's guests take with what is in the cart, when it knows */
  start: number;
  /** why that treat, in words, shown while it is the one in front */
  hint: { index: number; text: string } | null;
  register: (wheel: PagedWheel | null) => void;
  onPick: (treat: number) => void;
  onSkip: () => void;
  /** the owner's picks for this drink (places in TREAT_ITEMS, in order); null shows every treat */
  only?: number[] | null;
  /** what the wheel offers: treats (after a drink) or drinks (after a plate); default treats */
  kind?: Kind;
  /** the item the page is about, shown behind the wheel; default the drink at `coffee` */
  from?: { kind: Kind; index: number };
}> = ({ stage, ar, coffee, start, hint, register, onPick, onSkip, only = null, kind = 'treat', from }) => {
  const ITEMS = itemsOf(kind);
  const srcKind: Kind = from?.kind ?? 'coffee';
  const srcIdx = from?.index ?? coffee;
  const calOf = (ti: number) => { const t = ITEMS[ti]; return 'calories' in t ? (t as TreatItemData).calories : ''; };
  // the wheel turns over LIST; `pos` and `idx` translate between its places and ITEMS
  const LIST = useRef(only?.length ? only : ITEMS.map((_, i) => i)).current;
  const pos = (treat: number) => Math.max(0, LIST.indexOf(treat));
  const first = useRef(Math.max(0, Math.min(only?.length ? pos(start) : start, LIST.length - 1))).current;
  const [active, setActive] = useState(first);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const cards = useRef<Array<HTMLDivElement | null>>([]);
  const stageRef = useRef(stage);
  const registerRef = useRef(register);
  const wheelRef = useRef<PagedWheel | null>(null);
  const c = itemsOf(srcKind)[srcIdx];

  useLayoutEffect(() => {
    stageRef.current = stage;
    registerRef.current = register;
  });

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    /* PageView(viewportFraction .4) under Transform.scale(2.0); pages above shrink about their
       bottom-right corner, so they recede to the right */
    const layout = (pos: number) => {
      const { W, Hs, H } = stageRef.current;
      const extent = 0.4 * Hs;
      const bh = Math.max(40, extent - 0.1 * H);
      const hc = 2 * bh;
      LIST.forEach((ti, i) => {
        const t = ITEMS[ti];
        const el = cards.current[i];
        if (!el) return;
        const d = Math.abs(pos - i);
        const above = pos - i > 0;
        const s = above ? 1 - d * 0.38 : 1;
        const ty = above ? (d * 0.38 * H) / 1.5 + 25 * Math.min(1, Math.max(0, d - 1)) : 0;
        const top = 0.3 * Hs + (i + 1 - pos) * extent;
        const by = Hs - 2 * (Hs - (top + bh + ty));
        const bx = W * (1.5 - s);
        const wc = hc * (t.w / t.h);
        // a photo of a whole plate fills its box; it is drawn smaller about the same centre
        const fit = 'k' in t ? (t as TreatItemData).k : 1;
        const visible = s > 0.02 && by > -20 && by - hc * s < Hs + 20;
        el.style.visibility = visible ? '' : 'hidden';
        if (!visible) return;
        el.style.width = `${wc * fit}px`;
        el.style.height = `${hc * fit}px`;
        el.style.transform = `translate3d(${bx - (wc * fit) / 2}px, ${by - hc + (hc * (1 - fit)) / 2}px, 0) scale(${s})`;
      });
    };
    const wheel = new PagedWheel({
      count: LIST.length,
      initial: first,
      scale: 2,
      pageExtent: () => 0.4 * stageRef.current.Hs,
      onFrame: layout,
      onIndex: setActive
    });
    wheelRef.current = wheel;
    registerRef.current(wheel);
    wheel.render();
    const detach = wheel.attach(host);
    return () => {
      detach();
      wheel.stop();
      wheelRef.current = null;
      registerRef.current(null);
    };
  }, []);

  useLayoutEffect(() => {
    wheelRef.current?.render();
  }, [stage]);

  const { W, Hs, H } = stage;
  const half = Hs / 2;
  const colH = 28 + 15 + 80;

  return (
    <div className="cm-treats">
      <div className="cm-half" style={{ top: 0, background: `linear-gradient(${gradAngle(-W, -half)}deg, rgba(${BROWN},.7) 0%, rgba(${BROWN},0) 50%)` }} />
      <div className="cm-half" style={{ bottom: 0, background: `linear-gradient(${gradAngle(-W, half)}deg, rgba(${BROWN},.5) 0%, rgba(${BROWN},0) 40%)` }} />

      <div className="cm-t-wheel" ref={hostRef}>
        <div className="cm-t-info" style={{ top: 0.4 * (Hs - colH) }}>
          {hint && <div className={`cm-t-hint${LIST[active] === hint.index ? ' on' : ''}`} dir="auto" aria-hidden={LIST[active] !== hint.index}><IconStar />{hint.text}</div>}
          <Crossfade className="cm-t-price" value={euro(ITEMS[LIST[active]].price)} />
          <div className="cm-t-names">
            <div className="cm-strip" style={{ transform: `translateX(${-100 * active}%)` }}>
              {LIST.map(ti => (
                <div key={ITEMS[ti].id} className="cm-t-name" dir="auto">{itemName(kind, ti, ar)}</div>
              ))}
            </div>
          </div>
        </div>

        <div className="cm-t-cup" style={{ left: -0.52 * W, width: W, height: 0.7 * H }}>
          <img data-hero={`${srcKind}_${c.id}`} data-w={c.w} data-h={c.h} src={c.image} alt="" draggable={false} />
        </div>

        <Crossfade className="cm-t-cal" value={calOf(LIST[active])} />

        {LIST.map((ti, i) => { const t = ITEMS[ti]; return (
          <div key={t.id} className="cm-treat" ref={el => { cards.current[i] = el; }}>
            <img data-hero={`${kind}_${t.id}`} data-w={t.w} data-h={t.h} src={t.image} alt={itemName(kind, ti, ar)} draggable={false} />
          </div>
        ); })}

        <button
          type="button"
          className="cm-fab"
          style={{ bottom: 0.25 * H }}
          aria-label={ar ? 'أضف الحلى' : 'Add this treat'}
          onClick={() => onPick(LIST[active])}
        >
          <IconPlus />
        </button>
      </div>

      <div className="cm-t-top" style={{ width: W * 0.55 }}>
        <h1 className="cm-title cm-title-end" dir="auto" data-hero={`${srcKind}_${c.id}_name`}>{itemName(srcKind, srcIdx, ar)}</h1>
        <p className="cm-t-ask" dir="auto">{only?.length ? (ar ? 'ماذا تضيف معها؟' : 'Something with it?') : (ar ? 'هل تحب تضيف شيئاً حلواً؟' : 'Would you like to add some sweet treats?')}</p>
        <button type="button" className="cm-btn cm-skip" onClick={onSkip}>{ar ? 'لا، شكراً!' : 'No, thanks!'}</button>
      </div>
    </div>
  );
};

/** An offer as the checkout shows it. */
export interface OfferView { key: string; name: string; image: string; price: number; why: string }

/* ---------- 5. Checkout: my order over the last cup and treat (CheckoutWidget), with every line of the cart ---------- */
export const CheckoutPage: React.FC<{
  stage: Stage;
  ar: boolean;
  coffee: number | null;
  treat: number | null;
  lines: CartView[];
  total: number;
  tax: number;
  /** the guest is at a table and may still choose to take it away */
  table: string | null;
  takeaway: boolean;
  onTakeaway: (v: boolean) => void;
  onQty: (index: number, delta: number) => void;
  busy: boolean;
  /** a completed loyalty card pays for the cheapest drink; absent when the guest has none waiting */
  reward: boolean;
  onReward?: (v: boolean) => void;
  /** "goes well with your order": a few things to add with one tap, and why each is there */
  offers: OfferView[];
  onOffer: (index: number) => void;
  onCheckout: () => void;
}> = ({ stage, ar, coffee, treat, lines, total, tax, table, takeaway, onTakeaway, onQty, busy, reward, onReward, offers, onOffer, onCheckout }) => {
  const c = coffee !== null ? COFFEE_ITEMS[coffee] ?? null : null;
  const t = treat !== null ? TREAT_ITEMS[treat] ?? null : null;
  const { W, Hs } = stage;
  const centre = c || t;
  const fit0 = centre ? fitNatural(centre.w, centre.h, W, Hs) : { w: 0, h: 0 };
  const kk = c ? 1 : (t?.k ?? 1);
  const main = { w: fit0.w * kk, h: fit0.h * kk };
  const tw = W * 0.8 * (t?.k ?? 1);
  const th = t ? tw * (t.h / t.w) : 0;

  return (
    <div className="cm-checkout">
      <div className="cm-half" style={{ top: 0, background: `linear-gradient(0deg, rgba(${BROWN},.7) 0%, rgba(${BROWN},0) 50%)` }} />
      <div className="cm-half" style={{ bottom: 0, background: `linear-gradient(180deg, rgba(${BROWN},.5) 0%, rgba(${BROWN},0) 40%)` }} />

      {centre && (
        <img
          className="cm-c-cup"
          data-hero={`${c ? 'coffee' : 'treat'}_${centre.id}`}
          data-w={centre.w}
          data-h={centre.h}
          src={centre.image}
          alt=""
          draggable={false}
          style={{ width: main.w, height: main.h, left: (W - main.w) / 2, top: (Hs - main.h) / 2, ...(kk < 1 ? { opacity: 0.22 } : {}) }}
        />
      )}
      {c && t && (
        <img
          className="cm-c-treat"
          data-hero={`treat_${t.id}`}
          data-w={t.w}
          data-h={t.h}
          src={t.image}
          alt=""
          draggable={false}
          style={{ width: tw, height: th, left: 1.5 * (W - tw), top: 0.75 * (Hs - th) }}
        />
      )}

      <div className="cm-c-col">
        <h1 className="cm-c-title">{ar ? 'طلبي' : 'My Order'}</h1>
        {lines.length === 0 && <p className="cm-c-empty" dir="auto">{ar ? 'السلة فارغة. اختر من المنيو.' : 'Your cart is empty. Pick from the menu.'}</p>}
        <div className="cm-c-lines">
          {lines.map((l, i) => (
            <div key={i} className="cm-c-row">
              <span dir="auto">
                {l.name}
                {l.mods.length > 0 && <small className="cm-c-mods">{l.mods.join(ar ? '، ' : ', ')}</small>}
                {l.warn && <small className="cm-c-warn">⚠ {l.warn}</small>}
              </span>
              <span className="cm-c-qty">
                <button type="button" className="cm-q" aria-label={ar ? 'إنقاص' : 'Fewer'} onClick={() => onQty(i, -1)}>−</button>
                <b>{l.qty}</b>
                <button type="button" className="cm-q" aria-label={ar ? 'زيادة' : 'More'} onClick={() => onQty(i, 1)}>+</button>
              </span>
              <b>{euro(l.price * l.qty)}</b>
            </div>
          ))}
        </div>
        {tax > 0 && <div className="cm-c-row cm-c-tax"><span>{ar ? 'الضريبة' : 'Tax'}</span><b>{euro(tax)}</b></div>}
        <div className="cm-grow" />
        {lines.length > 0 && offers.length > 0 && (
          <section className="cm-sug" dir={ar ? 'rtl' : 'ltr'} aria-label={ar ? 'بيمشي مع طلبك' : 'Goes well with your order'}>
            <h2 className="cm-sug-h">{ar ? 'بيمشي مع طلبك' : 'Goes well with your order'}</h2>
            <div className="cm-sug-row">
              {offers.map((o, i) => (
                <button key={o.key} type="button" className="cm-sug-card" onClick={() => onOffer(i)} aria-label={`${ar ? 'أضف' : 'Add'} ${o.name}, ${euro(o.price)}`}>
                  <img src={o.image} alt="" draggable={false} />
                  <span className="cm-sug-text">
                    <b dir="auto">{o.name}</b>
                    <small dir="auto">{o.why || euro(o.price)}</small>
                  </span>
                  <span className="cm-sug-add">{o.why ? <em>{euro(o.price)}</em> : null}<i aria-hidden="true">+</i></span>
                </button>
              ))}
            </div>
          </section>
        )}
        {table && (
          <div className="cm-chips cm-where" role="group">
            <button type="button" className={`cm-chip${!takeaway ? ' on' : ''}`} aria-pressed={!takeaway} onClick={() => onTakeaway(false)}>{ar ? `على طاولتي ${table}` : `At my table ${table}`}</button>
            <button type="button" className={`cm-chip${takeaway ? ' on' : ''}`} aria-pressed={takeaway} onClick={() => onTakeaway(true)}>{ar ? 'سفري' : 'Take away'}</button>
          </div>
        )}
        {onReward && (
          <div className="cm-chips cm-where" role="group">
            <button type="button" className={`cm-chip${reward ? ' on' : ''}`} aria-pressed={reward} onClick={() => onReward(!reward)}>{ar ? 'استخدم مشروبي المجاني' : 'Use my free drink'}</button>
          </div>
        )}
        {!table && <p className="cm-c-note" dir="auto">{ar ? 'تستلمه من الكاونتر حين يجهز، وسيرنّ جوالك.' : 'Collect it at the counter when it is ready; your phone will ring.'}</p>}
        <button type="button" className="cm-pay" disabled={busy || !lines.length} onClick={onCheckout}>
          <IconBagOutlined />
          <span className="cm-pay-label">{busy ? (ar ? 'جارٍ الإرسال…' : 'Sending…') : ar ? 'إتمام الطلب' : 'Checkout'}</span>
          <span className="cm-pay-total">{euro(total)}</span>
        </button>
      </div>
    </div>
  );
};
