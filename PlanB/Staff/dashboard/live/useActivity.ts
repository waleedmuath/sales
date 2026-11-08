import { useEffect, useRef, useState } from 'react'
import { getJson } from '../../shared/api'

export interface Activity { seq: number; ts: number; type: string; payload: Record<string, unknown> }

/** The events a manager wants to see go by; order traffic is already on the tiles. */
const SHOWN = new Set(['scan', 'feedback', 'review', 'table.call', 'table.call.clear', 'attendance.in', 'attendance.out', 'mode.changed', 'order.cancelled', 'lost.item'])

interface EventsResponse { seq: number; events: Activity[] }

/** Follows the Backend's event queue and keeps the latest few events worth showing, newest first. */
export function useActivity(poll = 3000, max = 12) {
  const [events, setEvents] = useState<Activity[]>([])
  const cursor = useRef({ seq: 0 })

  useEffect(() => {
    let busy = false
    const tick = async () => {
      if (busy) return
      busy = true
      try {
        const body = await getJson<EventsResponse>(`api/events?since=${cursor.current.seq}`)
        const fresh = body.events.filter(e => e.seq > cursor.current.seq)
        if (fresh.length) {
          cursor.current.seq = fresh[fresh.length - 1].seq
          const shown = fresh.filter(e => SHOWN.has(e.type))
          if (shown.length) setEvents(prev => [...shown.reverse(), ...prev].slice(0, max))
        }
      } catch {
        /* the next tick tries again */
      } finally {
        busy = false
      }
    }
    void tick()
    const id = setInterval(() => { void tick() }, poll)
    return () => clearInterval(id)
  }, [poll, max])

  return events
}
