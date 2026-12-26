import { useMemo, useState } from 'react'
import type { PublicStaff } from '@shared/staff/types.ts'
import { itemName, milkName } from '../../data/menu/menu'
import { COUNTER, tableStates, type Call, type TableInfo } from '../../shared/branch'
import { isOpen, type SystemOrder } from '@shared/orders/types.ts'
import { useOrders } from '../../data/orders/useOrders'
import { OBJECT_NAMES } from '@shared/cameras/types.ts'
import { attentionKeys, useWaiterAlerts } from '../../notifications/useWaiterAlerts'
import { useAudioArmed } from '../../notifications/useAudioArmed'
import { callEvent, sendEvent } from '../../shared/api'
import { PinPad } from '../../shared/PinPad'
import { usePolled } from '../../shared/usePolled'
import { ModeBadge } from '../../shared/ModeBadge'
import { PrefsButtons } from '../../shared/PrefsButtons'
import { usePrefs, useT } from '../../shared/prefs-context'
import { useNow } from '../../shared/useNow'
import { useOps } from '../../shared/useOps'
import { S } from './strings'
import './waiter.css'

const MUTE_KEY = 'marouf.system.waiter.muted'
const readMuted = () => {
  try { return localStorage.getItem(MUTE_KEY) === '1' } catch { return false }
}

const NO_CALLS: Call[] = []
const NO_TEAM: PublicStaff[] = []

/** The waiter signed in on this screen. Kept for this browser tab only, so a closed tab asks again. */
type OnDuty = { staffId: string; pin: string; name: string }
const DUTY_KEY = 'salas.waiter.duty'
const readDuty = (): OnDuty | null => {
  try { const v = JSON.parse(sessionStorage.getItem(DUTY_KEY) ?? 'null') as OnDuty | null; return v?.staffId && v.pin ? v : null } catch { return null }
}
const saveDuty = (d: OnDuty | null) => {
  try { if (d) sessionStorage.setItem(DUTY_KEY, JSON.stringify(d)); else sessionStorage.removeItem(DUTY_KEY) } catch { /* storage blocked */ }
}
const rank = { ready: 0, preparing: 1, received: 2, done: 3 } as const

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/**
 * The waiter's board. The cashier accepts each order and takes the money; the kitchen marks it ready and
 * it shows here. Only the waiter marks it handed over, with their own PIN (the Backend checks it). The
 * waiter answers the tables' calls and closes a finished table; money is never taken on this screen.
 */
export function Waiter() {
  const t = useT(S)
  const { lang } = usePrefs()
  const { orders, online, loaded, skew, deliver: handOver } = useOrders()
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
  // each table's link key: none means the visit was closed and the table waits to be opened again
  const linksQ = usePolled<{ branch: string; tables: { table: string; key: string | null }[] }>('api/staff/table-links', 5000)
  const keyOf = (table: string) => linksQ.data?.tables.find(x => x.table === table)?.key ?? null
  const linkOf = (table: string) => { const k = keyOf(table); return k && linksQ.data ? `/?b=${encodeURIComponent(linksQ.data.branch)}&t=${table}&k=${k}` : null }
  const [copied, setCopied] = useState(false)
  const openTable = async (table: string) => {
    setFailed(!(await sendEvent('table.open', { table })))
    await linksQ.refresh()
  }
  const copy = async (href: string) => {
    try { await navigator.clipboard.writeText(new URL(href, location.href).href); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* no clipboard */ }
  }
  const waiting = useMemo(() => attentionKeys(orders, calls).size, [orders, calls])
  const lost = ops?.lost ?? []

  const toggleMute = () => {
    const next = !muted
    setMuted(next)
    try { localStorage.setItem(MUTE_KEY, next ? '1' : '0') } catch { /* storage blocked */ }
  }

  /** the first phone at a table: the waiter looks, and lets it in (the table opens for this visit) or not */
  const seat = async (table: string, yes: boolean) => {
    setFailed(!(await sendEvent('table.seat', { table, yes })))
    await refresh()
    await linksQ.refresh()
  }
  const answer = async (table: string, kind: string) => {
    const ok = await sendEvent('table.call.clear', { table, kind })
    setFailed(!ok)
    await refresh()
  }
  // who is handing orders over: picked once, their PIN checked by the Backend
  const team = usePolled<{ staff: PublicStaff[] }>('api/staff', 60_000).data?.staff ?? NO_TEAM
  const waiters = team.filter(s => s.role === 'waiter')
  const [duty, setDuty] = useState<OnDuty | null>(readDuty)
  const [signIn, setSignIn] = useState<{ pick: PublicStaff | null; then?: string } | null>(null)
  const signOut = () => { saveDuty(null); setDuty(null) }

  const deliverAs = async (id: string, who: OnDuty) => {
    const status = await handOver(id, { staffId: who.staffId, pin: who.pin })
    // a PIN that stopped working (changed, or the person left) asks for the waiter again
    if (status === 403 || status === 404) { signOut(); setSignIn({ pick: null, then: id }); return }
    setFailed(status !== 200)
  }
  const deliver = async (id: string) => {
    if (duty) await deliverAs(id, duty)
    else setSignIn({ pick: waiters.length === 1 ? waiters[0] : null, then: id })
  }
  const checkPin = async (pin: string): Promise<string | null> => {
    const who = signIn?.pick
    if (!who) return null
    const { status } = await callEvent('auth.check', { staffId: who.id, pin, role: 'waiter' })
    if (status !== 200) return t(status === 429 ? 'lockedPin' : status === 404 ? 'notWaiter' : 'wrongPin')
    const d = { staffId: who.id, pin, name: who.name }
    saveDuty(d)
    setDuty(d)
    const then = signIn?.then
    setSignIn(null)
    if (then) await deliverAs(then, d)
    return null
  }
  const resolve = async (id: string, status: 'returned' | 'dismissed') => {
    setFailed(!(await sendEvent('lost.resolve', { id, status })))
    await refresh()
  }
  // the guest has finished: their ordering session at the table ends
  const closeTable = async (table: string) => {
    setFailed(!(await sendEvent('table.close', { table })))
    setClosing(null)
    await refresh()
    await linksQ.refresh()
  }

  const here = (table: string) => !sel || table === sel
  const queueCalls = calls.filter(c => here(c.table)).sort((a, b) => a.ts - b.ts)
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
          {duty
            ? <button type="button" className="btn ghost sm" onClick={signOut} title={t('switchWaiter')}>{t('onDuty', { name: duty.name })}</button>
            : <button type="button" className="btn ghost sm" onClick={() => setSignIn({ pick: waiters.length === 1 ? waiters[0] : null })}>{t('whoAmI')}</button>}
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
            {tables.map(info => {
              const shut = !!linksQ.data && !keyOf(info.table) && info.status === 'free'
              return <Tile key={info.table} info={info} closed={shut} selected={sel === info.table} label={t(shut ? 's_closed' : `s_${info.status}`)} onClick={() => setSel(sel === info.table ? null : info.table)} />
            })}
          </div>
        </section>

        <aside className="queue" aria-label={t('needsYou')}>
          <div className="queue-h">
            <h2>{sel ? t('forTable', { n: sel }) : t('needsYou')}{!sel && waiting > 0 && <span className="badge">{waiting}</span>}</h2>
            {sel && <button type="button" className="btn sm ghost" onClick={() => setSel(null)}>{t('all')}</button>}
          </div>
          <ul className="queue-list">
            {selected && linksQ.data && (
              <li className="qi table-link">
                {keyOf(selected.table)
                  ? (
                    <>
                      <p>{t('linkNow')}</p>
                      <code dir="ltr">{`t=${selected.table} · k=${keyOf(selected.table)}`}</code>
                      <div className="qi-b">
                        <a className="btn go" href={linkOf(selected.table)!} target="_blank" rel="noreferrer">{t('openLink')}</a>
                        <button type="button" className="btn ghost" onClick={() => { void copy(linkOf(selected.table)!) }}>{copied ? t('copied') : t('copyLink')}</button>
                      </div>
                    </>
                  )
                  : (
                    <>
                      <p>{t('closedNote')}</p>
                      <button type="button" className="btn go" onClick={() => { void openTable(selected.table) }}>{t('openTable')}</button>
                    </>
                  )}
              </li>
            )}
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
            {selected && selected.unpaid.length > 0 && <li className="qi"><p>{t('unpaidAtCashier', { n: selected.unpaid.length })}</p></li>}
            {queueCalls.map(c => (
              <li key={`call-${c.table}-${c.kind}`} className={`qi call ${c.kind}`}>
                <div className="qi-top"><b>{t('table', { n: c.table })}</b><span className="qi-t">{clock(now - c.ts)}</span></div>
                <p>{t(`call_${c.kind}`)}{c.kind === 'bill' ? ` · ${t('billAtCashier')}` : ''}</p>
                {/* the bill call stays until the cashier takes the money */}
                {c.kind === 'seat'
                  ? (
                    <div className="qi-b">
                      <button type="button" className="btn go" onClick={() => { void seat(c.table, true) }}>{t('seatYes')}</button>
                      <button type="button" className="btn ghost" onClick={() => { void seat(c.table, false) }}>{t('seatNo')}</button>
                    </div>
                  )
                  : c.kind !== 'bill' && <button type="button" className="btn go" onClick={() => { void answer(c.table, c.kind) }}>{t('answered')}</button>}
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
            {!queueCalls.length && !queueOrders.length && <li className="queue-empty">{t(sel ? 'nothingHere' : 'nothing')}</li>}
          </ul>
        </aside>
      </div>

      <div className="strips">
        {!armed && !muted && <p className="strip info" role="status">{t('enableSound')}</p>}
        {loaded && !online && <p className="strip warn" role="status">{t('offlineNote')}</p>}
        {failed && <p className="strip danger" role="alert">{t('failed')}</p>}
      </div>

      {signIn && (signIn.pick ? (
        <PinPad title={t('waiterPin', { name: signIn.pick.name })} onSubmit={checkPin} onCancel={() => setSignIn(null)} />
      ) : (
        <div className="scrim" role="presentation" onClick={() => setSignIn(null)}>
          <div className="modal who" role="dialog" aria-modal="true" aria-label={t('whoAmI')} onClick={e => e.stopPropagation()}>
            <p>{waiters.length ? t('pickWaiter') : t('noWaiters')}</p>
            {waiters.map(w => <button key={w.id} type="button" className="btn" onClick={() => setSignIn({ ...signIn, pick: w })}>{w.name}</button>)}
            <button type="button" className="btn ghost" onClick={() => setSignIn(null)}>{t('cancel')}</button>
          </div>
        </div>
      ))}
    </div>
  )
}

function Tile({ info, selected, closed, label, onClick }: { info: TableInfo; selected: boolean; closed?: boolean; label: string; onClick: () => void }) {
  const ready = info.orders.filter(o => o.status === 'ready').length
  return (
    <button type="button" className={`tile ${info.status}${closed ? ' closed' : ''}${selected ? ' sel' : ''}`} aria-pressed={selected} onClick={onClick}>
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
