import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import type { Language, ThemeMode, UserPrefs, UserProfile, SheetType, PagerStatus } from '../types';
import { CAFE, DEFAULT_PROFILE, PREF_KEY, PROFILE_KEY, THEMES } from '../constants/cafe';
import { I18N } from '../constants/i18n';
import { storage } from '../services/storage';
import { bridge, type RemotePager } from '../services/bridge';
import { sfx } from '../utils/sfx';
import { buzz, initials } from '../utils/helpers';
import { AppContext } from './AppContextValue';

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // 1. Initial Preferences
  const [prefs, setPrefsState] = useState<UserPrefs>(() => {
    const saved = storage.get<Partial<UserPrefs>>(PREF_KEY, {});
    let lang: Language = saved.lang || 'en';
    if (!saved.lang && typeof window !== 'undefined') {
      try {
        const q = (new URLSearchParams(window.location.search).get('lang') || '').toLowerCase();
        if (q === 'ar' || q === 'en') lang = q as Language;
      } catch {}
    }
    const theme: ThemeMode = (saved.theme && THEMES.includes(saved.theme as ThemeMode)) ? (saved.theme as ThemeMode) : 'dark';
    const sound = saved.sound !== false;
    const vib = saved.vib !== false;
    return { theme, lang, sound, vib };
  });

  // Sync SFX state
  useEffect(() => {
    sfx.setEnabled(prefs.sound);
  }, [prefs.sound]);

  // Apply Theme & Language to document
  useEffect(() => {
    const root = document.documentElement;
    // Theme
    if (prefs.theme === 'auto') {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', prefs.theme);
    }

    // Language
    root.setAttribute('lang', prefs.lang);
    root.setAttribute('dir', prefs.lang === 'ar' ? 'rtl' : 'ltr');
  }, [prefs.theme, prefs.lang]);

  const setTheme = useCallback((theme: ThemeMode, fromEl?: HTMLElement | null) => {
    setPrefsState(prev => {
      const next = { ...prev, theme };
      storage.set(PREF_KEY, next);
      return next;
    });

    sfx.tap();
    buzz(6, prefs.vib);

    // If startViewTransition is available and not reduced motion, trigger smooth transition
    if (
      typeof document !== 'undefined' &&
      'startViewTransition' in document &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      try {
        const root = document.documentElement;
        if (fromEl) {
          const r = fromEl.getBoundingClientRect();
          const x = r.left + r.width / 2;
          const y = r.top + r.height / 2;
          const rad = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
          root.style.setProperty('--vt-x', `${x.toFixed(1)}px`);
          root.style.setProperty('--vt-y', `${y.toFixed(1)}px`);
          root.style.setProperty('--vt-r', `${rad.toFixed(1)}px`);
        }
        (document as unknown as { startViewTransition: (fn: () => void) => void }).startViewTransition(() => {
          if (theme === 'auto') root.removeAttribute('data-theme');
          else root.setAttribute('data-theme', theme);
        });
      } catch {}
    }
  }, [prefs.vib]);

  const setLang = useCallback((lang: Language) => {
    setPrefsState(prev => {
      const next = { ...prev, lang };
      storage.set(PREF_KEY, next);
      return next;
    });
    sfx.swap();
    buzz(8, prefs.vib);
  }, [prefs.vib]);

  const setSound = useCallback((sound: boolean) => {
    setPrefsState(prev => {
      const next = { ...prev, sound };
      storage.set(PREF_KEY, next);
      return next;
    });
    sfx.setEnabled(sound);
    if (sound) {
      sfx.unlock();
      sfx.toggle(true);
    }
  }, []);

  const setVib = useCallback((vib: boolean) => {
    setPrefsState(prev => {
      const next = { ...prev, vib };
      storage.set(PREF_KEY, next);
      return next;
    });
    buzz(20, vib);
  }, []);

  const isAr = prefs.lang === 'ar';

  const t = useCallback(
    (key: string, params?: Record<string, string | number>): string => {
      const dict = I18N[prefs.lang] || I18N.en;
      let text = (key in dict ? dict[key] : I18N.en[key]) || key;
      if (params) {
        text = text.replace(/\{(\w+)\}/g, (match, paramKey) => {
          return params[paramKey] != null ? String(params[paramKey]) : match;
        });
      }
      return text;
    },
    [prefs.lang]
  );

  const L = useCallback(
    <T extends { en: string; ar: string }>(obj?: T | null): string => {
      if (!obj) return '';
      return isAr ? obj.ar || obj.en : obj.en;
    },
    [isAr]
  );

  // 2. Profile State
  const [profile, setProfileState] = useState<UserProfile>(() => {
    const saved = storage.get<Partial<UserProfile>>(PROFILE_KEY, {});
    return {
      name: saved.name !== undefined ? saved.name : DEFAULT_PROFILE.name,
      phone: typeof saved.phone === 'string' ? saved.phone : DEFAULT_PROFILE.phone,
      birthday: typeof saved.birthday === 'string' ? saved.birthday : DEFAULT_PROFILE.birthday,
      allergies: Array.isArray(saved.allergies) ? saved.allergies : DEFAULT_PROFILE.allergies,
      milk: saved.milk || DEFAULT_PROFILE.milk,
      sweet: saved.sweet || DEFAULT_PROFILE.sweet
    };
  });

  const updateProfile = useCallback((partial: Partial<UserProfile>) => {
    setProfileState(prev => {
      const next = { ...prev, ...partial };
      storage.set(PROFILE_KEY, next);
      return next;
    });
  }, []);

  const displayName = useMemo(() => {
    return profile.name === null ? t('sampleName') : profile.name || t('guest');
  }, [profile.name, t]);

  const userInitials = useMemo(() => {
    return initials(displayName);
  }, [displayName]);

  // 3. Table Number
  const [tableNumber] = useState<string>(() => {
    try {
      const q = new URLSearchParams(window.location.search).get('t');
      if (q && q.trim()) return q.trim();
    } catch {}
    return CAFE.table;
  });

  // 4. Pager System
  const [pagerStart, setPagerStart] = useState<number>(() => Date.now());
  const [pagerDone, setPagerDone] = useState<boolean>(false);
  const [pagerAlerted, setPagerAlerted] = useState<boolean>(false);
  const [notifVisible, setNotifVisible] = useState<boolean>(false);

  // The order the staff entered for this table on the Admin dashboard, when it is reachable.
  // It overrides the demo timer; once one has been seen, the demo order never comes back by itself.
  const [remote, setRemote] = useState<RemotePager | null>(null);
  const [remoteSeen, setRemoteSeen] = useState<boolean>(false);
  const lastRemoteNo = useRef<number | null>(null);
  const collectedNo = useRef<number | null>(null);

  useEffect(() => {
    if (!bridge.enabled) return;
    let alive = true;
    const poll = async () => {
      const r = await bridge.pager(tableNumber);
      if (!alive) return;
      if (r && r.no === collectedNo.current) {
        setRemote(null);
        return;
      }
      if (r) {
        setRemoteSeen(true);
        // a new order for this table rings the pager again
        if (r.no !== lastRemoteNo.current) {
          lastRemoteNo.current = r.no;
          setPagerAlerted(false);
          setPagerDone(false);
          setNotifVisible(false);
        }
      }
      setRemote(r);
    };
    void poll();
    const id = setInterval(poll, 3000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [tableNumber]);

  // tell the dashboard that this table was opened, once per visit
  useEffect(() => {
    try {
      if (sessionStorage.getItem('marouf.scan')) return;
      sessionStorage.setItem('marouf.scan', '1');
    } catch {}
    bridge.emit('scan', { table: tableNumber });
  }, [tableNumber]);

  const getCalculatedStatus = useCallback((): PagerStatus => {
    if (remote) return remote.status;
    if (pagerDone || remoteSeen) return 'done';
    const elapsed = (Date.now() - pagerStart) / 1000;
    if (elapsed < CAFE.pager.receivedFor) return 'received';
    if (elapsed < CAFE.pager.readyAfter) return 'preparing';
    return 'ready';
  }, [pagerDone, pagerStart, remote, remoteSeen]);

  const [pagerStatus, setPagerStatus] = useState<PagerStatus>(getCalculatedStatus);

  useEffect(() => {
    const timer = setInterval(() => {
      const cur = getCalculatedStatus();
      setPagerStatus(cur);
      if (cur === 'ready' && !pagerAlerted) {
        setPagerAlerted(true);
        setNotifVisible(true);
        sfx.ready();
        buzz(150, prefs.vib);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [getCalculatedStatus, pagerAlerted, prefs.vib]);

  const dismissNotif = useCallback(() => {
    setNotifVisible(false);
  }, []);

  const restartDemoOrder = useCallback(() => {
    setRemoteSeen(false);
    setPagerStart(Date.now());
    setPagerDone(false);
    setPagerAlerted(false);
    setNotifVisible(false);
    setPagerStatus('received');
    buzz(8, prefs.vib);
  }, [prefs.vib]);

  const markOrderCollected = useCallback(() => {
    if (remote) {
      collectedNo.current = remote.no;
      bridge.emit('collected', { table: tableNumber, no: remote.no });
      setRemote(null);
    }
    setPagerDone(true);
    setNotifVisible(false);
    setPagerStatus('done');
    sfx.success();
    buzz(10, prefs.vib);
  }, [prefs.vib, remote, tableNumber]);

  // 5. Bottom Sheets Navigation
  const [activeSheet, setActiveSheet] = useState<SheetType | null>(null);
  const [sheetHistory, setSheetHistory] = useState<SheetType[]>([]);
  const [sheetContext, setSheetContext] = useState<Record<string, unknown>>({});

  // Keep a ref in sync so openSheet can read the current value without stale closure
  const activeSheetRef = useRef<SheetType | null>(null);
  useEffect(() => {
    activeSheetRef.current = activeSheet;
  }, [activeSheet]);

  const openSheet = useCallback((sheet: SheetType, context: Record<string, unknown> = {}) => {
    setSheetHistory(prev => {
      const currentSheet = activeSheetRef.current;
      if (currentSheet && currentSheet !== sheet) {
        return [...prev, currentSheet];
      }
      return prev;
    });
    setActiveSheet(sheet);
    setSheetContext(context);
    sfx.open();
    buzz(6, prefs.vib);
  }, [prefs.vib]);

  const closeSheet = useCallback(() => {
    setActiveSheet(null);
    setSheetHistory([]);
    setSheetContext({});
    sfx.close();
    buzz(4, prefs.vib);
  }, [prefs.vib]);

  const sheetBack = useCallback(() => {
    setSheetHistory(prev => {
      if (!prev.length) {
        closeSheet();
        return [];
      }
      const nextHistory = [...prev];
      const last = nextHistory.pop()!;
      setActiveSheet(last);
      sfx.swap(true);
      return nextHistory;
    });
  }, [closeSheet]);

  // 6. Profile Modal (Circular Reveal)
  const [profileModalOpen, setProfileModalOpen] = useState<boolean>(false);
  const [profileModalClosing, setProfileModalClosing] = useState<boolean>(false);
  const [profileOrigin, setProfileOrigin] = useState<{ x: number; y: number; r: number }>({
    x: typeof window !== 'undefined' ? window.innerWidth / 2 : 200,
    y: typeof window !== 'undefined' ? window.innerHeight / 2 : 300,
    r: 800
  });

  const openProfileModal = useCallback((fromEl?: HTMLElement | null) => {
    if (fromEl) {
      const r = fromEl.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const W = window.innerWidth;
      const H = window.innerHeight;
      const maxR = Math.ceil(Math.hypot(Math.max(x, W - x), Math.max(y, H - y)) + 24);
      setProfileOrigin({ x, y, r: maxR });
    }
    setProfileModalClosing(false);
    setProfileModalOpen(true);
    sfx.page();
    buzz(12, prefs.vib);
  }, [prefs.vib]);

  const closeProfileModal = useCallback(() => {
    setProfileModalClosing(true);
    setActiveSheet(null);
    setSheetHistory([]);
    setSheetContext({});
    sfx.back();
    buzz(6, prefs.vib);
    setTimeout(() => {
      setProfileModalOpen(false);
      setProfileModalClosing(false);
    }, 550);
  }, [prefs.vib]);

  // 7. Toast
  const [toastMsg, setToastMsg] = useState<string>('');
  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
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
        profile,
        updateProfile,
        displayName,
        userInitials,
        tableNumber,
        pagerStatus,
        notifVisible,
        dismissNotif,
        restartDemoOrder,
        markOrderCollected,
        activeSheet,
        sheetHistory,
        sheetContext,
        openSheet,
        closeSheet,
        sheetBack,
        profileModalOpen,
        profileModalClosing,
        profileOrigin,
        openProfileModal,
        closeProfileModal,
        toastMsg,
        showToast,
        getBestScore,
        setBestScore
      }}
    >
      {children}
    </AppContext.Provider>
  );
};
