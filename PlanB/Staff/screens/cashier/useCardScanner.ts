import { useEffect, useRef } from 'react'

/** A scanner types its whole code in a few milliseconds; a person never types this fast. */
const GAP_MS = 80
const MIN_LENGTH = 6

/**
 * Catches a card scanned by a keyboard-style reader (most USB and Bluetooth ones) while no text box
 * has focus: a quick burst of characters ended by Enter is a scan, anything slower is a person typing.
 */
export function useCardScanner(onScan: (text: string) => void, enabled: boolean) {
  const handler = useRef(onScan)
  useEffect(() => { handler.current = onScan })

  useEffect(() => {
    if (!enabled) return
    let buffer = ''
    let last = 0
    const on = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]')) return
      if (e.timeStamp - last > GAP_MS) buffer = ''
      last = e.timeStamp
      if (e.key === 'Enter') {
        const text = buffer
        buffer = ''
        if (text.length >= MIN_LENGTH) handler.current(text)
      } else if (e.key.length === 1) {
        buffer += e.key
      }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [enabled])
}
