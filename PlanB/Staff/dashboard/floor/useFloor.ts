import { useMemo } from 'react'
import { CAMERA_FRESH_MS, type CameraInfo, type DayVisits, type TableCount } from '@shared/cameras/types.ts'
import { isOpen, type SystemOrder } from '@shared/orders/types.ts'
import { useOrders } from '../../data/orders/useOrders'
import { TABLE_SEATS, TABLES, type Call } from '../../shared/branch'
import { useOps } from '../../shared/useOps'
import { usePolled } from '../../shared/usePolled'

/** Orders this recent at a table count as someone still sitting there when no camera can say. */
const RECENT_MS = 60 * 60_000
/** Orders this recent say who is at a table, whether or not anyone is in the middle of one. */
const SESSION_MS = 3 * 60 * 60_000

interface FloorResponse { now: number; occupancy: Record<string, TableCount>; cameras: CameraInfo[]; visits: DayVisits[] }

export type FloorStatus = 'free' | 'occupied'

export interface FloorTable {
  table: string
  seats: number
  status: FloorStatus
  /** people the camera sees there, or null when no camera covers the table right now */
  people: number | null
  /** where "occupied" came from */
  source: 'camera' | 'orders' | null
  /** loyalty members who ordered here lately, by name; guests without a card are only counted */
  members: string[]
  anonymousOrders: number
  openOrders: SystemOrder[]
  lastOrderTs: number | null
  call: boolean
  /** an order of this table is waiting to be paid */
  unpaid: boolean
}

export interface FloorStats {
  /** counted at the door by a camera; null when no door count exists today */
  entered: number | null
  left: number | null
  inside: number | null
  orders: number
  buyers: number
  /** orders as a share of the people who came in; null when nobody has been counted */
  conversion: number | null
  free: number
  occupied: number
  camerasOnline: number
  camerasTotal: number
}

const NO_CALLS: Call[] = []
const NO_CAMERAS: CameraInfo[] = []

const startOfDay = (ts: number) => new Date(ts).setHours(0, 0, 0, 0)

/** One view of the café now: every table's state and who is at it, and the day's numbers. */
export function useFloor() {
  const { orders, skew } = useOrders(3000)
  const { ops, mode } = useOps()
  const { data: floor, online } = usePolled<FloorResponse>('api/floor', 3000)
  const calls = ops?.calls ?? NO_CALLS

  // the Backend's clock decides what is "now"
  const serverNow = floor?.now ?? Date.now() + skew

  const tables = useMemo<FloorTable[]>(() => TABLES.map(table => {
    const mine = orders.filter(o => o.table === table && !o.cancelled)
    const openOrders = mine.filter(isOpen).sort((a, b) => a.ts - b.ts)
    const recent = mine.filter(o => serverNow - o.ts < SESSION_MS)
    const lastOrderTs = mine.length ? Math.max(...mine.map(o => o.ts)) : null
    const count = floor?.occupancy[table]
    const camera = count && serverNow - count.ts < CAMERA_FRESH_MS ? count : null

    let status: FloorStatus = 'free'
    let source: FloorTable['source'] = null
    if (camera && camera.people > 0) { status = 'occupied'; source = 'camera' }
    else if (openOrders.length) { status = 'occupied'; source = 'orders' }
    else if (!camera && lastOrderTs !== null && serverNow - lastOrderTs < RECENT_MS) { status = 'occupied'; source = 'orders' }

    // who is here only matters while somebody is
    const named = new Set<string>()
    for (const o of status === 'occupied' ? recent : []) if (o.guest) named.add(o.guest.name || o.member || '')
    const anonymousOrders = status === 'occupied' ? recent.filter(o => !o.guest).length : 0

    return {
      table, seats: TABLE_SEATS[table] ?? 0, status, source,
      people: camera ? camera.people : null,
      members: [...named].filter(Boolean), anonymousOrders, openOrders, lastOrderTs,
      call: calls.some(c => c.table === table), unpaid: mine.some(o => !o.paid)
    }
  }), [orders, floor, calls, serverNow])

  const stats = useMemo<FloorStats>(() => {
    const day0 = startOfDay(serverNow)
    const todayOrders = orders.filter(o => !o.cancelled && o.ts >= day0)
    const dayKey = (() => { const d = new Date(serverNow); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` })()
    const door = floor?.visits.find(v => v.day === dayKey)
    const entered = door ? door.entered : null
    const cameras = floor?.cameras ?? []
    return {
      entered, left: door ? door.left : null, inside: door ? Math.max(0, door.entered - door.left) : null,
      orders: todayOrders.length,
      buyers: new Set(todayOrders.map(o => o.member ?? o.id)).size,
      conversion: entered ? Math.min(1, todayOrders.length / entered) : null,
      free: tables.filter(t => t.status === 'free').length,
      occupied: tables.filter(t => t.status === 'occupied').length,
      camerasOnline: cameras.filter(c => serverNow - c.lastSeen < CAMERA_FRESH_MS).length,
      camerasTotal: cameras.length
    }
  }, [orders, floor, tables, serverNow])

  return { tables, stats, mode, online, loaded: floor !== null, serverNow, cameras: floor?.cameras ?? NO_CAMERAS }
}
