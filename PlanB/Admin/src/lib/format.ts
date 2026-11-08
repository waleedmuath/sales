import type { Lang, Unit } from '../types'

const nf1 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 })

export const fmtDec = (n: number) => nf1.format(n)

export const fmtMoney = (n: number, cur: string) =>
  `${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`

/** 12,430 -> 12.4K, for tiles and axis ticks. */
export function compact(n: number): string {
  const a = Math.abs(n)
  if (a >= 1_000_000) return `${nf1.format(n / 1_000_000)}M`
  if (a >= 10_000) return `${nf1.format(n / 1000)}K`
  if (a >= 1000) return `${nf1.format(n / 1000)}K`
  return nf1.format(n)
}

export const fmtPct = (x: number) => `${nf1.format(x * 100)}%`

const UNIT_LABEL: Record<Lang, Record<Unit, string>> = {
  ar: { g: 'غ', ml: 'مل', pcs: 'قطعة' },
  en: { g: 'g', ml: 'ml', pcs: 'pcs' }
}

/** Quantity with a unit that scales: 12,500 g -> 12.5 kg. */
export function fmtQty(n: number, unit: Unit, lang: Lang): string {
  if (unit === 'g' && Math.abs(n) >= 1000) return `${nf1.format(n / 1000)} ${lang === 'ar' ? 'كغ' : 'kg'}`
  if (unit === 'ml' && Math.abs(n) >= 1000) return `${nf1.format(n / 1000)} ${lang === 'ar' ? 'لتر' : 'L'}`
  return `${nf1.format(n)} ${UNIT_LABEL[lang][unit]}`
}

const locale = (lang: Lang) => (lang === 'ar' ? 'ar-u-nu-latn' : 'en-GB')

export const fmtDate = (ts: number, lang: Lang) =>
  new Date(ts).toLocaleDateString(locale(lang), { weekday: 'short', day: 'numeric', month: 'short' })

export const fmtDateLong = (ts: number, lang: Lang) =>
  new Date(ts).toLocaleDateString(locale(lang), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

export const fmtMonth = (ts: number, lang: Lang) =>
  new Date(ts).toLocaleDateString(locale(lang), { month: 'long', year: 'numeric' })

export const hourLabel = (h: number) => `${String(h % 24).padStart(2, '0')}:00`

export const dayName = (dow: number, lang: Lang) =>
  new Date(2024, 0, 7 + dow).toLocaleDateString(locale(lang), { weekday: 'long' })

export const dayNameShort = (dow: number, lang: Lang) =>
  new Date(2024, 0, 7 + dow).toLocaleDateString(locale(lang), { weekday: 'short' })

export function ago(ts: number, now: number, lang: Lang): string {
  const m = Math.max(0, Math.round((now - ts) / 60000))
  if (m < 1) return lang === 'ar' ? 'الآن' : 'now'
  if (m < 60) return lang === 'ar' ? `منذ ${m} د` : `${m}m ago`
  const h = Math.round(m / 60)
  if (h < 24) return lang === 'ar' ? `منذ ${h} س` : `${h}h ago`
  const d = Math.round(h / 24)
  return lang === 'ar' ? `منذ ${d} يوم` : `${d}d ago`
}

export function csv(rows: (string | number)[][]): string {
  const esc = (v: string | number) => {
    const s = String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  // BOM so Excel reads Arabic correctly
  return '﻿' + rows.map(r => r.map(esc).join(',')).join('\n')
}

export function download(name: string, content: string, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}
