import type { Mode } from '@shared/staff/modes.ts'
import { linesFor } from '@shared/orders/lifecycle.ts'
import type { OrderStatus, SystemOrder } from '@shared/orders/types.ts'
import { allergenLabel, allergensOf, conflictsWith, itemName, milkName, modsOf } from '../../data/menu/menu'
import { useT, usePrefs } from '../../shared/prefs-context'
import { S } from './strings'
import { clock, sinceTs, urgency } from '../../dashboard/modes/urgency'

/* The board only holds open orders, so a ticket is always in one of these three columns. */
export type Column = 'received' | 'preparing' | 'ready'
/* the kitchen's last step is ready: handing the order over is the waiter's (Shared/orders/lifecycle.ts moveRefusal) */
const NEXT: Partial<Record<Column, OrderStatus>> = { received: 'preparing', preparing: 'ready' }
const PREV: Partial<Record<OrderStatus, OrderStatus>> = { preparing: 'received', ready: 'preparing' }
const ACTION = { received: 'start', preparing: 'markReady' } as const

interface Props {
  order: SystemOrder
  /** the station this board shows; empty for every station */
  station: string
  /** where this ticket stands for that station */
  status: Column
  now: number
  mode: Mode
  onMove: (id: string, status: OrderStatus) => void
}

export function Ticket({ order, station, status, now, mode, onMove }: Props) {
  const t = useT(S)
  const { lang } = usePrefs()
  const prev = PREV[status]
  const lines = linesFor(order, station || undefined)
  const allergens = allergensOf(lines, lang)
  const fresh = status === 'received' && now - order.ts < 8000
  const sep = lang === 'ar' ? '، ' : ', '
  const guestAllergies = order.guest?.allergies ?? []
  const alert = order.allergy && lines.some(l => order.allergy!.items.includes(l.id) || order.allergy!.cross.includes(l.id) || order.allergy!.allergens.length)
  const others = station ? Object.entries(order.stations).filter(([s]) => s !== station) : []

  return (
    <article className={`ticket ${urgency({ ...order, status }, now, mode)}${fresh ? ' fresh' : ''}${alert ? ' allergy' : ''}`}>
      {alert && (
        <div className="ticket-allergy" role="alert">
          <b>{order.allergy!.severe?.length ? t('allergySevere') : t('allergyOrder')}</b>
          <span>{t('allergy', { list: order.allergy!.allergens.map(a => allergenLabel(a, lang)).join(sep) })}</span>
          <small>{t('cleanTools')}</small>
        </div>
      )}
      <header className="ticket-h">
        <span className="ticket-no">#{order.no}</span>
        <span className="ticket-where">{order.table === 'counter' ? t('counter') : t('table', { n: order.table })}</span>
        {order.takeaway && <span className="chip take">{t('takeaway')}</span>}
        {order.source === 'guest' && <span className="chip">{t('fromGuest')}</span>}
        <time className="ticket-time">{clock(now - sinceTs({ ...order, status }))}</time>
      </header>

      {(order.guest || order.note) && (
        <div className="ticket-guest">
          {order.guest && <p className="who">{order.guest.name || t('guest')}</p>}
          {order.note && <p className="nt">{order.note}</p>}
        </div>
      )}

      <ul className="ticket-lines">
        {lines.map((l, i) => {
          const milk = milkName(l.milk, lang)
          const hit = conflictsWith(l, guestAllergies)
          return (
            <li key={`${l.id}-${i}`}>
              <b className="qty">{l.qty}×</b>
              <span className="nm">{itemName(l.id, lang)}</span>
              {milk && <span className="chip milk">{milk}</span>}
              {modsOf(l, lang).map(m => <span key={m} className="chip mod">{m}</span>)}
              {hit.contains.length > 0 && <span className="chip bad">⚠ {hit.contains.map(a => allergenLabel(a, lang)).join(sep)}</span>}
              {hit.may.length > 0 && <span className="chip bad may">⚠ {t('mayContain', { list: hit.may.map(a => allergenLabel(a, lang)).join(sep) })}</span>}
            </li>
          )
        })}
      </ul>

      {allergens.length > 0 && <p className="ticket-al">{t('contains', { list: allergens.join(sep) })}</p>}
      {others.length > 0 && <p className="ticket-other">{t('otherStations', { n: others.length })}</p>}

      <footer className="ticket-f">
        {status === 'ready'
          ? <span className="ticket-wait">{t('toWaiter')}</span>
          : <button className="btn go" type="button" onClick={() => onMove(order.id, NEXT[status]!)}>{t(ACTION[status])}</button>}
        {prev && <button className="btn ghost" type="button" onClick={() => onMove(order.id, prev)}>{t('undo')}</button>}
      </footer>
    </article>
  )
}
