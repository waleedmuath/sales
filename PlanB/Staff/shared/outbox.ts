import { useCallback, useEffect, useState } from 'react'
import type { NewOrderInput } from '@shared/orders/types.ts'
import { callEvent } from './api'

/*
  The till without internet. An order the Backend cannot be reached for is kept on this device and sent
  by itself when the connection is back, oldest first. Each order carries its own id, so one that did
  reach the Backend before the line dropped is never made twice (the Backend gives the same order back).
  One the Backend refuses when it arrives (an item ran out meanwhile) is kept aside for the cashier.
*/
export type OutboxOrder = NewOrderInput & { source?: 'cashier' | 'waiter'; queuedAt: number }
interface Box { waiting: OutboxOrder[]; refused: (OutboxOrder & { reason: string })[] }

const KEY = 'salas.till.outbox.v1'
const read = (): Box => {
  try { const b = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Box | null; return b && Array.isArray(b.waiting) ? { waiting: b.waiting, refused: b.refused ?? [] } : { waiting: [], refused: [] } } catch { return { waiting: [], refused: [] } }
}
const write = (b: Box) => { try { localStorage.setItem(KEY, JSON.stringify(b)) } catch { /* full or blocked: the order stays on screen */ } window.dispatchEvent(new Event('salas-outbox')) }

export function queueOrder(o: NewOrderInput & { source?: 'cashier' | 'waiter' }) {
  const b = read()
  if (!b.waiting.some(x => x.id === o.id)) b.waiting.push({ ...o, queuedAt: Date.now() })
  write(b)
}

let flushing = false
/** Sends what is waiting. Resolves the number sent. */
export async function flushOutbox(): Promise<number> {
  if (flushing) return 0
  flushing = true
  let sent = 0
  try {
    for (;;) {
      const b = read()
      const next = b.waiting[0]
      if (!next) break
      const { queuedAt: _q, ...input } = next
      const res = await callEvent<{ error?: string }>('order.created', input)
      if (res.status === 0 || res.status >= 500) break // still no connection: try later, in the same order
      const now = read()
      now.waiting = now.waiting.filter(x => x.id !== next.id)
      if (res.status === 200) sent++
      else now.refused.push({ ...next, reason: res.body?.error ?? String(res.status) })
      write(now)
    }
  } finally {
    flushing = false
  }
  return sent
}

export const dismissRefused = (id: string) => { const b = read(); b.refused = b.refused.filter(x => x.id !== id); write(b) }

/** What is waiting on this device, kept up to date, and sent every few seconds while there is any. */
export function useOutbox(onSent?: () => void) {
  const [box, setBox] = useState<Box>(read)
  const sync = useCallback(() => setBox(read()), [])
  useEffect(() => {
    const back = () => { void flushOutbox().then(n => { if (n) onSent?.() }) }
    window.addEventListener('salas-outbox', sync)
    window.addEventListener('storage', sync)
    window.addEventListener('online', back)
    return () => { window.removeEventListener('salas-outbox', sync); window.removeEventListener('storage', sync); window.removeEventListener('online', back) }
  }, [sync, onSent])
  useEffect(() => {
    if (!box.waiting.length) return
    const id = setInterval(() => { void flushOutbox().then(n => { if (n) onSent?.() }) }, 5000)
    return () => clearInterval(id)
  }, [box.waiting.length, onSent])
  return box
}
