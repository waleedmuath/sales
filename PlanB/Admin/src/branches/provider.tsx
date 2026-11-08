import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { BranchSummary } from '@shared/branch/types.ts'
import { api, ApiError } from '../lib/api'
import { useRoute } from '../lib/route'
import { useStore } from '../store/context'
import type { Range } from '../types'
import { BranchesCtx, type BranchState, type BranchStatus } from './context'

const POLL_MS = 30_000
/** a branch that answered this recently still counts as reporting if one request fails */
const GRACE_MS = 90_000

interface Fetched { status: BranchStatus; summary?: BranchSummary }

async function fetchSummary(id: string, range: Range, prev: Range | null): Promise<Fetched> {
  const qs = new URLSearchParams({ from: String(range.from), to: String(range.to) })
  if (prev && prev.to > prev.from) { qs.set('pfrom', String(prev.from)); qs.set('pto', String(prev.to)) }
  try {
    const body = await api<BranchSummary>(`/api/admin/branches/${encodeURIComponent(id)}/summary?${qs}`)
    return body && body.v === 1 && body.current && Array.isArray(body.byDay) ? { status: 'ok', summary: body } : { status: 'offline' }
  } catch (e) {
    return { status: e instanceof ApiError && e.status === 400 ? 'bad' : 'offline' }
  }
}

interface Result { key: string; status: BranchStatus; summary: BranchSummary | null; at: number | null }

/**
 * Asks the Backend for every branch's numbers for the period on screen, while the branches pages are
 * open, and again every half minute. Numbers of another period are never shown as if they were this one's.
 */
export function BranchesProvider({ children }: { children: ReactNode }) {
  const { range, prev, branchList, lang } = useStore()
  const [route] = useRoute()
  const [results, setResults] = useState<Record<string, Result>>({})
  const [tick, setTick] = useState(0)
  const entries = useMemo(() => branchList.map(b => ({ id: b.id, name: lang === 'ar' ? b.ar : b.en })), [branchList, lang])

  const key = `${range.from}-${range.to}-${prev.from}-${prev.to}`
  const keyRef = useRef(key)
  keyRef.current = key
  const active = route === 'branches'

  useEffect(() => {
    if (!active) return
    let gone = false
    const run = async () => {
      const mine = keyRef.current
      await Promise.all(entries.map(async entry => {
        const got = await fetchSummary(entry.id, range, prev)
        if (gone || keyRef.current !== mine) return
        const now = Date.now()
        setResults(all => {
          const before = all[entry.id]
          if (got.status === 'ok' && got.summary) return { ...all, [entry.id]: { key: mine, status: 'ok', summary: got.summary, at: now } }
          // a failed request keeps what came last for this period, and still counts while it is recent
          const keep = before?.key === mine ? before : null
          const fresh = keep?.at !== null && keep?.at !== undefined && now - keep.at < GRACE_MS && got.status === 'offline'
          return { ...all, [entry.id]: { key: mine, status: fresh ? 'ok' : got.status, summary: keep?.summary ?? null, at: keep?.at ?? null } }
        })
      }))
    }
    void run()
    const id = setInterval(() => { void run() }, POLL_MS)
    return () => { gone = true; clearInterval(id) }
    // range and prev change only with `key`
  }, [active, entries, key, tick])

  const branches = useMemo<BranchState[]>(() => entries.map(entry => {
    const r = results[entry.id]
    if (!r || r.key !== key) return { entry, status: 'loading', summary: null, at: null }
    return { entry, status: r.status, summary: r.summary, at: r.at }
  }), [entries, results, key])

  const reporting = useMemo(() => branches.filter(b => b.status === 'ok' && b.summary), [branches])
  const reload = useCallback(() => setTick(n => n + 1), [])

  const value = useMemo(() => ({ branches, reporting, reload }), [branches, reporting, reload])
  return <BranchesCtx.Provider value={value}>{children}</BranchesCtx.Provider>
}
