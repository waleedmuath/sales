import { useState } from 'react'
import type { OrderLine } from '@shared/orders/types.ts'
import { itemName } from '../../data/menu/menu'
import { sendEvent } from '../../shared/api'
import { fmtMoney } from '../../shared/money'
import { PrefsButtons } from '../../shared/PrefsButtons'
import { usePrefs, useT } from '../../shared/prefs-context'
import { usePolled } from '../../shared/usePolled'

/*
  Hotel reception. Every order a guest put "on the room" lands here, grouped by room: what was
  ordered, when, and the room's running total. At checkout the receptionist takes the money (cash or
  card) and the room's folio starts empty again.
*/

interface Folio { room: string; total: number; orders: { id: string; no: number; ts: number; total: number; lines: OrderLine[] }[] }

const S = {
  title: ['الاستقبال', 'Reception'],
  lead: ['حساب كل غرفة: الطلبات اللي انحسبت على الغرفة ولسا ما اندفعت.', 'Each room\'s folio: orders charged to the room and not yet settled.'],
  home: ['الرئيسية', 'Home'],
  none: ['ما في غرف عليها حساب مفتوح.', 'No room has an open folio.'],
  room: ['غرفة {n}', 'Room {n}'],
  orders: ['{n} طلب', '{n} orders'],
  order: ['طلب #{n}', 'Order #{n}'],
  cash: ['تسوية نقداً', 'Settle in cash'],
  card: ['تسوية بالبطاقة أو CliQ', 'Settle by card or CliQ'],
  failed: ['ما زبطت التسوية، جرّب مرة ثانية', 'Could not settle, try again'],
  offline: ['لا يوجد اتصال بالخادم', 'No connection to the server'],
  notHotel: ['هذا المكان مش مضبوط كفندق. المالك بيغيّرها من الإعدادات ← هوية المكان.', 'This venue is not set as a hotel. The owner changes it in Settings → Brand.']
} as const

export function Reception() {
  const t = useT(S)
  const { lang } = usePrefs()
  const { data, online, refresh } = usePolled<{ folios: Folio[] }>('/api/folios', 4000)
  const [busy, setBusy] = useState('')
  const [failed, setFailed] = useState(false)
  const folios = data?.folios ?? []
  const settle = async (room: string, pay: 'cash' | 'card') => {
    setBusy(room)
    setFailed(!(await sendEvent('folio.close', { room, pay })))
    await refresh()
    setBusy('')
  }
  const time = (ts: number) => new Date(ts).toLocaleString(lang === 'ar' ? 'ar' : 'en', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

  return (
    <main className="home reception">
      <header className="home-head">
        <img src="/media/emblem.png" alt="" width="44" height="44" />
        <div>
          <h1>{t('title')}</h1>
          <p>{t('lead')}</p>
        </div>
        <div className="top-a">
          <a className="btn sm ghost" href="#/">{t('home')}</a>
          <PrefsButtons />
        </div>
      </header>
      {data && !online && <p className="rc-note">{t('offline')}</p>}
      {failed && <p className="rc-note bad">{t('failed')}</p>}
      {data && folios.length === 0 && <p className="rc-note">{t('none')}</p>}
      <div className="rc-grid">
        {folios.map(f => (
          <section key={f.room} className="rc-room">
            <header>
              <h2>{t('room', { n: f.room })}</h2>
              <span>{t('orders', { n: f.orders.length })}</span>
              <b>{fmtMoney(f.total)}</b>
            </header>
            <ul>
              {f.orders.map(o => (
                <li key={o.id}>
                  <div><b>{t('order', { n: o.no })}</b><time>{time(o.ts)}</time><span>{fmtMoney(o.total)}</span></div>
                  <small>{o.lines.map(l => `${l.qty}× ${itemName(l.id, lang)}`).join(lang === 'ar' ? '، ' : ', ')}</small>
                </li>
              ))}
            </ul>
            <div className="rc-pay">
              <button type="button" className="btn go" disabled={busy === f.room} onClick={() => { void settle(f.room, 'cash') }}>{t('cash')}</button>
              <button type="button" className="btn go" disabled={busy === f.room} onClick={() => { void settle(f.room, 'card') }}>{t('card')}</button>
            </div>
          </section>
        ))}
      </div>
    </main>
  )
}
