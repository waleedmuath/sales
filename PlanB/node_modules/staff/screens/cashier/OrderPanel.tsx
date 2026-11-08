import type { Customer } from '@shared/customers/types.ts'
import { useState } from 'react'
import { allergenLabel, conflictsWith, itemName, menuItem, milkLabel, MILK_IDS, takesMilk } from '../../data/menu/menu'
import type { PayMethod } from '@shared/orders/types.ts'
import { COUNTER, TABLES } from '../../shared/branch'
import { fmtMoney, taxOf } from '../../shared/money'
import { usePrefs, useT } from '../../shared/prefs-context'
import { bumpQty, cartTotal, setChoice, type Cart } from './cart'
import { CustomerPanel } from './CustomerPanel'
import { S } from './strings'

interface Props {
  cart: Cart
  customer: Customer | null
  onOpenScan: () => void
  onRemoveGuest: () => void
  onGift: () => void
  /** a completed card pays for the cheapest drink; absent when the guest has no reward waiting */
  reward: boolean
  onReward?: (v: boolean) => void
  note: string
  onNote: (v: string) => void
  /** edits are functions of the latest cart, so two quick taps never overwrite each other */
  onCart: (edit: (c: Cart) => Cart) => void
  table: string
  onTable: (t: string) => void
  pay: PayMethod
  onPay: (p: PayMethod) => void
  /** tables that already have an open order */
  busy: ReadonlySet<string>
  sending: boolean
  /** the café is closed, so nothing can be sent */
  closed: boolean
  onSend: () => void
}

export function OrderPanel({ cart, onCart, customer, onOpenScan, onRemoveGuest, onGift, reward, onReward, note, onNote, table, onTable, pay, onPay, busy, sending, closed, onSend }: Props) {
  const t = useT(S)
  const { lang } = usePrefs()
  const subtotal = cartTotal(cart)
  const drinks = cart.filter(l => (menuItem(l.id)?.sizes?.length ?? 0) > 0)
  const discount = reward && drinks.length ? Math.min(...drinks.map(l => l.price)) : 0
  const total = Math.round((subtotal - discount + taxOf(subtotal - discount)) * 1000) / 1000
  const [given, setGiven] = useState('')
  const change = Number(given) - total
  const sep = lang === 'ar' ? '، ' : ', '

  return (
    <div className="order-panel">
      <div className="order-scroll">
      <CustomerPanel customer={customer} onOpenScan={onOpenScan} onRemove={onRemoveGuest} onGift={onGift} />
      {cart.length === 0 ? (
        <p className="cart-empty">{t('emptyCart')}</p>
      ) : (
        <ul className="cart">
          {cart.map((l, i) => (
            <li key={`${l.id}-${l.milk ?? ''}-${l.size ?? ''}`} className="cart-line">
              <div className="cart-top">
                <span className="cart-n">{itemName(l.id, lang)}</span>
                <b className="cart-p">{fmtMoney(l.price * l.qty)}</b>
              </div>
              {customer && (() => {
                const hit = conflictsWith(l, customer.allergies)
                return <>
                  {hit.contains.length > 0 && <p className="cart-warn" role="alert">⚠ {t('conflict', { list: hit.contains.map(a => allergenLabel(a, lang)).join(sep) })}</p>}
                  {hit.may.length > 0 && <p className="cart-warn may" role="alert">⚠ {t('mayContain', { list: hit.may.map(a => allergenLabel(a, lang)).join(sep) })}</p>}
                </>
              })()}
              <div className="cart-bot">
                <div className="stepper">
                  <button type="button" className="step" aria-label={t('qtyDown')} onClick={() => onCart(c => bumpQty(c, i, -1))}>−</button>
                  <b className="step-n">{l.qty}</b>
                  <button type="button" className="step" aria-label={t('qtyUp')} onClick={() => onCart(c => bumpQty(c, i, 1))}>+</button>
                </div>
                {(menuItem(l.id)?.sizes?.length ?? 0) > 1 && (
                  <div className="milks" role="group">
                    {menuItem(l.id)!.sizes!.map(sz => (
                      <button key={sz.id} type="button" className={`mk${l.size === sz.id ? ' on' : ''}`} aria-pressed={l.size === sz.id} onClick={() => onCart(c => setChoice(c, i, { size: sz.id }))}>{sz.id}</button>
                    ))}
                  </div>
                )}
                {takesMilk(l.id) && (
                  <div className="milks" role="group">
                    {MILK_IDS.map(m => (
                      <button key={m} type="button" className={`mk${l.milk === m ? ' on' : ''}`} aria-pressed={l.milk === m} onClick={() => onCart(c => setChoice(c, i, { milk: m }))}>
                        {milkLabel(m, lang)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <label className="note">{t('note')}
        <textarea className="input" rows={2} maxLength={200} value={note} placeholder={t('notePlaceholder')} onChange={e => onNote(e.target.value)} />
      </label>

      <div className="opts">
        <h3>{t('where')}</h3>
        <div className="where">
          {[COUNTER, ...TABLES].map(w => (
            <button key={w} type="button" className={`wh${table === w ? ' on' : ''}`} aria-pressed={table === w} onClick={() => onTable(w)} title={busy.has(w) ? t('busy') : undefined}>
              {w === COUNTER ? t('takeaway') : w}
              {busy.has(w) && <i className="dot" aria-label={t('busy')} />}
            </button>
          ))}
        </div>
        <h3>{t('pay')}</h3>
        <div className="seg" role="group">
          <button type="button" className={pay === 'cash' ? 'on' : ''} aria-pressed={pay === 'cash'} onClick={() => onPay('cash')}>{t('cash')}</button>
          <button type="button" className={pay === 'card' ? 'on' : ''} aria-pressed={pay === 'card'} onClick={() => onPay('card')}>{t('card')}</button>
        </div>
        {pay === 'cash' && cart.length > 0 && (
          <label className="note">{t('given')}
            <input className="input" inputMode="decimal" dir="ltr" value={given} onChange={e => setGiven(e.target.value.replace(/[^\d.]/g, ''))} />
            {given && Number.isFinite(change) && <b className={change < 0 ? 'cart-warn' : 'change'}>{change < 0 ? t('short', { n: fmtMoney(-change) }) : t('change', { n: fmtMoney(change) })}</b>}
          </label>
        )}
        {onReward && (
          <label className="reward-row">
            <input type="checkbox" checked={reward} onChange={e => onReward(e.target.checked)} />
            <span>{t('useReward')}</span>
          </label>
        )}
      </div>
      </div>

      <footer className="checkout">
        {discount > 0 && <div className="sum sub"><span>{t('rewardLine')}</span><b>−{fmtMoney(discount)}</b></div>}
        {Math.abs(total - subtotal + discount) > 0.0005 && <div className="sum sub"><span>{t('tax')}</span><b>{fmtMoney(total - subtotal + discount)}</b></div>}
        <div className="sum"><span>{t('total')}</span><b>{fmtMoney(total)}</b></div>
        <div className="checkout-b">
          <button type="button" className="btn ghost" disabled={!cart.length || sending} onClick={() => { setGiven(''); onCart(() => []) }}>{t('clear')}</button>
          <button type="button" className="btn go send" disabled={!cart.length || sending || closed} onClick={onSend}>{sending ? t('sending') : t('send')}</button>
        </div>
      </footer>
    </div>
  )
}
