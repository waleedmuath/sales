import { useCallback, useEffect, useRef, useState } from 'react'
import { getJson } from './api'
import { authHeaders, setManagerAuth } from './manager'

/** Fetches `path` every `ms` (nothing while it is null). `data` keeps the last good answer while the Backend is unreachable. */
export function usePolled<T>(path: string | null, ms: number, asManager = false) {
  const [data, setData] = useState<T | null>(null)
  const [online, setOnline] = useState(false)
  const busy = useRef(false)

  const refresh = useCallback(async () => {
    if (busy.current || !path) return
    busy.current = true
    try {
      setData(await getJson<T>(path, asManager ? authHeaders() : undefined))
      setOnline(true)
    } catch (e) {
      // the Backend no longer accepts this manager PIN (wrong, or removed from the team): ask for it again
      if (asManager && / 40[34]/.test(String(e))) setManagerAuth(null)
      setOnline(false)
    } finally {
      busy.current = false
    }
  }, [path, asManager])

  useEffect(() => {
    void refresh()
    const id = setInterval(() => { void refresh() }, ms)
    return () => clearInterval(id)
  }, [refresh, ms])

  return { data, online, refresh }
}
