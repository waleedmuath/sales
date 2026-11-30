import { useCallback, useEffect, useRef, useState } from 'react'
import { withCancel, withStatus } from '@shared/orders/lifecycle.ts'
import type { Customer } from '@shared/customers/types.ts'
import type { NewOrderInput, OrderStatus, SystemOrder } from '@shared/orders/types.ts'
import { callEvent, getJson, sendEvent } from '../../shared/api'
import { startPolling } from '../../shared/poll'

interface OrdersResponse { now: number; orders: SystemOrder[] }

/**
 * Live orders of this branch from the Backend, polled. Changes apply on screen at once and the next
 * poll confirms them, so a tap never waits for the network.
 */
export function useOrders(pollMs = 2000) {
  const [orders, setOrders] = useState<SystemOrder[]>([])
  const [online, setOnline] = useState(false)
  const [loaded, setLoaded] = useState(false)
  /** server clock minus this device's clock, so timers agree between devices */
  const [skew, setSkew] = useState(0)
  const touchedAt = useRef(0)
  const busy = useRef(false)

  const last = useRef<OrdersResponse | null>(null)
  /** Resolves true when the orders changed (an unchanged answer is the very same object, see getJson). */
  const refresh = useCallback(async () => {
    if (busy.current) return false
    busy.current = true
    const started = Date.now()
    let changed = false
    try {
      const body = await getJson<OrdersResponse>('/api/orders')
      changed = body !== last.current
      last.current = body
      // an answer that left before our last tap would undo it for a moment
      if (started >= touchedAt.current) {
        setOrders(body.orders)
        setSkew(body.now - Date.now())
      }
      setOnline(true)
      setLoaded(true)
    } catch {
      setOnline(false)
    } finally {
      busy.current = false
    }
    return changed
  }, [])

  useEffect(() => {
    const poller = startPolling(refresh, pollMs)
    return () => poller.stop()
  }, [refresh, pollMs])

  /** Moves an order, or only one station's part of it. */
  const setStatus = useCallback(async (id: string, status: OrderStatus, station?: string) => {
    const ts = Date.now()
    touchedAt.current = ts
    setOrders(list => list.map(o => (o.id === id ? withStatus(o, status, ts, station) : o)))
    const sent = await sendEvent('order.status', { id, status, ...(station ? { station } : {}) })
    await refresh()
    return sent
  }, [refresh])

  /**
   * The waiter hands an order over. The Backend checks the waiter's PIN; anyone else is refused.
   * Returns the HTTP status (0 when unreachable).
   */
  const deliver = useCallback(async (id: string, waiter: { staffId: string; pin: string }) => {
    const { status } = await callEvent('order.status', { id, status: 'done', ...waiter })
    if (status === 200) {
      const ts = Date.now()
      touchedAt.current = ts
      setOrders(list => list.map(o => (o.id === id ? withStatus(o, 'done', ts) : o)))
    }
    await refresh()
    return status
  }, [refresh])

  /**
   * Cancels an order. A paid order, or one the kitchen has started, needs a manager's PIN: without one the
   * Backend answers 403 and nothing changes on screen. Returns the HTTP status (0 when unreachable).
   */
  const cancel = useCallback(async (id: string, manager?: { staffId: string; pin: string; reason?: string }) => {
    const { status } = await callEvent('order.cancelled', { id, ...manager })
    if (status === 200) {
      const ts = Date.now()
      touchedAt.current = ts
      setOrders(list => list.map(o => (o.id === id ? withCancel(o, ts) : o)))
    }
    await refresh()
    return status
  }, [refresh])

  /** The cashier takes the money for an order the guest placed from the table. */
  const settle = useCallback(async (id: string, pay: 'cash' | 'card') => {
    const sent = await sendEvent('order.paid', { id, pay })
    await refresh()
    return sent
  }, [refresh])

  /** The cashier checked a guest's order and sends it on to the kitchen. */
  const release = useCallback(async (id: string) => {
    touchedAt.current = Date.now()
    setOrders(list => list.map(o => (o.id === id ? { ...o, held: false } : o)))
    const sent = await sendEvent('order.release', { id })
    await refresh()
    return sent
  }, [refresh])

  /** Creates an order. Resolves to the order as the Backend stored it (with its ticket number and prices), or the reason it was refused. */
  const place = useCallback(async (input: NewOrderInput & { source?: 'cashier' | 'waiter' }) => {
    const res = await callEvent<{ order: SystemOrder; customer?: Customer; error?: string; items?: string[] }>('order.created', input)
    await refresh()
    return res
  }, [refresh])

  return { orders, online, loaded, skew, setStatus, deliver, cancel, settle, release, place }
}
