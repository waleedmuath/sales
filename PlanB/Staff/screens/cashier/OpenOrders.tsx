import { useEffect, useState } from 'react'
import { itemName, milkName } from '../../data/menu/menu'
import { isOpen, type SystemOrder } from '@shared/orders/types.ts'
import { COUNTER } from '../../shared/branch'
import { fmtMoney } from '../../shared/money'
import { usePrefs, useT } from '../../shared/prefs-context'
import { S } from './strings'
import { printOrder, printReceipt } from '../../shared/print'

interface Props {
  orders: SystemOrder[]
  onCancel: (id: string) => void
  /** takes the money for an order the guest placed from the table */
  onSettle: (id: string, pay: 'cash' | 'card') => void
  /** sends a guest's order that waits for the cashier on to the kitchen */
  onRelease: (id: string) => void
}

/** Seconds left for the guests at the table to answer for a new phone's order (the server's VOUCH_MS, two minutes). */
const VOUCH_S = 120
const waitOf = (o: SystemOrder, now: number) => Math.max(0, Math.ceil(VOUCH_S - (now - o.ts) / 1000))

/** Orders still in the kitchen. Cancelling asks for a second tap so a stray touch cannot lose an order. */
export function OpenOrders({ orders, onCancel, onSettle, onRelease }: Props) {
  const t = useT(S)
  const { lang } = usePrefs()
  const [confirming, setConfirming] = useState<string | null>(null)
  // a new phone's order waits for its table to answer: the countdown on its card moves by itself
  const [now, setNow] = useState(() => Date.now())
  const asking = orders.some(o => o.vouch === 'ask' && o.held)
  useEffect(() => {
    if (!asking) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [asking])

  useEffect(() => {
    if (!confirming) return
    const id = setTimeout(() => setConfirming(null), 4000)
    return () => clearTimeout(id)
  }, [confirming])

  // open orders, and the guests' table orders that are done but not paid yet
  // orders waiting for the cashier come first, then the newest
  const open = orders.filter(o => isOpen(o) || (!o.cancelled && !o.paid)).sort((a, b) => Number(!!b.held) - Number(!!a.held) || b.ts - a.ts)
  if (!open.length) return <p className="cart-empty">{t('noOpen')}</p>

  return (
    <ul className="open-list">
      {open.map(o => {
        const status = o.status
        // once it is ready the drink exists, so only the manager's tools should undo it
        const cancellable = status !== 'ready' && isOpen(o)
        return (
          <li key={o.id} className={`open ${status}${o.held ? ' held' : ''}`}>
            <div className="open-top">
              <b className="open-no">#{o.no}</b>
              <span className="open-where">{o.table === COUNTER ? t('counter') : t('table', { n: o.table })}{o.takeaway ? ` · ${t('takeaway')}` : ''}</span>
              {o.held ? <span className="chip warn">{t('held')}</span> : status !== 'done' && <span className={`chip st ${status}`}>{t(`st_${status}`)}</span>}
              {o.source === 'guest' && <span className="chip">{t('fromGuest')}</span>}
              {o.allergy && <span className="chip danger">{t('allergyOrder')}</span>}
              {o.vouch === 'yes' && <span className="chip">{t('vouchYes')}</span>}
              {o.vouch === 'no' && <span className="chip danger">{t('vouchNo')}</span>}
            </div>
            {o.held && o.vouch === 'ask' && (
              <p className="open-lines">
                <span className="chip warn">{waitOf(o, now) > 0 ? t('vouchAsk', { s: waitOf(o, now) }) : t('vouchNone')}</span>
              </p>
            )}
            <p className="open-lines">
              {o.lines.map(l => `${l.qty}× ${itemName(l.id, lang)}${milkName(l.milk, lang) ? ` (${milkName(l.milk, lang)})` : ''}`).join(' · ')}
            </p>
            {o.note && <p className="open-lines">✎ {o.note}</p>}
            {o.held && (
              <div className="open-bot">
                <button type="button" className="btn sm go" disabled={o.vouch === 'ask' && waitOf(o, now) > 0} onClick={() => onRelease(o.id)}>{t('release')}</button>
              </div>
            )}
            <div className="open-bot">
              <b>{fmtMoney(o.total)}</b>
              {!o.paid && (
                <>
                  <span className="chip warn">{t('unpaid')}</span>
                  <button type="button" className="btn sm" onClick={() => onSettle(o.id, 'cash')}>{t('payCash')}</button>
                  <button type="button" className="btn sm" onClick={() => onSettle(o.id, 'card')}>{t('payCard')}</button>
                </>
              )}
              <button type="button" className="btn sm ghost" onClick={() => printOrder(o, 'kitchen', lang)}>{t('printKitchen')}</button>
              <button type="button" className="btn sm ghost" onClick={() => void printReceipt(o, lang)}>{t('printReceipt')}</button>
              {cancellable && (
                <button
                  type="button"
                  className={`btn sm ${confirming === o.id ? 'danger' : 'ghost'}`}
                  onClick={() => {
                    if (confirming === o.id) { setConfirming(null); onCancel(o.id) } else setConfirming(o.id)
                  }}
                >
                  {confirming === o.id ? t('confirmCancel') : t('cancel')}
                </button>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
