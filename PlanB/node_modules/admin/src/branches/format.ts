import { useCallback } from 'react'
import type { BranchState, BranchStatus } from './context'
import type { Metric } from './compare'
import { dayNameShort, fmtDec, fmtPct } from '../lib/format'
import { addDays } from '../lib/time'
import { useStore } from '../store/context'
import type { K } from '../lib/i18n'
import type { Lang } from '../types'

/** A colour for each branch, in the order they were added, so a branch keeps its colour on every chart. */
export const branchColor = (index: number) => `var(--s${(index % 8) + 1})`

/** The name to show for a branch, in the console's language. */
export const branchName = (b: BranchState) => b.entry.name || b.summary?.branch.name || b.entry.id

export const STATUS_KEY: Record<BranchStatus, K> = {
  loading: 'brStatus_loading', ok: 'brStatus_ok', offline: 'brStatus_offline', bad: 'brStatus_bad'
}

export const statusTone = (s: BranchStatus): 'ok' | 'bad' | 'warn' | 'mute' => (s === 'ok' ? 'ok' : s === 'loading' ? 'mute' : s === 'offline' ? 'bad' : 'warn')

const MODE_KEYS: Record<string, K> = { open: 'brMode_open', rush: 'brMode_rush', closing: 'brMode_closing', closed: 'brMode_closed' }
export const modeKey = (mode: string): K | null => MODE_KEYS[mode] ?? null

/** Labels for each day of a period: weekday and date for a short one, the date alone for a long one. */
export function dayLabels(from: number, n: number, lang: Lang): string[] {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(addDays(from, i))
    const date = `${d.getDate()}/${d.getMonth() + 1}`
    return n <= 8 ? `${dayNameShort(d.getDay(), lang)} ${date}` : date
  })
}

/** Formats a metric's value the way its kind needs it; no value is a dash. */
export function useMetricText() {
  const { money } = useStore()
  return useCallback((m: Metric, v: number | null) => (v === null ? '—' : m.kind === 'money' ? money(v) : m.kind === 'pct' ? fmtPct(v) : fmtDec(v)), [money])
}

export const hours = (minutes: number) => fmtDec(Math.round((minutes / 60) * 10) / 10)
