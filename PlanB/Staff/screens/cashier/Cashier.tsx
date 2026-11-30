import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MODES } from '@shared/staff/modes.ts'
import { LOYALTY_GOAL, loyaltyOf, stampsOf } from '@shared/customers/logic.ts'
import type { Customer } from '@shared/customers/types.ts'
import { isOpen, type PayMethod } from '@shared/orders/types.ts'
import { useOrders } from '../../data/orders/useOrders'
import { COUNTER } from '../../shared/branch'
import { callEvent, sendEvent } from '../../shared/api'
import { ModeBadge } from '../../shared/ModeBadge'
import { PrefsButtons } from '../../shared/PrefsButtons'
import { useT } from '../../shared/prefs-context'
import { useOps } from '../../shared/useOps'
import { addItem, cartCount, type Cart } from './cart'
import { ScanDialog } from './CustomerPanel'
import { MenuGrid } from './MenuGrid'
import { OpenOrders } from './OpenOrders'
import { TableBill } from '../waiter/TableBill'
import { OrderPanel } from './OrderPanel'
import { S } from './strings'
import { useCardScanner } from './useCardScanner'
import { PinPad } from '../../shared/PinPad'
import { ShiftPanel, type Shift } from './ShiftPanel'
import { dismissRefused, queueOrder, useOutbox } from '../../shared/outbox'
import { usePolled } from '../../shared/usePolled'
import type { PublicStaff } from '@shared/staff/types.ts'

const NO_TEAM: PublicStaff[] = []
import './cashier.css'

type Notice = { kind: 'ok' | 'error'; text: string }

const newId = () => `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`

/** The waiter opens the till for a table (#/cashier?table=05): the order is taken there, not at the counter. */
const presetTable = () => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('table')

export function Cashier() {
  const t = useT(S)
  const { orders, online, loaded, place, cancel, settle, release } = useOrders()
  const { mode, ops, refresh: refreshOps } = useOps()
  const closed = !MODES[mode].acceptsOrders
  const [cart, setCartState] = useState<Cart>([])
  const [table, setTable] = useState(() => presetTable() ?? COUNTER)
  const byWaiter = useRef(!!presetTable())
  const [reward, setReward] = useState(false)
  const [takeaway, setTakeaway] = useState(() => !presetTable())
  const [pay, setPay] = useState<PayMethod>('cash')
  const [tab, setTab] = useState<'order' | 'open' | 'bills'>('order')
  const [sending, setSending] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [note, setNote] = useState('')
  const [scanning, setScanning] = useState(false)
  /** kept across a failed send so a retry cannot create the order twice; any edit starts a new one */
  const draftId = useRef<string | null>(null)

  const open = useMemo(() => orders.filter(isOpen), [orders])
  const busy = useMemo(() => new Set(open.map(o => o.table)), [open])
  // tables whose guests still owe: the money is the cashier's, the tables that asked for the bill first
  const asked = useMemo(() => new Set((ops?.calls ?? []).filter(c => c.kind === 'bill').map(c => c.table)), [ops])
  const owing = useMemo(() => [...new Set(orders.filter(o => !o.cancelled && !o.paid && o.table !== COUNTER).map(o => o.table))]
    .sort((a, b) => Number(asked.has(b)) - Number(asked.has(a)) || a.localeCompare(b)), [orders, asked])

  const editCart = (edit: (c: Cart) => Cart) => { draftId.current = null; setCartState(edit) }
  // the takeaway button is the counter: those orders are taken away, and the guest's pager follows them
  const pickTable = (w: string) => { draftId.current = null; setTable(w); setTakeaway(w === COUNTER) }
  const changeNote = (v: string) => { draftId.current = null; setNote(v) }

  // a card the reader typed in, or typed by hand in the dialog: the Backend reads it and answers with the member
  const scanCard = useCallback(async (text: string): Promise<string | null> => {
    const { status, body } = await callEvent<{ customer: Customer }>('customer.scan', { text })
    if (status === 200 && body) { draftId.current = null; setCustomer(body.customer); setReward(false); return null }
    return t(status === 404 ? 'unknownMember' : status === 400 ? 'notACard' : 'failed')
  }, [t])
  useCardScanner(text => { void scanCard(text).then(err => { if (err) setNotice({ kind: 'error', text: err }) }) }, !scanning)

  const giveGift = async () => {
    if (!customer) return
    const { status, body } = await callEvent<{ customer: Customer }>('customer.gift', { member: customer.id })
    if (status === 200 && body) setCustomer(body.customer)
  }

  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => setNotice(null), notice.kind === 'ok' ? 4000 : 7000)
    return () => clearTimeout(id)
  }, [notice])

  // the customer display shows what is being rung up; one basket at a time, so one cashier
  useEffect(() => {
    if (!online) return
    const id = setTimeout(() => {
      void (cart.length ? sendEvent('basket.update', { table, lines: cart, member: customer?.id }) : sendEvent('basket.clear', {}))
    }, 300)
    return () => clearTimeout(id)
  }, [cart, table, online, customer?.id])
  useEffect(() => () => { void sendEvent('basket.clear', {}) }, [])

  const send = async () => {
    if (!cart.length || sending || closed) return
    setSending(true)
    draftId.current ??= newId()
    const input = { id: draftId.current, table, takeaway, pay, lines: cart, member: customer?.id, note: note.trim() || undefined, reward: reward && !!customer, source: byWaiter.current ? 'waiter' as const : 'cashier' as const }
    const res = await place(input)
    setSending(false)
    if (res.status === 0) {
      // no internet: the order is kept on this device and goes by itself when the connection is back
      queueOrder(input)
      draftId.current = null
      setCartState([])
      setNote('')
      setCustomer(null)
      setReward(false)
      setNotice({ kind: 'ok', text: t('savedOffline') })
      return
    }
    if (res.status !== 200 || !res.body?.order) {
      setNotice({ kind: 'error', text: res.status === 409 && res.body?.error === 'sold out' ? t('soldOutNow') : res.status === 409 ? t('closedNote') : t('failed') })
      return
    }
    const { order, customer: after } = res.body
    draftId.current = null
    setCartState([])
    setTable(COUNTER)
    setTakeaway(true)
    setNote('')
    setCustomer(null)
    setReward(false)
    // a point was counted for the member; say where their card stands now
    const points = after?.points
    setNotice({
      kind: 'ok',
      text: points === undefined ? t('sent', { no: order.no })
        : stampsOf(points) === 0 ? t('cardDone', { no: order.no })
        : t('sentPoints', { no: order.no, s: stampsOf(points), g: LOYALTY_GOAL })
    })
    if (byWaiter.current) window.location.hash = '#/waiter'
  }

  // an order that is paid or being made asks for the manager before it goes
  const [guarded, setGuarded] = useState<{ id: string; no: number } | null>(null)
  const [managerPick, setManagerPick] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const team = usePolled<{ staff: PublicStaff[] }>('api/staff', 60_000).data?.staff ?? NO_TEAM
  const managers = team.filter(s => s.role === 'manager')
  const managerId = managerPick ?? (managers.length === 1 ? managers[0].id : null)

  // orders kept on this device while the internet was down
  const outbox = useOutbox(useCallback(() => setNotice({ kind: 'ok', text: t('outboxSent') }), [t]))

  // the drawer: the header says whether a shift is open, so nobody takes money without one
  const [shiftOpen, setShiftOpen] = useState(false)
  const shift = usePolled<{ open: Shift | null }>('api/shift', 60_000)

  const cancelOrder = async (id: string) => {
    const o = orders.find(x => x.id === id)
    const status = await cancel(id)
    if (!o) return
    if (status === 200) setNotice({ kind: 'ok', text: t('cancelled', { no: o.no }) })
    else if (status === 403) { setGuarded({ id, no: o.no }); setManagerPick(null); setReason('') }
    else setNotice({ kind: 'error', text: t('failed') })
  }

  const cancelWithPin = async (pin: string): Promise<string | null> => {
    if (!guarded || !managerId) return null
    const status = await cancel(guarded.id, { staffId: managerId, pin, reason })
    if (status === 200) { setNotice({ kind: 'ok', text: t('cancelled', { no: guarded.no }) }); setGuarded(null); return null }
    return t(status === 403 ? 'wrongPin' : status === 429 ? 'lockedPin' : status === 404 ? 'notManager' : 'failed')
  }

  return (
    <div className="pos">
      <header className="top">
        <a className="back" href="#/">{t('home')}</a>
        <h1 className="top-title">{t('title')}</h1>
        <ModeBadge mode={mode} />
        <div className="top-a">
          <button type="button" className={`btn ghost sm shift-btn${shift.data && !shift.data.open ? ' off' : ''}`} onClick={() => setShiftOpen(true)}>
            {t(shift.data?.open ? 'shiftOn' : 'shiftOff')}
          </button>
          {loaded && <span className={`pill${online ? ' on' : ''}`}><i />{online ? t('online') : t('offline')}</span>}
          <PrefsButtons />
        </div>
      </header>

      <div className="pos-body">
        <MenuGrid onAdd={id => editCart(c => addItem(c, id, customer?.milk))} />

        <aside className="side-panel">
          <div className="seg tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'order'} className={tab === 'order' ? 'on' : ''} onClick={() => setTab('order')}>
              {t('tabOrder')}{cartCount(cart) > 0 && <span className="badge">{cartCount(cart)}</span>}
            </button>
            <button type="button" role="tab" aria-selected={tab === 'open'} className={tab === 'open' ? 'on' : ''} onClick={() => setTab('open')}>
              {t('tabOpen')}{open.length > 0 && <span className="badge">{open.length}</span>}
            </button>
            <button type="button" role="tab" aria-selected={tab === 'bills'} className={tab === 'bills' ? 'on' : ''} onClick={() => setTab('bills')}>
              {t('tabBills')}{asked.size > 0 && <span className="badge">{asked.size}</span>}
            </button>
          </div>
          {tab === 'order'
            ? <OrderPanel cart={cart} onCart={editCart} customer={customer} onOpenScan={() => setScanning(true)} onRemoveGuest={() => { draftId.current = null; setCustomer(null) }} onGift={() => { void giveGift() }} reward={reward} onReward={customer && loyaltyOf(customer).rewards > 0 ? (v: boolean) => { draftId.current = null; setReward(v) } : undefined} note={note} onNote={changeNote} table={table} onTable={pickTable} pay={pay} onPay={setPay} busy={busy} sending={sending} closed={closed} onSend={() => { void send() }} />
            : tab === 'open'
              ? <OpenOrders orders={orders} onCancel={id => { void cancelOrder(id) }} onSettle={(id, p) => { void settle(id, p) }} onRelease={id => { void release(id) }} />
              : owing.length
                ? <ul className="bill-list">{owing.map(tb => (
                  <li key={tb} className={`qi${asked.has(tb) ? ' asked' : ''}`}>
                    <b>{t('table', { n: tb })}{asked.has(tb) ? ` · ${t('askedBill')}` : ''}</b>
                    <ul className="bill-list"><TableBill table={tb} onChange={() => { void refreshOps() }} /></ul>
                  </li>
                ))}</ul>
                : <p className="cart-empty">{t('noBills')}</p>}
        </aside>
      </div>

      {shiftOpen && <ShiftPanel team={team} onClose={() => { setShiftOpen(false); void shift.refresh() }} />}
      {scanning && <ScanDialog onScan={scanCard} onClose={() => setScanning(false)} />}

      {guarded && (managerId ? (
        <PinPad
          title={t('managerPin', { no: guarded.no })}
          subtitle={<input className="input" value={reason} maxLength={200} placeholder={t('cancelReason')} onChange={e => setReason(e.target.value)} />}
          onSubmit={cancelWithPin}
          onCancel={() => setGuarded(null)}
        />
      ) : (
        <div className="scrim" role="presentation" onClick={() => setGuarded(null)}>
          <div className="modal who" role="dialog" aria-modal="true" aria-label={t('whichManager')} onClick={e => e.stopPropagation()}>
            <p>{t('needManager', { no: guarded.no })}</p>
            {managers.map(m => <button key={m.id} type="button" className="btn" onClick={() => setManagerPick(m.id)}>{m.name}</button>)}
            <button type="button" className="btn ghost" onClick={() => setGuarded(null)}>{t('cancel')}</button>
          </div>
        </div>
      ))}

      <div className="strips">
        {loaded && !online && <p className="strip warn" role="status">{t('offlineNote')}</p>}
        {outbox.waiting.length > 0 && <p className="strip warn" role="status">{t('outboxWaiting', { n: outbox.waiting.length })}</p>}
        {outbox.refused.map(o => (
          <p key={o.id} className="strip danger" role="alert">
            {t('outboxRefused', { r: o.reason === 'sold out' ? t('soldOutReason') : o.reason })}
            <button type="button" className="btn ghost sm" onClick={() => dismissRefused(o.id)}>{t('dismiss')}</button>
          </p>
        ))}
        {closed && <p className="strip danger" role="status">{t('closedNote')}</p>}
        {notice && <p className={`strip ${notice.kind === 'ok' ? 'ok' : 'danger'}`} role={notice.kind === 'ok' ? 'status' : 'alert'}>{notice.text}</p>}
      </div>
    </div>
  )
}
