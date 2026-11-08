import { useMemo } from 'react'
import { hhmm } from '../../attendance/format'
import { todayState, type AttendanceRecord } from '@shared/staff/attendance.ts'
import { isOpen } from '@shared/orders/types.ts'
import { useOrders } from '../../data/orders/useOrders'
import type { PublicStaff } from '@shared/staff/types.ts'
import { tableStates, TABLES, type Call } from '../../shared/branch'
import { usePrefs, useT } from '../../shared/prefs-context'
import { ROLE_NAMES } from '../../shared/roles'
import { useNow } from '../../shared/useNow'
import { useOps } from '../../shared/useOps'
import { usePolled } from '../../shared/usePolled'
import { deviceScreenName, isOnline, type DeviceInfo } from '../devices/online'
import { MODE_NAMES } from '@shared/staff/modes.ts'
import { clock, sinceTs, urgency } from '../modes/urgency'
import { S } from '../strings'
import { useActivity, type Activity } from './useActivity'

const NO_STAFF: PublicStaff[] = []
const NO_CALLS: Call[] = []

/** The floor at a glance: what is open and how long it waits, tables, who is in, which screens are up. */
export function Live() {
  const t = useT(S)
  const { lang } = usePrefs()
  const i = lang === 'ar' ? 0 : 1
  const { orders, skew } = useOrders(2000)
  const { ops, mode } = useOps()
  const staff = usePolled<{ staff: PublicStaff[] }>('api/staff', 60_000).data?.staff ?? NO_STAFF
  const devices = usePolled<{ now: number; devices: DeviceInfo[] }>('api/devices', 5000).data
  const activity = useActivity()
  const records = usePolled<{ records: AttendanceRecord[] }>('api/attendance', 30_000).data?.records
  // whoever should be on shift by now and has not checked in, an active alert until they do
  const late = useMemo(() => (records ? staff.filter(s => todayState(s, records, Date.now()).state === 'absent') : []), [staff, records])
  const now = useNow(1000) + skew

  const open = useMemo(() => orders.filter(isOpen), [orders])
  const count = (s: 'received' | 'preparing' | 'ready') => open.filter(o => o.status === s).length
  const oldest = open.reduce<(typeof open)[number] | null>((a, o) => (!a || sinceTs(o) < sinceTs(a) ? o : a), null)

  const calls = ops?.calls ?? NO_CALLS
  const tables = useMemo(() => tableStates(orders, calls), [orders, calls])
  const busy = tables.filter(x => x.orders.length > 0).length

  const onShift = (ops?.onShift ?? []).map(id => staff.find(s => s.id === id)).filter((s): s is PublicStaff => !!s)
  const up = devices ? devices.devices.filter(d => isOnline(d, devices.now)) : []

  const staffName = (id: unknown) => staff.find(s => s.id === id)?.name ?? String(id ?? '')
  const describe = (ev: Activity): string => {
    const p = ev.payload
    const table = String(p.table ?? '')
    switch (ev.type) {
      case 'scan': return t('ev_scan', { table })
      case 'feedback': return t('ev_feedback', { table, rating: Number(p.rating) || 0 })
      case 'table.call': return t('ev_call', { table })
      case 'order.created': return t('ev_order', { no: Number(p.no) || 0, table })
      case 'review': return t('ev_feedback', { table, rating: Number(p.rating) || 0 })
      case 'lost.item': return t('ev_lost', { table })
      case 'table.call.clear': return t('ev_answered', { table })
      case 'attendance.in': return t('ev_in', { name: staffName(p.staffId) })
      case 'attendance.out': return t('ev_out', { name: staffName(p.staffId) })
      case 'mode.changed': return t('ev_mode', { mode: MODE_NAMES[p.mode as keyof typeof MODE_NAMES]?.[i] ?? String(p.mode) })
      default: return t('ev_cancelled')
    }
  }

  return (
    <div className="live">
      {late.length > 0 && <p className="callout wide" role="alert">{t('lateStaff', { list: late.map(s => s.name).join(lang === 'ar' ? '، ' : ', ') })}</p>}
      <section className="tile-card">
        <h2>{t('ordersTitle')}</h2>
        <div className="stages">
          {(['received', 'preparing', 'ready'] as const).map(s => (
            <div key={s} className={`stage ${s}`}><b>{count(s)}</b><span>{t(`st_${s}`)}</span></div>
          ))}
        </div>
        <p className="wait">
          {t('longest')}
          <b className={oldest ? urgency(oldest, now, mode) : ''}>{oldest ? clock(now - sinceTs(oldest)) : '—'}</b>
        </p>
      </section>

      <section className="tile-card">
        <h2>{t('tablesTitle')}</h2>
        <p className="big">{t('busyTables', { n: busy, total: TABLES.length })}</p>
        {calls.length > 0
          ? <p className="callout">{t('callingTables', { list: calls.map(c => c.table).join(lang === 'ar' ? '، ' : ', ') })}</p>
          : <p className="mute">{t('noCalls')}</p>}
      </section>

      <section className="tile-card">
        <h2>{t('shiftTitle')}</h2>
        {onShift.length === 0 ? <p className="mute">{t('nobody')}</p> : (
          <ul className="plain">
            {onShift.map(s => <li key={s.id}><b>{s.name}</b><small>{ROLE_NAMES[s.role][i]}</small></li>)}
          </ul>
        )}
      </section>

      <section className="tile-card">
        <h2>{t('devicesTitle')}</h2>
        {up.length === 0 ? <p className="mute">{t('noDevices')}</p> : (
          <ul className="plain chips">
            {up.map(d => <li key={d.id}><span className="chip">{deviceScreenName(d.screen, i)}</span></li>)}
          </ul>
        )}
      </section>

      <section className="tile-card wide">
        <h2>{t('activity')}</h2>
        {activity.length === 0 ? <p className="mute">{t('noActivity')}</p> : (
          <ul className="feed">
            {activity.map(ev => <li key={ev.seq}><time>{hhmm(ev.ts)}</time><span>{describe(ev)}</span></li>)}
          </ul>
        )}
      </section>
    </div>
  )
}
