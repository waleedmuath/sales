import { useState } from 'react'
import type { BillShare, SplitMode, TableBill as Bill } from '@shared/bills/logic.ts'
import { MAX_PEOPLE, SPLIT_MODES } from '@shared/bills/logic.ts'
import { itemName } from '../../data/menu/menu'
import { sendEvent } from '../../shared/api'
import { fmtMoney } from '../../shared/money'
import { usePrefs, useT } from '../../shared/prefs-context'
import { usePolled } from '../../shared/usePolled'
import { S } from './strings'
import { brandOf } from '../../shared/branch'
import './bill.css'

/**
 * The shared bill of one table, on the cashier's screen (only the cashier takes money). The guests split it from their
 * phones; here the money is taken share by share, or all at once, in cash or by card. When everything
 * is covered the table's orders are paid and every guest gets their loyalty stamp.
 */
export function TableBill({ table, onChange }: { table: string; onChange?: () => void }) {
  const t = useT(S)
  const { lang } = usePrefs()
  const { data, refresh } = usePolled<{ bill: Bill }>(`/api/bill?table=${encodeURIComponent(table)}`, 2500)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const bill = data?.bill
  const hotel = brandOf().kind === 'hotel'
  if (!bill || !bill.orders) return null

  const act = async (type: string, payload: object) => {
    setBusy(true)
    const ok = await sendEvent(type, { table, ...payload })
    setFailed(!ok)
    await refresh()
    onChange?.()
    setBusy(false)
  }
  const label = (s: BillShare) => (s.key === 'rest' ? t('billRest') : s.key === 'staff' ? t('billStaff') : /^p\d+$/.test(s.key) ? t('billPerson', { n: s.key.slice(1) }) : s.label)
  const sep = lang === 'ar' ? '، ' : ', '

  return (
    <li className="qi bill">
      <div className="qi-top">
        <b>{t('billTitle')}</b>
        <span className="qi-where">{t('billOrders', { n: bill.orders })}</span>
        <span className="qi-t">{fmtMoney(bill.left)}</span>
      </div>

      {bill.requests.length > 0 && (
        <p className="bill-req">
          {bill.requests.map(r => t('billAsked', { name: r.name, how: t(r.method === 'room' ? 'paidRoom' : r.method === 'card' ? 'byCard' : 'byCash') })).join(' · ')}
        </p>
      )}

      <div className="bill-seg" role="radiogroup" aria-label={t('billSplit')}>
        {SPLIT_MODES.map((m: SplitMode) => (
          <button key={m} type="button" role="radio" aria-checked={bill.mode === m} className={bill.mode === m ? 'on' : ''} disabled={busy} onClick={() => { void act('bill.split', { mode: m }) }}>{t(`split_${m}`)}</button>
        ))}
      </div>
      {bill.mode === 'equal' && (
        <div className="bill-people">
          <button type="button" className="btn sm ghost" disabled={busy || bill.people <= 1} onClick={() => { void act('bill.split', { people: bill.people - 1 }) }} aria-label="-">−</button>
          <span>{t('billPeople', { n: bill.people })}</span>
          <button type="button" className="btn sm ghost" disabled={busy || bill.people >= MAX_PEOPLE} onClick={() => { void act('bill.split', { people: bill.people + 1 }) }} aria-label="+">+</button>
        </div>
      )}

      <ul className="bill-shares">
        {bill.shares.map(s => (
          <li key={s.key} className={s.left <= 0 ? 'done' : ''}>
            <div className="bs-h">
              <b>{label(s)}</b>
              <span className="bs-amt">{s.left <= 0 ? `✓ ${fmtMoney(s.due)}` : fmtMoney(s.left)}</span>
            </div>
            {s.paid > 0 && s.left > 0 && <small>{t('billPart', { paid: fmtMoney(s.paid), due: fmtMoney(s.due) })}</small>}
            {bill.mode === 'items' && s.member && (
              <small>{bill.units.filter(u => u.claimedBy.includes(s.member!)).map(u => itemName(u.line.id, lang) + (u.claimedBy.length > 1 ? ` (½${u.claimedBy.length > 2 ? `/${u.claimedBy.length}` : ''})` : '')).join(sep)}</small>
            )}
            {s.left > 0 && (
              <div className="qi-b">
                <button type="button" className="btn sm go" disabled={busy} onClick={() => { void act('bill.pay', { share: s.key, pay: 'cash' }) }}>{t('paidCash')}</button>
                <button type="button" className="btn sm go" disabled={busy} onClick={() => { void act('bill.pay', { share: s.key, pay: 'card' }) }}>{t('paidCard')}</button>
                {hotel && <button type="button" className="btn sm go" disabled={busy} onClick={() => { void act('bill.pay', { share: s.key, pay: 'room' }) }}>{t('paidRoom')}</button>}
              </div>
            )}
          </li>
        ))}
      </ul>

      {bill.left > 0 && bill.shares.filter(s => s.left > 0).length > 1 && (
        <div className="bill-all">
          <span>{t('billAll', { amt: fmtMoney(bill.left) })}</span>
          <div className="qi-b">
            <button type="button" className="btn sm ghost" disabled={busy} onClick={() => { void act('bill.pay', { share: 'all', pay: 'cash' }) }}>{t('paidCash')}</button>
            <button type="button" className="btn sm ghost" disabled={busy} onClick={() => { void act('bill.pay', { share: 'all', pay: 'card' }) }}>{t('paidCard')}</button>
            {hotel && <button type="button" className="btn sm ghost" disabled={busy} onClick={() => { void act('bill.pay', { share: 'all', pay: 'room' }) }}>{t('paidRoom')}</button>}
          </div>
        </div>
      )}
      {failed && <p className="qi-allergy">{t('failed')}</p>}
    </li>
  )
}
