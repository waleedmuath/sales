import { zoneClock, type Clock } from '../../../Shared/time.ts'
import type { Env } from '../env.ts'
import { all, run } from './db.ts'
import { DEFAULT_BRAND, sanitizeBrand, type Brand } from '../../../Shared/brand/types.ts'

/** Settings of the whole chain. The owner changes them in Admin. */
export interface Settings {
  /** shown after every price */
  currency: string
  /** percent added on top of the menu prices at the till and in the guest's bill; 0 when prices include it */
  taxRate: number
  /** IANA time zone of the branches: their days, hours and reports follow it */
  tz: string
  /** the hours the café is open, for the owner's idle-hours view */
  openHour: number
  closeHour: number
  /** an hour with fewer orders than this counts as idle in the owner's insights */
  idleOrders: number
  /** how far from a branch (metres) a guest's phone may be to order; 0 turns the check off. Needs the branch's position. */
  presenceRadius: number
  /** how long a guest's table session lasts if nobody closes the table first */
  tableSessionMinutes: number
  /** a guest's order from the table waits for the cashier, who sends it to the kitchen; off: it goes straight to the kitchen */
  cashierFirst: boolean
  /** the venue's CliQ alias (Jordan's instant bank transfer); shown on the guest's bill. '' hides it. Recorded at the till as card (electronic) money */
  cliqAlias: string
  /** what a wallet pass says on the lock screen near a branch, when no nearby campaign is running */
  nearbyAr: string
  nearbyEn: string
  /** who the venue is: names, tagline, links, guest Wi-Fi default. Edited in Admin → Settings → Brand */
  brand: Brand
}

export const DEFAULT_SETTINGS: Settings = {
  currency: 'JD',
  taxRate: 0,
  tz: 'Asia/Amman',
  openHour: 7,
  closeHour: 24,
  idleOrders: 5,
  presenceRadius: 150,
  tableSessionMinutes: 180,
  cashierFirst: false,
  cliqAlias: '',
  nearbyAr: `أنت قريب من ${DEFAULT_BRAND.shortAr}. بطاقة الولاء جاهزة عند الكاشير`,
  nearbyEn: `You are near ${DEFAULT_BRAND.shortEn}. Your loyalty card is ready at the till`,
  brand: DEFAULT_BRAND
}

let cache: { at: number; value: Settings } | null = null

export async function getSettings(env: Env): Promise<Settings> {
  if (cache && Date.now() - cache.at < 30_000) return cache.value
  const rows = await all<{ key: string; value: string }>(env, 'SELECT key, value FROM settings')
  const value = { ...DEFAULT_SETTINGS }
  for (const r of rows) {
    if (!(r.key in value)) continue
    try { (value as Record<string, unknown>)[r.key] = JSON.parse(r.value) } catch { /* a broken value keeps the default */ }
    if (r.key === 'brand') value.brand = sanitizeBrand(value.brand)
  }
  cache = { at: Date.now(), value }
  return value
}

export async function saveSettings(env: Env, patch: Partial<Settings>): Promise<Settings> {
  const cur = await getSettings(env)
  const next = { ...cur }
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : null)
  const int = (v: unknown, min: number, max: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= min && n <= max ? n : null }
  if (str(patch.currency, 8)) next.currency = str(patch.currency, 8)!
  if (patch.taxRate !== undefined && Number(patch.taxRate) >= 0 && Number(patch.taxRate) <= 50) next.taxRate = Math.round(Number(patch.taxRate) * 100) / 100
  if (patch.tz !== undefined) {
    try { new Intl.DateTimeFormat('en', { timeZone: String(patch.tz) }); next.tz = String(patch.tz) } catch { /* unknown zone: kept as it was */ }
  }
  next.openHour = int(patch.openHour, 0, 23) ?? next.openHour
  next.closeHour = int(patch.closeHour, 1, 24) ?? next.closeHour
  next.idleOrders = int(patch.idleOrders, 0, 500) ?? next.idleOrders
  next.presenceRadius = int(patch.presenceRadius, 0, 5000) ?? next.presenceRadius
  next.tableSessionMinutes = int(patch.tableSessionMinutes, 30, 720) ?? next.tableSessionMinutes
  if (typeof patch.cashierFirst === 'boolean') next.cashierFirst = patch.cashierFirst
  if (str(patch.cliqAlias, 40) !== null) next.cliqAlias = str(patch.cliqAlias, 40)!.replace(/[^\p{L}\p{N}_.@+-]/gu, '')
  if (str(patch.nearbyAr, 120) !== null) next.nearbyAr = str(patch.nearbyAr, 120)!
  if (str(patch.nearbyEn, 120) !== null) next.nearbyEn = str(patch.nearbyEn, 120)!
  if (patch.brand !== undefined) next.brand = sanitizeBrand(patch.brand, cur.brand)
  for (const [k, v] of Object.entries(next)) {
    if (JSON.stringify(v) !== JSON.stringify((cur as unknown as Record<string, unknown>)[k])) {
      await run(env, 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', k, JSON.stringify(v))
    }
  }
  cache = { at: Date.now(), value: next }
  return next
}

/** The brand of the last settings read (every request reads them first), for code with no env at hand. */
export const currentBrand = (): Brand => cache?.value.brand ?? DEFAULT_BRAND

/** How money may be taken: cash or card anywhere, and "charge to the room" in a hotel. */
export async function payAllowed(env: Env, method: unknown): Promise<boolean> {
  if (method === 'cash' || method === 'card') return true
  return method === 'room' && (await getSettings(env)).brand.kind === 'hotel'
}

export async function clockOf(env: Env): Promise<Clock> {
  return zoneClock((await getSettings(env)).tz)
}

export const tax = (subtotal: number, s: Pick<Settings, 'taxRate'>) => Math.round(subtotal * s.taxRate * 10) / 1000
