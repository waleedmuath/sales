import { useEffect, useRef, useState } from 'react'
import { isOpen, type SystemOrder } from '@shared/orders/types.ts'
import { playTone } from './sound'

export interface KitchenNotice { id: string; no: number; kind: 'cancelled' }

/**
 * The kitchen's alert rules: a chime for every new order, a lower tone and a notice when an order
 * it may already be making is cancelled. Orders that were there when the screen opened stay silent.
 */
export function useKitchenAlerts(orders: SystemOrder[], loaded: boolean, muted: boolean): KitchenNotice | null {
  const seen = useRef<Map<string, boolean> | null>(null)
  const [notice, setNotice] = useState<KitchenNotice | null>(null)

  useEffect(() => {
    if (!loaded) return
    const prev = seen.current
    seen.current = new Map(orders.map(o => [o.id, o.cancelled === true]))
    if (!prev) return

    const fresh = orders.filter(o => !prev.has(o.id) && isOpen(o) && !o.held && o.status === 'received')
    const cancelled = orders.filter(o => prev.get(o.id) === false && o.cancelled)
    if (cancelled.length) {
      const o = cancelled[cancelled.length - 1]
      setNotice({ id: o.id, no: o.no, kind: 'cancelled' })
      if (!muted) playTone('cancelled')
    } else if (fresh.length && !muted) {
      playTone('new')
    }
  }, [orders, loaded, muted])

  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => setNotice(null), 7000)
    return () => clearTimeout(id)
  }, [notice])

  return notice
}
