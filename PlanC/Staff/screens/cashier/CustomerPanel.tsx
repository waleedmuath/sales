import { useEffect, useRef, useState } from 'react'
import { birthdayNear, giftOwed, LOYALTY_GOAL, loyaltyOf, stampsOf } from '@shared/customers/logic.ts'
import { localClock } from '@shared/time.ts'
import type { Customer } from '@shared/customers/types.ts'
import { allergenLabel, milkLabel, sweetLabel } from '../../data/menu/menu'
import { usePrefs, useT } from '../../shared/prefs-context'
import { S } from './strings'

interface Props {
  customer: Customer | null
  onOpenScan: () => void
  onRemove: () => void
  onGift: () => void
}

/** Who is at the counter: what their card says, their stamps (and the one this order adds), birthday and allergies. */
export function CustomerPanel({ customer, onOpenScan, onRemove, onGift }: Props) {
  const t = useT(S)
  const { lang } = usePrefs()

  if (!customer) {
    return <button type="button" className="btn scan-btn" onClick={onOpenScan}>{t('scanCard')}</button>
  }

  const stamps = stampsOf(customer.points)
  const completes = stampsOf(customer.points + 1) === 0
  const today = localClock.dayKey(Date.now())
  const bd = birthdayNear(customer.birthday, today)
  const bdDate = customer.birthday
    ? new Date(customer.birthday + 'T00:00:00').toLocaleDateString(lang === 'ar' ? 'ar' : 'en', { day: 'numeric', month: 'long' })
    : ''

  return (
    <section className="cust" aria-label={t('scanTitle')}>
      <div className="cust-top">
        <b>{customer.name || t('guest')}</b>
        <code>{t('member', { m: customer.id })}</code>
        <button type="button" className="btn sm ghost" onClick={onRemove}>{t('removeGuest')}</button>
      </div>

      <div className="stamps" role="img" aria-label={t('stamps', { s: stamps, g: LOYALTY_GOAL })}>
        {Array.from({ length: LOYALTY_GOAL }, (_, i) => <i key={i} className={i < stamps ? 'on' : i === stamps ? 'next' : ''} />)}
      </div>
      <p className="cust-line">{t('stamps', { s: stamps, g: LOYALTY_GOAL })} · <span className="plus">{t('plusOne')}</span></p>
      {completes && <p className="cust-reward">{t('rewardNext')}</p>}
      {loyaltyOf(customer).rewards > 0 && <p className="cust-reward">{t('rewardReady')}</p>}

      {bd && (
        <div className="cust-bd">
          <span>{bd.state === 'today' ? t('bdToday') : t('bdSoon', { n: bd.days })}{bdDate ? ` · ${bdDate}` : ''}</span>
          {giftOwed(customer, today)
            ? <button type="button" className="btn sm go" onClick={onGift}>{t('giftGiven')}</button>
            : <span className="chip">{t('giftGiven')}</span>}
        </div>
      )}
      {!bd && bdDate && <p className="cust-line mute">{t('birthday', { d: bdDate })}</p>}

      <div className="cust-al">
        <small>{t('allergies')}</small>
        {customer.allergies.length
          ? <span className="al-chips">{customer.allergies.map(a => <b key={a} className="al-chip">{allergenLabel(a, lang)}</b>)}</span>
          : <span className="mute">{t('noAllergies')}</span>}
      </div>
      {(customer.milk || customer.sweet) && (
        <p className="cust-line mute">{t('prefs', { milk: milkLabel(customer.milk ?? 'whole', lang), sweet: sweetLabel(customer.sweet ?? 'regular', lang) })}</p>
      )}
    </section>
  )
}

interface DialogProps {
  /** resolves null when the card was accepted, or the message to show */
  onScan: (text: string) => Promise<string | null>
  onClose: () => void
}

/** For a card that has to be typed, or a reader that needs a box to type into. */
export function ScanDialog({ onScan, onClose }: DialogProps) {
  const t = useT(S)
  const input = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => { input.current?.focus() }, [])

  const submit = async () => {
    if (!text.trim() || busy) return
    setBusy(true)
    const err = await onScan(text.trim())
    setBusy(false)
    if (err) { setError(err); setText(''); input.current?.focus() } else onClose()
  }

  return (
    <div className="scrim" role="presentation" onClick={onClose}>
      <form className="modal cform" role="dialog" aria-modal="true" aria-label={t('scanTitle')} onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); void submit() }}>
        <h2>{t('scanTitle')}</h2>
        <p className="pad-sub">{t('scanHint')}</p>
        <input ref={input} className="input" dir="ltr" autoComplete="off" spellCheck={false} value={text} onChange={e => { setText(e.target.value); setError(null) }} />
        <p className={`pad-err${error ? ' show' : ''}`} role="alert">{error ?? ' '}</p>
        <div className="cform-b">
          <button type="button" className="btn ghost" onClick={onClose}>{t('cancel')}</button>
          <button type="submit" className="btn go" disabled={busy || !text.trim()}>{t('scanGo')}</button>
        </div>
      </form>
    </div>
  )
}
