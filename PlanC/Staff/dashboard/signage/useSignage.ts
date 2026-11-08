import { useCallback, useEffect, useRef, useState } from 'react'
import type { SignageConfig, SignageState } from '@shared/signage/types.ts'
import { callEvent, upload as uploadFile } from '../../shared/api'
import { setManagerAuth, useManagerAuth } from '../../shared/manager'
import { usePolled } from '../../shared/usePolled'

export type SaveState = 'idle' | 'saving' | 'error'

const SAVE_DELAY_MS = 500
const RETRY_MS = 5000

/**
 * The screens' setup for the control page. What the Backend holds is shown live; once someone edits,
 * their copy leads and is saved in the background, and the Backend's copy is taken again only when
 * nothing of theirs is waiting. Last save wins if two managers edit at once. The manager is the one the
 * page's gate already checked.
 */
export function useSignage() {
  const { data, online, refresh } = usePolled<SignageState>('api/signage', 2500)
  const [cfg, setCfg] = useState<SignageConfig | null>(null)
  const auth = useManagerAuth()
  const [save, setSave] = useState<SaveState>('idle')

  const cfgRef = useRef<SignageConfig | null>(null)
  const authRef = useRef(auth)
  const rev = useRef(0)
  const edits = useRef(0)
  const saved = useRef(0)
  const inflight = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => { authRef.current = auth }, [auth])

  // take the Backend's version whenever it has moved on and we have nothing of our own waiting
  useEffect(() => {
    if (!data || data.rev === rev.current || edits.current !== saved.current || inflight.current) return
    rev.current = data.rev
    const next = { contents: data.contents, screens: data.screens }
    cfgRef.current = next
    setCfg(next)
  }, [data])

  const flush: () => Promise<void> = useCallback(async () => {
    const a = authRef.current
    const c = cfgRef.current
    if (!a || !c || inflight.current) return
    inflight.current = true
    setSave('saving')
    const sent = edits.current
    const { status, body } = await callEvent<{ rev: number }>('signage.save', { ...c, ...a })
    inflight.current = false
    if (status === 200 && body) {
      rev.current = body.rev
      saved.current = sent
      setSave('idle')
      if (edits.current !== sent) void flush()
      return
    }
    setSave('error')
    if (status === 403 || status === 404) setManagerAuth(null)
    else timer.current = setTimeout(() => { void flush() }, RETRY_MS)
  }, [])

  useEffect(() => () => clearTimeout(timer.current), [])

  const edit = useCallback((change: (c: SignageConfig) => SignageConfig) => {
    if (!authRef.current || !cfgRef.current) return
    const next = change(cfgRef.current)
    cfgRef.current = next
    setCfg(next)
    edits.current++
    clearTimeout(timer.current)
    timer.current = setTimeout(() => { void flush() }, SAVE_DELAY_MS)
  }, [flush])

  /** Skip, restart and identify act on the Backend's clock, so they are sent at once and the answer is re-read. */
  const act = useCallback(async (type: 'signage.skip' | 'signage.restart' | 'signage.identify', extra: object = {}) => {
    const a = authRef.current
    if (!a) return false
    const { status } = await callEvent(type, { ...extra, ...a })
    if (status === 403 || status === 404) setManagerAuth(null)
    await refresh()
    return status === 200
  }, [refresh])

  /** Sends a video or picture to the Backend (R2) and resolves to its address, or null. */
  const upload = useCallback(async (file: File): Promise<{ url: string; kind: 'video' | 'image' } | null> => {
    const a = authRef.current
    if (!a) return null
    const res = await uploadFile(`/api/media?name=${encodeURIComponent(file.name)}`, file, { 'x-staff-id': a.staffId, 'x-pin': a.pin })
    if (res.status !== 200 || !res.body?.src) return null
    return { url: res.body.src, kind: file.type.startsWith('video') ? 'video' : 'image' }
  }, [])

  return { data, online, cfg, auth, save, edit, act, upload, refresh }
}
