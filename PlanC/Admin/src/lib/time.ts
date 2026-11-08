import type { Period, Range } from '../types'

export const MIN = 60_000
export const HOUR = 3_600_000
export const DAY = 86_400_000

/** Weeks start on Sunday. */
export const WEEK_START = 0

export const startOfDay = (ts: number) => {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export const addDays = (ts: number, n: number) => {
  const d = new Date(ts)
  d.setDate(d.getDate() + n)
  return d.getTime()
}

export const startOfWeek = (ts: number) => {
  const d = new Date(startOfDay(ts))
  d.setDate(d.getDate() - ((d.getDay() - WEEK_START + 7) % 7))
  return d.getTime()
}

export const startOfMonth = (ts: number) => {
  const d = new Date(startOfDay(ts))
  d.setDate(1)
  return d.getTime()
}

export const addMonths = (ts: number, n: number) => {
  const d = new Date(startOfMonth(ts))
  d.setMonth(d.getMonth() + n)
  return d.getTime()
}

export function rangeFor(period: Period, anchor: number, custom: Range): Range {
  if (period === 'day') { const f = startOfDay(anchor); return { from: f, to: addDays(f, 1) } }
  if (period === 'week') { const f = startOfWeek(anchor); return { from: f, to: addDays(f, 7) } }
  if (period === 'month') { const f = startOfMonth(anchor); return { from: f, to: addMonths(f, 1) } }
  return custom
}

/** Move the anchor one period back (-1) or forward (+1). */
export function shiftAnchor(period: Period, anchor: number, dir: -1 | 1): number {
  if (period === 'day') return addDays(anchor, dir)
  if (period === 'week') return addDays(anchor, 7 * dir)
  if (period === 'month') return addMonths(anchor, dir)
  return anchor
}

/** The period right before `r`, used for "vs previous" comparisons. */
export function prevRange(period: Period, r: Range): Range {
  if (period === 'month') return { from: addMonths(r.from, -1), to: r.from }
  const span = Math.round((r.to - r.from) / DAY)
  return { from: addDays(r.from, -span), to: r.from }
}

export type Bucket = 'hour' | 'day'
export const bucketFor = (r: Range): Bucket => (r.to - r.from <= DAY + HOUR ? 'hour' : 'day')

const two = (n: number) => String(n).padStart(2, '0')
/** Local calendar date as yyyy-mm-dd, the format date inputs use. */
export const isoDate = (ts: number) => { const d = new Date(ts); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` }
export const parseIso = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).getTime() }

export const inRange =(ts: number, r: Range) => ts >= r.from && ts < r.to
export const daysIn = (r: Range) => Math.max(1, Math.round((r.to - r.from) / DAY))
