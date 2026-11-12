import { useMemo, useState } from 'react'
import { itemName, milkName, modsOf } from '../../data/menu/menu'
import { COUNTER, tableStates, type Call, type TableInfo } from '../../shared/branch'
import { isOpen, type SystemOrder } from '@shared/orders/types.ts'
import { useOrders } from '../../data/orders/useOrders'
import { OBJECT_NAMES } from '@shared/cameras/types.ts'
import { attentionKeys, useWaiterAlerts } from '../../notifications/useWaiterAlerts'
import { useAudioArmed } from '../../notifications/useAudioArmed'
import { sendEvent } from '../../shared/api'
import { fmtMoney } from '../../shared/money'
import { ModeBadge } from '../../shared/ModeBadge'
import { PrefsButtons } from '../../shared/PrefsButtons'
import { usePrefs, useT } from '../../shared/prefs-context'
import { useNow } from '../../shared/useNow'
import { useOps } from '../../shared/useOps'
import { S } from './strings'
import { TableBill } from './TableBill'
import './waiter.css'

const MUTE_KEY = 'marouf.system.waiter.muted'
const readMuted = () => {
  try { return localStorage.getItem(MUTE_KEY) === '1' } catch { return false }
}

const NO_CALLS: Call[] = []
const rank = { ready: 0, preparing: 1, received: 2, done: 3 } as const

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/**
 * The waiter's board. A guest's order from their table reaches the kitchen at once and lands here as
 * "collect payment": the waiter goes to the table, takes cash or card, and marks it paid. When the
 * table is done the waiter closes it, which ends the guest's right to order from that table.
 */
export function Waiter() {
  const t = useT(S)
  const { lang } = usePrefs()
  const { orders, online, loaded, skew, setStatus, settle } = useOrders()
  const { ops, mode, refresh } = useOps()
  const calls = ops?.calls ?? NO_CALLS
  const now = useNow(1000) + skew
  const armed = useAudioArmed()
  const [muted, setMuted] = useState(readMuted)
  const [sel, setSel] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [closing, setClosing] = useState<string | null>(null)

  useWaiterAlerts(orders, calls, loaded, muted)

  const tables = useMemo(() => tableStates(orders, calls), [orders, calls])
  const waiting = useMemo(() => attentionKeys(orders, calls).size, [orders, calls])
  const lost = ops?.lost ?? []

  const toggleMute = () => {
    const next = !muted
    setMuted(next)
    try { localStorage.setItem(MUTE_KEY, next ? '1' : '0') } catch { /* storage blocked */ }
  }

  const answer = async (table: string, kind: string) => {
    const ok = await sendEvent('table.call.clear', { table, kind })
    setFailed(!ok)
    await refresh()
  }
  const deliver = async (id: string) => { setFailed(!(await setStatus(id, 'done'))) }
  const pay = async (id: string, how: 'cash' | 'card') => { setFailed(!(await settle(id, how))) }
  const resolve = async (id: string, status: 'returned' | 'dismissed') => {
    setFailed(!(await sendEvent('lost.resolve', { id, status })))
    await refresh()
  }
  // the guest has finished: their ordering session at the table ends
  const closeTable = async (table: string) => {
    setFailed(!(await sendEvent('table.close', { table })))
    setClosing(null)
    await refresh()
  }

  const here = (table: string) => !sel || table === sel
  const queueCalls = calls.filter(c => here(c.table)).sort((a, b) => a.ts - b.ts)
  // orders to be paid at the table, oldest first
  // with a table open, its shared bill (split by the guests) replaces the order-by-order list
  const toPay = orders.filter(o => !o.cancelled && !o.paid && o.table !== COUNTER && here(o.table) && !sel).sort((a, b) => a.ts - b.ts)
  const queueOrders = orders
    .filter(o => isOpen(o) && o.table !== COUNTER && here(o.table))
    .sort((a, b) => rank[a.status] - rank[b.status] || a.ts - b.ts)
  const selected = tables.find(x => x.table === sel) ?? null

  return (
    <div className="wt">
      <header className="top">
        <a className="back" href="#/">{t('home')}</a>
        <h1 className="top-title">{t('title')}</h1>
        <ModeBadge mode={mode} />
        <div className="top-a">
          {loaded && <span className={`pill${online ? ' on' : ''}`}><i />{online ? t('online') : t('offline')}</span>}
          <button className={`icon-btn${muted ? ' off' : ''}`} type="button" onClick={toggleMute} aria-pressed={muted} aria-label={muted ? t('unmute') : t('mute')} title={muted ? t('unmute') : t('mute')}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M11 5 6 9H3v6h3l5 4z" />
              {muted ? <path d="m16 9 5 6M21 9l-5 6" /> : <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />}
            </svg>
          </button>
          <PrefsButtons />
        </div>
      </header>

      <div className="wt-body">
        <section className="floor" aria-label={t('tables')}>
          <h2>{t('tables')}</h2>
          <div className="tiles">
            {tables.map(info => <Tile key={info.table} info={info} selected={sel === info.table} label={t(`s_${info.status}`)} onClick={() => setSel(sel === info.table ? null : info.table)} />)}
          </div>
        </section>

        <aside className="queue" aria-label={t('needsYou')}>
          <div className="queue-h">
            <h2>{sel ? t('forTable', { n: sel }) : t('needsYou')}{!sel && waiting > 0 && <span className="badge">{waiting}</span>}</h2>
            {sel && <button type="button" className="btn sm ghost" onClick={() => setSel(null)}>{t('all')}</button>}
          </div>
          <ul className="queue-list">
            {selected && (
              <li className="qi">
                <a className="btn" href={`#/cashier?table=${selected.table}`}>{t('takeOrder')}</a>
                {closing === selected.table
                  ? (
                    <>
                      {selected.unpaid.length > 0 && <p className="qi-allergy">{t('closeUnpaid', { n: selected.unpaid.length })}</p>}
                      <div className="qi-b">
                        <button type="button" className="btn danger" onClick={() => { void closeTable(selected.table) }}>{t('closeConfirm')}</button>
                        <button type="button" className="btn ghost" onClick={() => setClosing(null)}>{t('cancel')}</button>
                      </div>
                    </>
                  )
                  : <button type="button" className="btn ghost" onClick={() => setClosing(selected.table)}>{t('closeTable')}</button>}
              </li>
            )}
            {selected && selected.unpaid.length > 0 && <TableBill key={selected.table} table={selected.table} onChange={() => { void refresh() }} />}
            {queueCalls.map(c => (
              <li key={`call-${c.table}-${c.kind}`} className={`qi call ${c.kind}`}>
                <div className="qi-top"><b>{t('table', { n: c.table })}</b><span className="qi-t">{clock(now - c.ts)}</span></div>
                <p>{t(`call_${c.kind}`)}</p>
                {c.kind === 'bill' && sel !== c.table
                  ? <button type="button" className="btn go" onClick={() => setSel(c.table)}>{t('openBill')}</button>
                  : <button type="button" className="btn go" onClick={() => { void answer(c.table, c.kind) }}>{t('answered')}</button>}
              </li>
            ))}
            {toPay.map(o => (
              <li key={`pay-${o.id}`} className="qi pay">
                <div className="qi-top"><b>#{o.no}</b><span className="qi-where">{t('table', { n: o.table })}</span><span className="chip warn">{t('toPay')}</span><span className="qi-t">{clock(now - o.ts)}</span></div>
                <p>{o.lines.map(l => `${l.qty}× ${itemName(l.id, lang)}${modsOf(l, lang).length ? ` (${modsOf(l, lang).join(lang === 'ar' ? '، ' : ', ')})` : ''}`).join(' · ')}</p>
                <p className="qi-total">{fmtMoney(o.total)}{o.guest ? ` · ${o.guest.name}` : ''}</p>
                <div className="qi-b">
                  <button type="button" className="btn go" onClick={() => { void pay(o.id, 'cash') }}>{t('paidCash')}</button>
                  <button type="button" className="btn go" onClick={() => { void pay(o.id, 'card') }}>{t('paidCard')}</button>
                </div>
              </li>
            ))}
            {lost.filter(l => here(l.table)).map(l => (
              <li key={l.id} className="qi call lost">
                <div className="qi-top"><b>{t('table', { n: l.table })}</b><span className="qi-t">{clock(now - l.ts)}</span></div>
                <p>{t('lostItem', { what: l.objects.map(o => OBJECT_NAMES[o]?.[lang === 'ar' ? 0 : 1] ?? o).join(lang === 'ar' ? '، ' : ', ') })}{l.notified ? ` · ${t('guestTold')}` : ''}</p>
                <div className="qi-b">
                  <button type="button" className="btn go" onClick={() => { void resolve(l.id, 'returned') }}>{t('returned')}</button>
                  <button type="button" className="btn ghost" onClick={() => { void resolve(l.id, 'dismissed') }}>{t('dismiss')}</button>
                </div>
              </li>
            ))}
            {queueOrders.map(o => <OrderItem key={o.id} order={o} now={now} onDeliver={() => { void deliver(o.id) }} />)}
            {!queueCalls.length && !queueOrders.length && !toPay.length && <li className="queue-empty">{t(sel ? 'nothingHere' : 'nothing')}</li>}
          </ul>
        </aside>
      </div>

      <div className="strips">
        {!armed && !muted && <p className="strip info" role="status">{t('enableSound')}</p>}
        {loaded && !online && <p className="strip warn" role="status">{t('offlineNote')}</p>}
        {failed && <p className="strip danger" role="alert">{t('failed')}</p>}
      </div>
    </div>
  )
}

function Tile({ info, selected, label, onClick }: { info: TableInfo; selected: boolean; label: string; onClick: () => void }) {
  const ready = info.orders.filter(o => o.status === 'ready').length
  return (
    <button type="button" className={`tile ${info.status}${selected ? ' sel' : ''}`} aria-pressed={selected} onClick={onClick}>
      <span className="tile-n">{info.table}</span>
      <span className="tile-s">{label}</span>
      {info.orders.length > 0 && <span className="tile-c">{ready > 0 ? `${ready}/${info.orders.length}` : info.orders.length}</span>}
    </button>
  )
}

function OrderItem({ order, now, onDeliver }: { order: SystemOrder; now: number; onDeliver: () => void }) {
  const t = useT(S)
  const { lang } = usePrefs()
  const status = order.status as 'received' | 'preparing' | 'ready'
  const since = status === 'ready' ? order.readyTs ?? order.ts : order.ts
  return (
    <li className={`qi ${status}`}>
      <div className="qi-top">
        <b>#{order.no}</b>
        <span className="qi-where">{t('table', { n: order.table })}</span>
        <span className={`chip st ${status}`}>{t(`st_${status}`)}</span>
        <span className="qi-t">{clock(now - since)}</span>
      </div>
      <p>{order.lines.map(l => `${l.qty}× ${itemName(l.id, lang)}${milkName(l.milk, lang) ? ` (${milkName(l.milk, lang)})` : ''}`).join(' · ')}</p>
      {order.allergy && <p className="qi-allergy">⚠ {t('allergyOrder')}</p>}
      {status === 'ready' && <button type="button" className="btn go" onClick={onDeliver}>{t('deliver')}</button>}
    </li>
  )
}
