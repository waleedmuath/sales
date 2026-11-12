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
import { OrderPanel } from './OrderPanel'
import { S } from './strings'
import { useCardScanner } from './useCardScanner'
import './cashier.css'

type Notice = { kind: 'ok' | 'error'; text: string }

const newId = () => `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`

/** The waiter opens the till for a table (#/cashier?table=05): the order is taken there, not at the counter. */
const presetTable = () => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('table')

export function Cashier() {
  const t = useT(S)
  const { orders, online, loaded, place, cancel, settle, release } = useOrders()
  const { mode } = useOps()
  const closed = !MODES[mode].acceptsOrders
  const [cart, setCartState] = useState<Cart>([])
  const [table, setTable] = useState(() => presetTable() ?? COUNTER)
  const byWaiter = useRef(!!presetTable())
  const [reward, setReward] = useState(false)
  const [takeaway, setTakeaway] = useState(() => !presetTable())
  const [pay, setPay] = useState<PayMethod>('cash')
  const [tab, setTab] = useState<'order' | 'open'>('order')
  const [sending, setSending] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [note, setNote] = useState('')
  const [scanning, setScanning] = useState(false)
  /** kept across a failed send so a retry cannot create the order twice; any edit starts a new one */
  const draftId = useRef<string | null>(null)

  const open = useMemo(() => orders.filter(isOpen), [orders])
  const busy = useMemo(() => new Set(open.map(o => o.table)), [open])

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
    const res = await place({ id: draftId.current, table, takeaway, pay, lines: cart, member: customer?.id, note: note.trim() || undefined, reward: reward && !!customer, source: byWaiter.current ? 'waiter' : 'cashier' })
    setSending(false)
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

  const cancelOrder = async (id: string) => {
    const o = orders.find(x => x.id === id)
    const ok = await cancel(id)
    if (o) setNotice(ok ? { kind: 'ok', text: t('cancelled', { no: o.no }) } : { kind: 'error', text: t('failed') })
  }

  return (
    <div className="pos">
      <header className="top">
        <a className="back" href="#/">{t('home')}</a>
        <h1 className="top-title">{t('title')}</h1>
        <ModeBadge mode={mode} />
        <div className="top-a">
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
          </div>
          {tab === 'order'
            ? <OrderPanel cart={cart} onCart={editCart} customer={customer} onOpenScan={() => setScanning(true)} onRemoveGuest={() => { draftId.current = null; setCustomer(null) }} onGift={() => { void giveGift() }} reward={reward} onReward={customer && loyaltyOf(customer).rewards > 0 ? (v: boolean) => { draftId.current = null; setReward(v) } : undefined} note={note} onNote={changeNote} table={table} onTable={pickTable} pay={pay} onPay={setPay} busy={busy} sending={sending} closed={closed} onSend={() => { void send() }} />
            : <OpenOrders orders={orders} onCancel={id => { void cancelOrder(id) }} onSettle={(id, p) => { void settle(id, p) }} onRelease={id => { void release(id) }} />}
        </aside>
      </div>

      {scanning && <ScanDialog onScan={scanCard} onClose={() => setScanning(false)} />}

      <div className="strips">
        {loaded && !online && <p className="strip warn" role="status">{t('offlineNote')}</p>}
        {closed && <p className="strip danger" role="status">{t('closedNote')}</p>}
        {notice && <p className={`strip ${notice.kind === 'ok' ? 'ok' : 'danger'}`} role={notice.kind === 'ok' ? 'status' : 'alert'}>{notice.text}</p>}
      </div>
    </div>
  )
}
