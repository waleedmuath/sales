import { brandText } from '@shared/brand/types.ts';
import { getBrand, onBrand, PREVIEW } from '../constants/cafe';
import React, { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from 'react';
import { flushSync } from 'react-dom';
import type { Language, ThemeMode, UserPrefs, SheetType, PagerStatus } from '../types';
import { PREF_KEY, THEMES } from '../constants/cafe';
import { I18N } from '../constants/i18n';
import { storage } from '../services/storage';
import { useServer } from './useServer';
import { sfx } from '../utils/sfx';
import { buzz, initials } from '../utils/helpers';
import { reduceMotion, revealOrigin, ringBurst } from '../utils/motion';
import { AppContext } from './AppContextValue';
import type { RevealOrigin, SheetAnim } from './AppContextValue';

type ViewTransitionDoc = Document & {
  startViewTransition?: (update: () => void) => { ready: Promise<void> };
};

/* whole-page morphs for theme (a circle from the tap) and language (a soft blur dissolve) */
function morph(update: () => void, kind: 'circle' | 'fade', origin?: { x: number; y: number }): boolean {
  const doc = document as ViewTransitionDoc;
  if (reduceMotion() || typeof doc.startViewTransition !== 'function' || document.hidden) return false;
  let vt: { ready: Promise<void> };
  try {
    vt = doc.startViewTransition(update);
  } catch {
    return false;
  }
  vt.ready.then(() => {
    const de = document.documentElement;
    const W = window.innerWidth;
    const H = window.innerHeight;
    if (kind === 'circle') {
      const x = origin ? origin.x : W / 2;
      const y = origin ? origin.y : H / 2;
      const r = Math.hypot(Math.max(x, W - x), Math.max(y, H - y));
      de.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 680, easing: 'cubic-bezier(.7,0,.2,1)', pseudoElement: '::view-transition-new(root)' });
    } else {
      de.animate([{ opacity: 0, filter: 'blur(12px)', transform: 'scale(1.02)' }, { opacity: 1, filter: 'blur(0px)', transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.22,1,.36,1)', pseudoElement: '::view-transition-new(root)' });
      de.animate([{ filter: 'blur(0px)', transform: 'none' }, { filter: 'blur(8px)', transform: 'scale(.985)' }], { duration: 520, easing: 'ease-out', pseudoElement: '::view-transition-old(root)' });
    }
  }).catch(() => {});
  return true;
}

function applyDocPrefs(theme: ThemeMode, lang: Language) {
  const root = document.documentElement;
  if (theme === 'auto') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
  root.setAttribute('lang', lang);
  root.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
  const m = document.querySelector('meta[name="theme-color"]');
  const bg = getComputedStyle(root).getPropertyValue('--bg').trim();
  if (m && bg) m.setAttribute('content', bg);
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // 1. Initial Preferences
  const [prefs, setPrefsState] = useState<UserPrefs>(() => {
    const saved = storage.get<Partial<UserPrefs>>(PREF_KEY, {});
    // Arabic first, as the venue is; ?lang=en or the guest's own choice (kept on the phone) switches it
    let lang: Language = saved.lang || 'ar';
    if (!saved.lang && typeof window !== 'undefined') {
      try {
        const q = (new URLSearchParams(window.location.search).get('lang') || '').toLowerCase();
        if (q === 'ar' || q === 'en') lang = q as Language;
      } catch {}
    }
    // the look the venue asks for (light or dark) holds until the guest picks one themself
    const themeSet = saved.themeSet === true && !PREVIEW;
    const venue = getBrand().mode;
    const theme: ThemeMode = themeSet && saved.theme && THEMES.includes(saved.theme as ThemeMode) ? (saved.theme as ThemeMode)
      : venue !== 'auto' ? venue
        : (saved.theme && THEMES.includes(saved.theme as ThemeMode)) ? (saved.theme as ThemeMode) : 'dark';
    const sound = saved.sound !== false;
    const vib = saved.vib !== false;
    return { theme, lang, sound, vib, themeSet };
  });
  // the venue's brand (names, look) arrives after the first paint and can change while the page is open
  const [brandRev, setBrandRev] = useState(0);
  useEffect(() => onBrand(b => {
    setBrandRev(n => n + 1);
    const want = b.mode !== 'auto' ? b.mode : PREVIEW ? 'dark' : null;
    setPrefsState(cur => (!cur.themeSet && want && cur.theme !== want ? { ...cur, theme: want } : cur));
  }), []);
  const prefsRef = useRef(prefs);

  // Sync SFX state
  useEffect(() => {
    sfx.setEnabled(prefs.sound);
  }, [prefs.sound]);

  // Apply Theme & Language to document before paint
  useLayoutEffect(() => {
    prefsRef.current = prefs;
    applyDocPrefs(prefs.theme, prefs.lang);
  }, [prefs]);

  const commitPrefs = useCallback((next: UserPrefs) => {
    storage.set(PREF_KEY, next);
    prefsRef.current = next;
    setPrefsState(next);
  }, []);

  const setTheme = useCallback((theme: ThemeMode, fromEl?: HTMLElement | null) => {
    const cur = prefsRef.current;
    if (theme === cur.theme) return;
    const next = { ...cur, theme, themeSet: true };
    sfx.swap();
    buzz(6, cur.vib);
    const r = fromEl ? fromEl.getBoundingClientRect() : null;
    const origin = r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : undefined;
    const apply = () => {
      flushSync(() => commitPrefs(next));
      applyDocPrefs(next.theme, next.lang);
    };
    if (!morph(apply, 'circle', origin)) {
      const de = document.documentElement;
      de.classList.add('theming');
      apply();
      setTimeout(() => de.classList.remove('theming'), 450);
    }
  }, [commitPrefs]);

  const setLang = useCallback((lang: Language) => {
    const cur = prefsRef.current;
    if (lang === cur.lang) return;
    const next = { ...cur, lang };
    sfx.swap();
    buzz(8, cur.vib);
    const apply = () => {
      flushSync(() => commitPrefs(next));
      applyDocPrefs(next.theme, next.lang);
    };
    if (morph(apply, 'fade')) return;
    apply();
    const layer = document.querySelector('#profile.open') || document.getElementById('app');
    if (!reduceMotion() && layer && 'animate' in layer) {
      layer.animate([{ opacity: 0, filter: 'blur(8px)' }, { opacity: 1, filter: 'blur(0px)' }], { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)' });
    }
  }, [commitPrefs]);

  const setSound = useCallback((sound: boolean) => {
    commitPrefs({ ...prefsRef.current, sound });
    sfx.setEnabled(sound);
    if (sound) {
      sfx.unlock();
      sfx.toggle(true);
    }
  }, [commitPrefs]);

  const setVib = useCallback((vib: boolean) => {
    commitPrefs({ ...prefsRef.current, vib });
    buzz(20, vib);
  }, [commitPrefs]);

  const isAr = prefs.lang === 'ar';

  const t = useCallback(
    (key: string, params?: Record<string, string | number>): string => {
      const dict = I18N[prefs.lang] || I18N.en;
      let text = brandText((key in dict ? dict[key] : I18N.en[key]) || key, getBrand(), prefs.lang);
      if (getBrand().kind === 'hotel') text = prefs.lang === 'ar' ? text.replace(/طاولتك/g, 'غرفتك').replace(/الطاولة/g, 'الغرفة').replace(/طاولة/g, 'غرفة') : text.replace(/\btable\b/g, 'room').replace(/\bTable\b/g, 'Room');
      if (params) {
        text = text.replace(/\{(\w+)\}/g, (match, paramKey) => {
          return params[paramKey] != null ? String(params[paramKey]) : match;
        });
      }
      return text;
    },
    [prefs.lang, brandRev]
  );

  const L = useCallback(
    <T extends { en: string; ar: string }>(obj?: T | null): string => {
      if (!obj) return '';
      return isAr ? obj.ar || obj.en : obj.en;
    },
    [isAr]
  );

  // 2. The Backend: the branch and table, the menu, the guest's account and orders
  const server = useServer(prefs.lang);
  const { profile, signedIn } = server;

  const displayName = useMemo(() => (signedIn && profile.name ? profile.name : t('guest')), [signedIn, profile.name, t]);

  const userInitials = useMemo(() => {
    return initials(displayName);
  }, [displayName]);

  const tableNumber = server.tableNumber;

  // 3. Pager: the guest's newest open order, as the kitchen moves it
  const activeOrder = useMemo(() => {
    const open = server.orders.filter(o => !o.cancelled && o.status !== 'done');
    return open.length ? open.reduce((a, o) => (o.ts > a.ts ? o : a)) : null;
  }, [server.orders]);
  const pagerStatus: PagerStatus = activeOrder ? activeOrder.status : 'done';
  const [notifVisible, setNotifVisible] = useState<boolean>(false);
  const alerted = useRef<Set<string>>(new Set());

  // the moment an order turns ready: a sound, a buzz and the banner, once per order
  useEffect(() => {
    if (!activeOrder || activeOrder.status !== 'ready' || alerted.current.has(activeOrder.id)) return;
    alerted.current.add(activeOrder.id);
    setNotifVisible(true);
    sfx.ready();
    buzz(150, prefsRef.current.vib);
    try {
      if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
        new Notification(t('stReady'), { body: t('subReady'), icon: '/media/emblem.png', tag: activeOrder.id });
      }
    } catch { /* notifications blocked */ }
  }, [activeOrder, t]);

  const dismissNotif = useCallback(() => {
    setNotifVisible(false);
  }, []);

  const markOrderCollected = useCallback(() => {
    if (!activeOrder) return;
    setNotifVisible(false);
    void server.collected(activeOrder.id);
    sfx.success();
    buzz(10, prefsRef.current.vib);
  }, [activeOrder, server]);

  // a finished order without a rating asks for one once, a little after it is collected
  const asked = useRef<Set<string>>(new Set());
  const rateTimer = useRef(0);

  // 5. Bottom Sheets Navigation
  const [activeSheet, setActiveSheet] = useState<SheetType | null>(null);
  const [sheetHistory, setSheetHistory] = useState<SheetType[]>([]);
  const [sheetContext, setSheetContext] = useState<Record<string, unknown>>({});
  const [sheetAnim, setSheetAnim] = useState<SheetAnim>(null);
  const [sheetOrigin, setSheetOrigin] = useState<RevealOrigin>(() => ({ x: 0, y: 0, r: 0 }));

  // Refs mirror the sheet state so the callbacks below never read a stale value
  const activeSheetRef = useRef<SheetType | null>(null);
  const sheetHistoryRef = useRef<SheetType[]>([]);

  const openSheet = useCallback((sheet: SheetType, context: Record<string, unknown> = {}, from?: HTMLElement | null) => {
    const current = activeSheetRef.current;
    if (current && current !== sheet) {
      sheetHistoryRef.current = [...sheetHistoryRef.current, current];
      setSheetHistory(sheetHistoryRef.current);
      setSheetAnim('fwd');
      sfx.swap();
    } else if (!current) {
      setSheetOrigin(revealOrigin(from || (document.activeElement as HTMLElement | null)));
      setSheetAnim(null);
      if (sheet === 'menu') sfx.page();
      else sfx.open();
    }
    activeSheetRef.current = sheet;
    setActiveSheet(sheet);
    setSheetContext(context);
    buzz(6, prefsRef.current.vib);
  }, []);

  const closeSheet = useCallback(() => {
    const was = activeSheetRef.current;
    if (!was) return;
    activeSheetRef.current = null;
    sheetHistoryRef.current = [];
    setActiveSheet(null);
    setSheetHistory([]);
    setSheetContext({});
    if (was === 'menu') sfx.back();
    else sfx.close();
    buzz(4, prefsRef.current.vib);
  }, []);

  const sheetBack = useCallback(() => {
    const hist = sheetHistoryRef.current;
    if (!hist.length) {
      closeSheet();
      return;
    }
    const last = hist[hist.length - 1];
    sheetHistoryRef.current = hist.slice(0, -1);
    activeSheetRef.current = last;
    setSheetHistory(sheetHistoryRef.current);
    setSheetAnim('back');
    setActiveSheet(last);
    sfx.swap(true);
    buzz(5, prefsRef.current.vib);
  }, [closeSheet]);

  useEffect(() => {
    const o = server.toRate;
    if (!o || asked.current.has(o.id)) return;
    clearTimeout(rateTimer.current);
    rateTimer.current = window.setTimeout(() => {
      if (activeSheetRef.current) return;
      asked.current.add(o.id);
      openSheet('rate', { orderId: o.id });
    }, 4000);
    return () => clearTimeout(rateTimer.current);
  }, [server.toRate, openSheet]);

  // 6. Profile Modal (Circular Reveal)
  const [profileModalOpen, setProfileModalOpen] = useState<boolean>(false);
  const [profileModalClosing, setProfileModalClosing] = useState<boolean>(false);
  const [profileOrigin, setProfileOrigin] = useState<RevealOrigin>(() => ({ x: 0, y: 0, r: 0 }));
  const profileTimer = useRef<number>(0);

  const openProfileModal = useCallback((fromEl?: HTMLElement | null) => {
    clearTimeout(profileTimer.current);
    const src = (fromEl && fromEl.querySelector('.pf-av')) || fromEl || document.getElementById('profileCell');
    const o = revealOrigin(src);
    setProfileOrigin(o);
    setProfileModalClosing(false);
    setProfileModalOpen(true);
    ringBurst(o.x, o.y);
    sfx.page();
    buzz(12, prefsRef.current.vib);
  }, []);

  const closeProfileModal = useCallback(() => {
    setProfileModalClosing(true);
    activeSheetRef.current = null;
    sheetHistoryRef.current = [];
    setActiveSheet(null);
    setSheetHistory([]);
    setSheetContext({});
    sfx.back();
    buzz(6, prefsRef.current.vib);
    clearTimeout(profileTimer.current);
    profileTimer.current = window.setTimeout(() => {
      setProfileModalOpen(false);
      setProfileModalClosing(false);
    }, reduceMotion() ? 0 : 580);
  }, []);

  // 7. Toast (an id so the same message can show twice in a row)
  const [toast, setToast] = useState<{ msg: string; id: number }>({ msg: '', id: 0 });
  const showToast = useCallback((msg: string) => {
    setToast(prev => ({ msg, id: prev.id + 1 }));
  }, []);

  // 8. Best Scores for Games
  const getBestScore = useCallback((game: string): number => {
    return +(storage.get<number>('marouf.best.' + game, 0)) || 0;
  }, []);

  const setBestScore = useCallback((game: string, score: number): void => {
    storage.set('marouf.best.' + game, score);
  }, []);

  return (
    <AppContext.Provider
      value={{
        prefs,
        setTheme,
        setLang,
        setSound,
        setVib,
        isAr,
        t,
        L,
        server,
        profile,
        signedIn,
        displayName,
        userInitials,
        tableNumber,
        pagerStatus,
        activeOrder,
        notifVisible,
        dismissNotif,
        markOrderCollected,
        activeSheet,
        sheetHistory,
        sheetContext,
        sheetAnim,
        sheetOrigin,
        openSheet,
        closeSheet,
        sheetBack,
        profileModalOpen,
        profileModalClosing,
        profileOrigin,
        openProfileModal,
        closeProfileModal,
        toastMsg: toast.msg,
        toastId: toast.id,
        showToast,
        getBestScore,
        setBestScore
      }}
    >
      {children}
    </AppContext.Provider>
  );
};
