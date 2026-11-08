import { createContext, useContext } from 'react'
import type { K } from '../lib/i18n'
import type { DataState, Lang, Period, Range, Settings, Theme } from '../types'

/** A branch as the owner manages it (GET /api/admin/branches). */
export interface BranchInfo {
  id: string
  ar: string
  en: string
  address: string | null
  phone: string | null
  lat: number | null
  lng: number | null
  wifi: { ssid: string; password: string } | null
  mode: string
  callKey: string
  created: number
  tables: { id: string; seats: number }[]
}

/** Which outside services the Backend can use (its secrets): the owner's console says what is missing. */
export interface Services { sms: boolean; apple: boolean; google: boolean; apns: boolean; publicUrl: string }

export interface Store {
  data: DataState
  now: number
  settings: Settings
  setSettings: (p: Partial<Settings>) => void
  lang: Lang
  setLang: (l: Lang) => void
  theme: Theme
  setTheme: (t: Theme) => void
  t: (key: K, params?: Record<string, string | number>) => string
  name: (x: { ar: string; en: string }) => string
  money: (n: number) => string
  itemName: (id: string) => string
  ingName: (id: string) => string
  branchName: (id: string) => string
  period: Period
  setPeriod: (p: Period) => void
  anchor: number
  shift: (dir: -1 | 1) => void
  setAnchor: (ts: number) => void
  custom: Range
  setCustom: (r: Range) => void
  range: Range
  /** the previous period, cut to the same elapsed time when the current one is still running */
  prev: Range
  prevFull: Range
  /** the branch the analysis pages show, or 'all' */
  scope: string
  setScope: (s: string) => void
  branchList: BranchInfo[]
  reloadBranches: () => Promise<void>
  /** reads the period's history again */
  reload: () => void
  signedIn: boolean
  signIn: (token: string) => void
  signOut: () => void
  services: Services | null
  link: { online: boolean; received: number; last: number | null }
  toastMsg: string
  toast: (msg: string) => void
}

export const Ctx = createContext<Store | null>(null)

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStore outside StoreProvider')
  return s
}
