import { useState } from 'react'
import type { PublicStaff } from '@shared/staff/types.ts'
import { callEvent } from '../../shared/api'
import { fmtMoney } from '../../shared/money'
import { PinPad } from '../../shared/PinPad'
import { usePrefs, useT } from '../../shared/prefs-context'
import { printSlip } from '../../shared/print'
import { usePolled } from '../../shared/usePolled'

/*
  The drawer. A shift opens with the cash already in it (the float) and whoever opens it; every payment
  of real money is added up by the Backend (store/shifts.ts). A manager closes it by counting the cash,
  and the difference is kept in the owner's record for good.
*/

export interface Shift {
  id: string; openedTs: number; openedBy: string; float: number
  cash: number; card: number; refunds: number; expected: number
  closedTs?: number; closedBy?: string; counted?: number; difference?: number; note?: string
}

const S = {
  shift: ['الوردية', 'Shift'],
  noShift: ['لا توجد وردية مفتوحة', 'No shift is open'],
  openShift: ['فتح وردية', 'Open a shift'],
  float: ['النقد في الدرج عند البدء', 'Cash in the drawer to start'],
  who: ['مين بيفتح الوردية؟', 'Who is opening the shift?'],
  pinFor: ['رمز {name}', 'PIN for {name}'],
  openedBy: ['فتحها {name} الساعة {t}', 'Opened by {name} at {t}'],
  cash: ['نقداً', 'Cash'],
  card: ['بطاقة / CliQ', 'Card / CliQ'],
  refunds: ['مرتجعات', 'Refunds'],
  expected: ['المفروض بالدرج', 'Should be in the drawer'],
  counted: ['النقد اللي عدّيته', 'Cash you counted'],
  note: ['ملاحظة (اختياري)', 'Note (optional)'],
  closeShift: ['إغلاق الوردية وجرد الصندوق', 'Close the shift and count'],
  whichManager: ['الإغلاق للمسؤول. أي مسؤول؟', 'A manager closes it. Which one?'],
  managerPin: ['رمز المسؤول لإغلاق الوردية', 'Manager PIN to close the shift'],
  closed: ['أُغلقت الوردية', 'Shift closed'],
  diff: ['الفرق', 'Difference'],
  even: ['مضبوط', 'Exact'],
  over: ['زيادة', 'Over'],
  shortBy: ['نقص', 'Short'],
  print: ['اطبع ملخص الوردية', 'Print the shift summary'],
  recent: ['آخر الورديات', 'Recent shifts'],
  close: ['إغلاق', 'Close'],
  back: ['رجوع', 'Back'],
  wrongPin: ['الرمز غير صحيح', 'Wrong PIN'],
  lockedPin: ['محاولات كثيرة، انتظر قليلاً', 'Too many tries, wait a little'],
  notManager: ['هذا الرمز ليس لمسؤول', 'That PIN is not a manager’s'],
  failed: ['تعذّر، حاول مرة أخرى', 'Could not do it, try again'],
  alreadyOpen: ['في وردية مفتوحة أصلاً', 'A shift is already open']
} as const

type Step = { kind: 'view' } | { kind: 'open-who' } | { kind: 'open-pin'; staff: PublicStaff } | { kind: 'close-who' } | { kind: 'close-pin'; staff: PublicStaff } | { kind: 'done'; shift: Shift }

const time = (ts: number) => new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
const num = (v: string) => Number(v.replace(',', '.'))

export function ShiftPanel({ team, onClose }: { team: PublicStaff[]; onClose: () => void }) {
  const t = useT(S)
  const { lang } = usePrefs()
  const { data, refresh } = usePolled<{ open: Shift | null; recent: Shift[] }>('api/shift', 15_000)
  const [step, setStep] = useState<Step>({ kind: 'view' })
  const [float, setFloat] = useState('0')
  const [counted, setCounted] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const managers = team.filter(s => s.role === 'manager')
  const open = data?.open ?? null

  const pinError = (status: number) => t(status === 403 ? 'wrongPin' : status === 429 ? 'lockedPin' : status === 404 ? 'notManager' : status === 409 ? 'alreadyOpen' : 'failed')

  const openWith = async (staff: PublicStaff, pin: string) => {
    const r = await callEvent<{ shift: Shift }>('shift.open', { staffId: staff.id, pin, float: num(float) || 0 })
    if (r.status !== 200) return pinError(r.status)
    await refresh()
    setStep({ kind: 'view' })
    return null
  }
  const closeWith = async (staff: PublicStaff, pin: string) => {
    const r = await callEvent<{ shift: Shift }>('shift.close', { staffId: staff.id, pin, counted: num(counted), note })
    if (r.status !== 200 || !r.body) return pinError(r.status)
    await refresh()
    setStep({ kind: 'done', shift: r.body.shift })
    return null
  }

  const ar = lang === 'ar'
  const summary = (s: Shift) => {
    const row = (k: string, v: string) => `<div class="row"><span>${k}</span><span>${v}</span></div>`
    return `<div class="brand">${t('shift')}</div><div class="mute">${new Date(s.openedTs).toLocaleDateString('en-GB')} ${time(s.openedTs)} - ${s.closedTs ? time(s.closedTs) : ''}</div>
      <div class="sum">${row(ar ? 'فتحها' : 'Opened by', s.openedBy)}${row(ar ? 'أغلقها' : 'Closed by', s.closedBy ?? '')}
      ${row(t('float'), fmtMoney(s.float))}${row(t('cash'), fmtMoney(s.cash))}${row(t('card'), fmtMoney(s.card))}${row(t('refunds'), fmtMoney(s.refunds))}
      ${row(t('expected'), fmtMoney(s.expected))}${row(t('counted'), fmtMoney(s.counted ?? 0))}
      <div class="row tot"><span>${t('diff')}</span><span>${fmtMoney(s.difference ?? 0)}</span></div>${s.note ? `<div class="note">${s.note.replace(/[<>&]/g, '')}</div>` : ''}</div>`
  }
  const diffLabel = (d: number) => d === 0 ? t('even') : `${d > 0 ? t('over') : t('shortBy')} ${fmtMoney(Math.abs(d))}`

  if (step.kind === 'open-pin' || step.kind === 'close-pin') {
    const staff = step.staff
    return (
      <PinPad
        title={step.kind === 'open-pin' ? t('pinFor', { name: staff.name }) : t('managerPin')}
        onSubmit={pin => step.kind === 'open-pin' ? openWith(staff, pin) : closeWith(staff, pin)}
        onCancel={() => setStep({ kind: 'view' })}
      />
    )
  }

  const people = step.kind === 'open-who' ? team : step.kind === 'close-who' ? managers : []
  return (
    <div className="scrim" role="presentation" onClick={onClose}>
      <div className="modal shift" role="dialog" aria-modal="true" aria-label={t('shift')} onClick={e => e.stopPropagation()}>
        <h2>{t('shift')}</h2>

        {step.kind === 'done' ? (
          <>
            <p className="shift-big">{t('closed')}</p>
            <dl className="shift-sum">
              <dt>{t('expected')}</dt><dd>{fmtMoney(step.shift.expected)}</dd>
              <dt>{t('counted')}</dt><dd>{fmtMoney(step.shift.counted ?? 0)}</dd>
              <dt>{t('diff')}</dt><dd className={step.shift.difference ? 'bad' : 'good'}>{diffLabel(step.shift.difference ?? 0)}</dd>
            </dl>
            <div className="shift-a">
              <button type="button" className="btn" onClick={() => printSlip(t('shift'), summary(step.shift), lang)}>{t('print')}</button>
              <button type="button" className="btn ghost" onClick={onClose}>{t('close')}</button>
            </div>
          </>
        ) : people.length ? (
          <>
            <p>{step.kind === 'open-who' ? t('who') : t('whichManager')}</p>
            <div className="shift-who">
              {people.map(p => (
                <button key={p.id} type="button" className="btn" onClick={() => setStep(step.kind === 'open-who' ? { kind: 'open-pin', staff: p } : { kind: 'close-pin', staff: p })}>{p.name}</button>
              ))}
            </div>
            <button type="button" className="btn ghost" onClick={() => setStep({ kind: 'view' })}>{t('back')}</button>
          </>
        ) : !open ? (
          <>
            <p className="mute">{t('noShift')}</p>
            <label className="field">{t('float')}
              <input className="input" inputMode="decimal" value={float} onChange={e => setFloat(e.target.value)} />
            </label>
            <button type="button" className="btn go" onClick={() => { setError(null); setStep({ kind: 'open-who' }) }}>{t('openShift')}</button>
          </>
        ) : (
          <>
            <p className="mute">{t('openedBy', { name: open.openedBy, t: time(open.openedTs) })}</p>
            <dl className="shift-sum">
              <dt>{t('float')}</dt><dd>{fmtMoney(open.float)}</dd>
              <dt>{t('cash')}</dt><dd>{fmtMoney(open.cash)}</dd>
              <dt>{t('card')}</dt><dd>{fmtMoney(open.card)}</dd>
              {open.refunds !== 0 && <><dt>{t('refunds')}</dt><dd>{fmtMoney(open.refunds)}</dd></>}
              <dt className="strong">{t('expected')}</dt><dd className="strong">{fmtMoney(open.expected)}</dd>
            </dl>
            <label className="field">{t('counted')}
              <input className="input" inputMode="decimal" value={counted} onChange={e => setCounted(e.target.value)} />
            </label>
            <label className="field">{t('note')}
              <input className="input" maxLength={200} value={note} onChange={e => setNote(e.target.value)} />
            </label>
            <button type="button" className="btn go" disabled={counted.trim() === '' || !Number.isFinite(num(counted))}
              onClick={() => { setError(null); setStep({ kind: 'close-who' }) }}>{t('closeShift')}</button>
          </>
        )}
        {error && <p className="err" role="alert">{error}</p>}

        {step.kind === 'view' && !!data?.recent.length && (
          <details className="shift-recent">
            <summary>{t('recent')}</summary>
            <ul>
              {data.recent.map(s => (
                <li key={s.id}>
                  <span>{new Date(s.openedTs).toLocaleDateString('en-GB')} {time(s.openedTs)}–{s.closedTs ? time(s.closedTs) : ''}</span>
                  <span className={s.difference ? 'bad' : 'good'}>{diffLabel(s.difference ?? 0)}</span>
                  <button type="button" className="btn ghost sm" onClick={() => printSlip(t('shift'), summary(s), lang)}>{t('print')}</button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </div>
  )
}
