import { useMemo } from 'react'
import { itemName, milkName } from '../../data/menu/menu'
import { isOpen } from '@shared/orders/types.ts'
import { useOrders } from '../../data/orders/useOrders'
import { brandOf, COUNTER } from '../../shared/branch'
import { MODE_NAMES } from '@shared/staff/modes.ts'
import { playTone } from '../../notifications/sound'
import { useAudioArmed } from '../../notifications/useAudioArmed'
import { useFresh } from '../../notifications/useFresh'
import { fmtMoney } from '../../shared/money'
import { useNow } from '../../shared/useNow'
import { useOps } from '../../shared/useOps'
import './display.css'

/*
  A screen for guests, read-only and in both languages at once, since it hangs where everyone can see it.
  Order numbers move from "Preparing" to "Ready"; while the cashier is ringing something up it shows that
  basket and the total beside the board.
*/
const FRESH_MS = 10_000

/** `quiet` hides the sound hint, for when a screen's playlist shows this board among other content. */
export function CustomerDisplay({ quiet = false }: { quiet?: boolean }) {
  const { orders, loaded, skew } = useOrders(2000)
  const { ops, mode } = useOps()
  const now = useNow(1000) + skew
  const armed = useAudioArmed()

  const open = useMemo(() => orders.filter(isOpen), [orders])
  const making = open.filter(o => o.status !== 'ready').sort((a, b) => a.ts - b.ts)
  const ready = open.filter(o => o.status === 'ready').sort((a, b) => (a.readyTs ?? a.ts) - (b.readyTs ?? b.ts))
  const readyIds = useMemo(() => new Set(ready.map(o => o.id)), [ready])
  useFresh(readyIds, loaded, () => playTone('ready'))

  const basket = ops?.basket ?? null
  const time = new Date(now).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

  if (mode === 'closed') {
    return (
      <div className="disp shut">
        <img src="/media/emblem.png" alt="" width="96" height="96" />
        <h1>{MODE_NAMES.closed[0]}</h1>
        <p>{MODE_NAMES.closed[1]}</p>
      </div>
    )
  }

  return (
    <div className={`disp${basket ? ' with-basket' : ''}`}>
      <header className="disp-top">
        <img src="/media/emblem.png" alt="" width="52" height="52" />
        <div className="disp-brand"><b>{brandOf().nameAr}</b><span>{brandOf().nameEn}</span></div>
        {mode !== 'open' && <span className={`mode-badge ${mode}`}>{MODE_NAMES[mode][0]} · {MODE_NAMES[mode][1]}</span>}
        <time className="disp-clock">{time}</time>
      </header>

      <main className="disp-board">
        <section className="dcol making" aria-label="Preparing">
          <h2>قيد التحضير <span>Preparing</span></h2>
          <ul>
            {making.map(o => <li key={o.id}><b>{o.no}</b>{o.table !== COUNTER && <i>{o.table}</i>}</li>)}
          </ul>
        </section>

        <section className="dcol done" aria-label="Ready">
          <h2>جاهز <span>Ready</span></h2>
          <ul>
            {ready.map(o => (
              <li key={o.id} className={now - (o.readyTs ?? o.ts) < FRESH_MS ? 'fresh' : ''}>
                <b>{o.no}</b>{o.table !== COUNTER && <i>{o.table}</i>}
              </li>
            ))}
          </ul>
        </section>
      </main>

      {basket && (
        <aside className="disp-basket" aria-label="Your order">
          {basket.guest && (
            <div className="disp-guest">
              <p className="hello">أهلاً {basket.guest.name || 'بك'} <span>Welcome{basket.guest.name ? ` ${basket.guest.name}` : ''}</span></p>
              <div className="disp-stamps" role="img" aria-label={`${basket.guest.next || basket.guest.goal} / ${basket.guest.goal}`}>
                {Array.from({ length: basket.guest.goal }, (_, i) => (
                  <i key={i} className={i < basket.guest!.stamps ? 'on' : i < (basket.guest!.next || basket.guest!.goal) ? 'next' : ''} />
                ))}
              </div>
              <p className="pts">نقاط الولاء · Loyalty <b>{basket.guest.next || basket.guest.goal}/{basket.guest.goal}</b> <em>+1</em></p>
              {basket.guest.reward && <p className="gift">بهذا الطلب تكتمل بطاقتك: هدية ولاء · This order completes your card: a reward</p>}
              {basket.guest.birthday === 'today' && <p className="gift">عيد ميلاد سعيد! لك هدية · Happy birthday! A gift is waiting for you</p>}
              {basket.guest.birthday === 'soon' && <p className="soon">عيد ميلادك قريب · Your birthday is coming up</p>}
            </div>
          )}
          <h2>طلبك <span>Your order</span></h2>
          <ul>
            {basket.lines.map((l, i) => (
              <li key={`${l.id}-${l.milk ?? ''}-${i}`}>
                <b>{l.qty}×</b>
                <span className="nm">
                  {itemName(l.id, 'ar')}<small>{itemName(l.id, 'en')}</small>
                  {milkName(l.milk, 'ar') && <em>{milkName(l.milk, 'ar')} · {milkName(l.milk, 'en')}</em>}
                </span>
                {l.price !== undefined && <span className="pr">{fmtMoney(l.price * l.qty)}</span>}
              </li>
            ))}
          </ul>
          {basket.total !== undefined && <div className="disp-total"><span>الإجمالي · Total</span><b>{fmtMoney(basket.total)}</b></div>}
        </aside>
      )}

      {!armed && !quiet && <p className="disp-hint">Tap once to turn on the ready chime · المس الشاشة لتفعيل نغمة الجاهز</p>}
    </div>
  )
}
