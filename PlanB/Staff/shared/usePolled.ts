import { useCallback, useEffect, useRef, useState } from 'react'
import { getJson } from './api'
import { startPolling } from './poll'
import { authHeaders, setManagerAuth } from './manager'

/** Fetches `path` every `ms` (nothing while it is null). `data` keeps the last good answer while the Backend is unreachable. */
export function usePolled<T>(path: string | null, ms: number, asManager = false) {
  const [data, setData] = useState<T | null>(null)
  const [online, setOnline] = useState(false)
  const busy = useRef(false)

  const last = useRef<unknown>(null)
  /** Resolves true when the answer is new (an unchanged answer comes back as the very same object). */
  const refresh = useCallback(async () => {
    if (busy.current || !path) return false
    busy.current = true
    try {
      const body = await getJson<T>(path, asManager ? authHeaders() : undefined)
      const changed = body !== last.current
      last.current = body
      setData(body)
      setOnline(true)
      return changed
    } catch (e) {
      // the Backend no longer accepts this manager PIN (wrong, or removed from the team): ask for it again
      if (asManager && / 40[34]/.test(String(e))) setManagerAuth(null)
      setOnline(false)
    } finally {
      busy.current = false
    }
    return false
  }, [path, asManager])

  useEffect(() => {
    if (!path) return
    const poller = startPolling(refresh, ms)
    return () => poller.stop()
  }, [refresh, ms, path])

  return { data, online, refresh }
}
