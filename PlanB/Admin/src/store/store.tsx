import { DEFAULT_BRAND } from '@shared/brand/types.ts'
import { applyTheme } from '@shared/brand/theme.ts'
import { bootBrand } from '@shared/brand/boot.ts'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { D, type K } from '../lib/i18n'
import { fmtMoney } from '../lib/format'
import { api, ApiError, getToken, onSignedOut, setToken } from '../lib/api'
import { MENU_MAP } from '../data/menu'
import { addDays, rangeFor, prevRange, shiftAnchor, startOfDay } from '../lib/time'
import type { DataState, Lang, Period, Range, Settings, Theme } from '../types'
import { Ctx, type BranchInfo, type Services, type Store } from './context'
import { EMPTY, fromHistory, type History } from './state'

const UI_KEY = 'marouf.admin.ui.v1'
const SCOPE_KEY = 'planb.admin.scope.v1'

const DEFAULT_SETTINGS: Settings = { currency: 'JD', taxRate: 0, tz: 'Asia/Amman', openHour: 7, closeHour: 24, idleOrders: 5, presenceRadius: 150, tableSessionMinutes: 180, nearbyAr: '', nearbyEn: '', brand: bootBrand() }

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function save(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* storage full or blocked */ }
}

const DEFAULT_BRANCH_LIST: BranchInfo[] = [
  {
    id: 'test',
    ar: 'فرع التجربة',
    en: 'Test branch',
    address: 'شارع مكة، عمان',
    phone: '+962 6 000 0000',
    lat: null,
    lng: null,
    wifi: { ssid: DEFAULT_BRAND.wifiSsid, password: DEFAULT_BRAND.wifiPassword },
    mode: 'open',
    callKey: 'dev-call-key',
    created: Date.now() - 30 * 86400000,
    tables: Array.from({ length: 10 }, (_, i) => ({ id: String(i + 1).padStart(2, '0'), seats: i < 4 ? 2 : i < 8 ? 4 : 6 }))
  }
]

/**
 * The owner's console state: who is signed in, the chain's settings, the branches, and the history of
 * the period on screen (and the one before it), loaded from the Backend for one branch or all of them.
 */
export function StoreProvider({ children }: { children: ReactNode }) {
  const [signedIn, setSignedIn] = useState(() => !!getToken())
  const [services, setServices] = useState<Services | null>(null)
  const [settings, setSettingsState] = useState<Settings>(DEFAULT_SETTINGS)
  useEffect(() => { applyTheme({ ...DEFAULT_BRAND, ...settings.brand }, document, false) }, [settings.brand])
  const [branchList, setBranchList] = useState<BranchInfo[]>(() => DEFAULT_BRANCH_LIST)
  const [scope, setScopeState] = useState<string>(() => load<string>(SCOPE_KEY, 'all'))
  const [data, setData] = useState<DataState>(EMPTY)
  const [ui, setUi] = useState<{ lang: Lang; theme: Theme }>(() => ({ lang: 'ar', theme: 'light', ...load<Partial<{ lang: Lang; theme: Theme }>>(UI_KEY, {}) }))
  const [now, setNow] = useState(() => Date.now())
  const [toastMsg, setToastMsg] = useState('')
  const [link, setLink] = useState<Store['link']>({ online: false, received: 0, last: null })
  const [tick, setTick] = useState(0)

  const [period, setPeriod] = useState<Period>('week')
  const [anchor, setAnchor] = useState(() => Date.now())
  const [custom, setCustom] = useState<Range>(() => ({ from: addDays(startOfDay(Date.now()), -13), to: addDays(startOfDay(Date.now()), 1) }))

  const { lang, theme } = ui
  useEffect(() => {
    const root = document.documentElement
    root.setAttribute('lang', lang)
    root.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr')
    root.setAttribute('data-theme', theme)
    save(UI_KEY, ui)
  }, [lang, theme, ui])

  useEffect(() => onSignedOut(() => setSignedIn(false)), [])

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    if (!toastMsg) return
    const id = setTimeout(() => setToastMsg(''), 3200)
    return () => clearTimeout(id)
  }, [toastMsg])

  const t = useCallback((key: K, params?: Record<string, string | number>) => {
    const pair = D[key]
    let s = pair ? pair[lang === 'ar' ? 0 : 1] : String(key)
    if (params) s = s.replace(/\{(\w+)\}/g, (m, k: string) => (params[k] !== undefined ? String(params[k]) : m))
    return s
  }, [lang])

  // the console's own account: the services that are set up, the chain's settings, the branches
  const reloadBranches = useCallback(async () => {
    const r = await api<{ branches: BranchInfo[] }>('/api/admin/branches')
    setBranchList(r.branches)
  }, [])
  useEffect(() => {
    if (!signedIn) return
    void api<{ phone: string; services: Services }>('/api/admin/me').then(r => setServices(r.services)).catch(() => {})
    void api<Settings>('/api/admin/settings').then(s => setSettingsState(s)).catch(() => {})
    void reloadBranches().catch(() => {})
  }, [signedIn, reloadBranches])

  const range = useMemo(() => rangeFor(period, anchor, custom), [period, anchor, custom])
  const prevFull = useMemo(() => prevRange(period, range), [period, range])
  // while a period is still running, compare it with the same elapsed slice of the previous one
  const prev = useMemo(() => {
    const elapsed = Math.min(range.to, now) - range.from
    if (elapsed >= range.to - range.from) return prevFull
    return { from: prevFull.from, to: Math.min(prevFull.to, prevFull.from + Math.max(0, elapsed)) }
  }, [prevFull, range, now])
  const shift = useCallback((dir: -1 | 1) => setAnchor(a => shiftAnchor(period, a, dir)), [period])

  // the history of the period on screen and the one before, for one branch or all of them
  const want = `${Math.min(prevFull.from, range.from)}-${range.to}-${scope}`
  const wantRef = useRef(want)
  wantRef.current = want
  useEffect(() => {
    if (!signedIn) return
    const from = Math.min(prevFull.from, range.from)
    const mine = want
    const run = async () => {
      try {
        const h = await api<History>(`/api/admin/history?from=${from}&to=${range.to}${scope !== 'all' ? `&branch=${encodeURIComponent(scope)}` : ''}`)
        if (wantRef.current !== mine) return
        setData(fromHistory(h))
        setLink(l => ({ online: true, received: h.orders.length, last: Date.now() || l.last }))
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return
        setLink(l => ({ ...l, online: false }))
      }
    }
    void run()
    const id = setInterval(run, 60_000)
    return () => clearInterval(id)
    // the range is in `want`
  }, [signedIn, want, tick])

  const name = useCallback((x: { ar: string; en: string }) => (lang === 'ar' ? x.ar : x.en), [lang])
  const money = useCallback((n: number) => fmtMoney(n, settings.currency), [settings.currency])
  const itemName = useCallback((id: string) => (MENU_MAP[id] ? (lang === 'ar' ? MENU_MAP[id].ar : MENU_MAP[id].en) : id), [lang])
  const ingName = useCallback((id: string) => { const i = data.ing[id]; return i ? (lang === 'ar' ? i.ar : i.en) : id }, [data.ing, lang])
  const branchName = useCallback((id: string) => { const b = branchList.find(x => x.id === id); return b ? (lang === 'ar' ? b.ar : b.en) : id }, [branchList, lang])

  const setSettings = useCallback((p: Partial<Settings>) => {
    setSettingsState(cur => ({ ...cur, ...p }))
    void api<Settings>('/api/admin/settings', { method: 'PUT', body: p }).then(s => setSettingsState(s)).catch(() => setToastMsg(D.saveFailed[lang === 'ar' ? 0 : 1]))
  }, [lang])

  const setScope = useCallback((s: string) => { setScopeState(s); save(SCOPE_KEY, s) }, [])
  const toast = useCallback((msg: string) => setToastMsg(msg), [])
  const reload = useCallback(() => setTick(n => n + 1), [])

  const signIn = useCallback((token: string) => { setToken(token); setSignedIn(true) }, [])
  const signOut = useCallback(() => {
    void api('/api/auth/logout', { body: {} }).catch(() => {})
    setToken(null)
    setSignedIn(false)
    setData(EMPTY)
  }, [])

  const value: Store = {
    data, now, settings, setSettings, lang, setLang: l => setUi(u => ({ ...u, lang: l })), theme, setTheme: th => setUi(u => ({ ...u, theme: th })),
    t, name, money, itemName, ingName, branchName,
    period, setPeriod, anchor, setAnchor, shift, custom, setCustom, range, prev, prevFull,
    scope, setScope, branchList, reloadBranches, reload,
    signedIn, signIn, signOut, services,
    link, toastMsg, toast
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
