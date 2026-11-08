import { useCallback, useEffect, useRef, useState } from 'react'
import type { AudioConfig, AudioState, ControlAction } from '@shared/audio/types.ts'
import { callEvent, upload as uploadFile } from '../../shared/api'
import { setManagerAuth, useManagerAuth } from '../../shared/manager'
import { usePolled } from '../../shared/usePolled'

export type SaveState = 'idle' | 'saving' | 'error'

const SAVE_DELAY_MS = 500
const RETRY_MS = 5000

export interface Command { zone: number | 'all'; action: ControlAction; value?: number; playlistId?: string }

/**
 * The sound system for the control page. The setup (tracks, playlists, zones) is edited here and saved in
 * the background like the screens' setup; the live commands (play, volume, next) are sent at once and the
 * answer is read again, because they act on the Backend's state and not on this page's copy.
 */
export function useAudio() {
  const { data, online, refresh } = usePolled<AudioState>('api/audio', 2000)
  const [cfg, setCfg] = useState<AudioConfig | null>(null)
  const auth = useManagerAuth()
  const [save, setSave] = useState<SaveState>('idle')

  const cfgRef = useRef<AudioConfig | null>(null)
  const authRef = useRef(auth)
  const edits = useRef(0)
  const saved = useRef(0)
  const inflight = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => { authRef.current = auth }, [auth])

  // take the Backend's setup whenever we have nothing of our own waiting to be saved
  useEffect(() => {
    if (!data || edits.current !== saved.current || inflight.current) return
    const next = { tracks: data.tracks, playlists: data.playlists, zones: data.zones }
    if (JSON.stringify(next) === JSON.stringify(cfgRef.current)) return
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
    const { status } = await callEvent('audio.save', { ...c, ...a })
    inflight.current = false
    if (status === 200) {
      saved.current = sent
      setSave('idle')
      if (edits.current !== sent) void flush()
      else void refresh()
      return
    }
    setSave('error')
    if (status === 403 || status === 404) setManagerAuth(null)
    else timer.current = setTimeout(() => { void flush() }, RETRY_MS)
  }, [refresh])

  useEffect(() => () => clearTimeout(timer.current), [])

  const edit = useCallback((change: (c: AudioConfig) => AudioConfig) => {
    if (!authRef.current || !cfgRef.current) return
    const next = change(cfgRef.current)
    cfgRef.current = next
    setCfg(next)
    edits.current++
    clearTimeout(timer.current)
    timer.current = setTimeout(() => { void flush() }, SAVE_DELAY_MS)
  }, [flush])

  const command = useCallback(async (c: Command) => {
    const a = authRef.current
    if (!a) return false
    const { status } = await callEvent('audio.control', { ...c, ...a })
    if (status === 403 || status === 404) setManagerAuth(null)
    await refresh()
    return status === 200
  }, [refresh])

  /** Sends a song to the Backend (R2) and resolves to its address, or null. */
  const upload = useCallback(async (file: File): Promise<string | null> => {
    const a = authRef.current
    if (!a) return null
    const res = await uploadFile(`/api/media?name=${encodeURIComponent(file.name)}`, file, { 'x-staff-id': a.staffId, 'x-pin': a.pin })
    return res.status === 200 && res.body?.src ? res.body.src : null
  }, [])

  return { data, online, cfg, auth, save, edit, command, upload }
}
