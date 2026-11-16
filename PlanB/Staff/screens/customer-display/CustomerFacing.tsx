import { brandOf } from '../../shared/branch'
import { itemName, milkName } from '../../data/menu/menu'
import { MODE_NAMES } from '@shared/staff/modes.ts'
import { fmtMoney } from '../../shared/money'
import { useNow } from '../../shared/useNow'
import { useOps } from '../../shared/useOps'
import './display.css'

/*
  The screen that faces the guest at the till: what the cashier has rung up so far, each line with its
  price, the total, and the guest's loyalty stamps when their card was scanned. In both languages at
  once, like the board. Allergies are never shown here: this screen can be read by the next in line.
*/
export function CustomerFacing() {
  const { ops, mode } = useOps(1000)
  const now = useNow(1000)
  const basket = ops?.basket ?? null
  const g = basket?.guest
  const time = new Date(now).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

  if (mode === 'closed') {
    return <div className="disp shut"><img src="/media/emblem.png" alt="" width="96" height="96" /><h1>{MODE_NAMES.closed[0]}</h1><p>{MODE_NAMES.closed[1]}</p></div>
  }

  return (
    <div className="cf">
      <header className="disp-top">
        <img src="/media/emblem.png" alt="" width="52" height="52" />
        <div className="disp-brand"><b>{brandOf().nameAr}</b><span>{brandOf().nameEn}</span></div>
        <time className="disp-clock">{time}</time>
      </header>
      <main className="cf-main">
        {!basket ? (
          <p className="cf-idle">أهلاً بكم في {brandOf().shortAr} <span>Welcome to {brandOf().shortEn}</span></p>
        ) : (
          <aside className="disp-basket" aria-label="Your order">
            {g && (
              <div className="disp-guest">
                <p className="hello">أهلاً {g.name || 'بك'} <span>Welcome{g.name ? ` ${g.name}` : ''}</span></p>
                <div className="disp-stamps" role="img" aria-label={`${g.next || g.goal} / ${g.goal}`}>
                  {Array.from({ length: g.goal }, (_, i) => <i key={i} className={i < g.stamps ? 'on' : i < (g.next || g.goal) ? 'next' : ''} />)}
                </div>
                <p className="pts">نقاط الولاء · Loyalty <b>{g.next || g.goal}/{g.goal}</b> <em>+1</em></p>
                {g.reward && <p className="gift">بهذا الطلب تكتمل بطاقتك: هدية ولاء · This order completes your card: a reward</p>}
                {g.birthday === 'today' && <p className="gift">عيد ميلاد سعيد! لك هدية · Happy birthday! A gift is waiting for you</p>}
                {g.birthday === 'soon' && <p className="soon">عيد ميلادك قريب · Your birthday is coming up</p>}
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
      </main>
    </div>
  )
}
