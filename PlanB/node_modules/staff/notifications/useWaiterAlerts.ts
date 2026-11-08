import { useEffect, useMemo } from 'react'
import { isOpen, type SystemOrder } from '@shared/orders/types.ts'
import { COUNTER, type Call } from '../shared/branch'
import { playTone } from './sound'
import { useFresh } from './useFresh'

/** While something still waits for the waiter, the tone repeats this often. */
const REMIND_MS = 60_000

/** What needs the waiter: a table that called, an order to collect payment for, or an order ready to carry over. */
export function attentionKeys(orders: readonly SystemOrder[], calls: readonly Call[]): Set<string> {
  return new Set([
    ...calls.map(c => `call:${c.table}:${c.kind}`),
    ...orders.filter(o => !o.cancelled && !o.paid && o.table !== COUNTER).map(o => `pay:${o.id}`),
    ...orders.filter(o => isOpen(o) && o.status === 'ready' && o.table !== COUNTER).map(o => `ready:${o.id}`)
  ])
}

/**
 * The waiter's alert rules: a tone when a table calls or an order becomes ready, repeated every
 * minute until it is dealt with. Counter orders are handed over by the barista and stay silent here.
 */
export function useWaiterAlerts(orders: readonly SystemOrder[], calls: readonly Call[], loaded: boolean, muted: boolean) {
  const keys = useMemo(() => attentionKeys(orders, calls), [orders, calls])

  useFresh(keys, loaded, fresh => {
    if (!muted) playTone(fresh.some(k => k.startsWith('call:') || k.startsWith('pay:')) ? 'call' : 'ready')
  })

  const waiting = keys.size > 0
  useEffect(() => {
    if (!waiting || muted) return
    const id = setInterval(() => playTone('ready'), REMIND_MS)
    return () => clearInterval(id)
  }, [waiting, muted])
}
