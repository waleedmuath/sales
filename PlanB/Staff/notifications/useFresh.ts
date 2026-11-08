import { useEffect, useRef } from 'react'

/**
 * Calls `onFresh` with the keys that appeared since the last render. What was already there when the
 * screen opened (the first `loaded` render) stays silent, so opening a screen does not ring for old news.
 */
export function useFresh(keys: ReadonlySet<string>, loaded: boolean, onFresh: (fresh: string[]) => void) {
  const seen = useRef<ReadonlySet<string> | null>(null)
  const handler = useRef(onFresh)
  useEffect(() => { handler.current = onFresh })

  useEffect(() => {
    if (!loaded) return
    const prev = seen.current
    seen.current = keys
    if (!prev) return
    const fresh = [...keys].filter(k => !prev.has(k))
    if (fresh.length) handler.current(fresh)
  }, [keys, loaded])
}
