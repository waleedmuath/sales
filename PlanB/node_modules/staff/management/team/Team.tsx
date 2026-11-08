import { useState } from 'react'
import { ROLES, type PublicStaff, type Role, type Shift } from '@shared/staff/types.ts'
import { callEvent } from '../../shared/api'
import { useManagerAuth, withManager } from '../../shared/manager'
import { usePrefs, useT } from '../../shared/prefs-context'
import { ROLE_NAMES } from '../../shared/roles'
import { usePolled } from '../../shared/usePolled'
import { Page } from '../Page'
import { S } from '../strings'

const NO_STAFF: PublicStaff[] = []
const DAYS: readonly [string, string][] = [['أحد', 'Sun'], ['اثنين', 'Mon'], ['ثلاثاء', 'Tue'], ['أربعاء', 'Wed'], ['خميس', 'Thu'], ['جمعة', 'Fri'], ['سبت', 'Sat']]

interface Draft { id?: string; name: string; role: Role; pin: string; days: number[]; start: string; end: string }

const blank = (): Draft => ({ name: '', role: 'cashier', pin: '', days: [], start: '', end: '' })

/**
 * The branch's team: who works here, in what role, with what PIN and shift. The PIN is only ever
 * written here and kept hashed by the Backend; a member keeps theirs unless a new one is typed.
 */
export function Team() {
  const t = useT(S)
  const { lang } = usePrefs()
  const i = lang === 'ar' ? 0 : 1
  const me = useManagerAuth()
  const { data, refresh } = usePolled<{ staff: PublicStaff[] }>('api/staff', 30_000)
  const staff = data?.staff ?? NO_STAFF
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState('')

  const edit = (s: PublicStaff) => setDraft({ id: s.id, name: s.name, role: s.role, pin: '', days: [...(s.shift?.days ?? [])], start: s.shift?.start ?? '', end: s.shift?.end ?? '' })

  const save = async () => {
    if (!draft) return
    const shift: Shift | undefined = draft.days.length && draft.start && draft.end ? { days: draft.days, start: draft.start, end: draft.end } : undefined
    const { status, body } = await callEvent<{ error?: string }>('staff.save', withManager({ member: { id: draft.id, name: draft.name, role: draft.role, pin: draft.pin || undefined, shift } }))
    if (status === 200) { setDraft(null); setError(''); await refresh() } else setError(body?.error ?? t('failed'))
  }

  const remove = async (id: string) => {
    const { status } = await callEvent('staff.remove', withManager({ id }))
    if (status === 200) await refresh()
    else setError(t('failed'))
  }

  return (
    <Page title={t('teamTitle')}>
      <p className="mg-note">{t('teamNote')}</p>
      {error && <p className="mg-err" role="alert">{error}</p>}
      <section className="mg-card">
        <ul className="inv">
          {staff.map(s => (
            <li key={s.id} className="ok">
              <div className="inv-main">
                <b>{s.name}</b>
                <small>{ROLE_NAMES[s.role][i]}{s.shift ? ` · ${s.shift.days.map(d => DAYS[d][i]).join(' ')} · ${s.shift.start}–${s.shift.end}` : ''}</small>
              </div>
              <span className="inv-act">
                <button type="button" className="btn sm" onClick={() => edit(s)}>{t('edit')}</button>
                {s.id !== me?.staffId && <button type="button" className="btn sm ghost" onClick={() => { void remove(s.id) }}>{t('remove')}</button>}
              </span>
            </li>
          ))}
        </ul>
        {!draft && <button type="button" className="btn go" onClick={() => setDraft(blank())}>{t('addMember')}</button>}
      </section>

      {draft && (
        <form className="mg-card mg-form" onSubmit={e => { e.preventDefault(); void save() }}>
          <h2>{draft.id ? t('editMember') : t('addMember')}</h2>
          <label>{t('name')}<input className="input" value={draft.name} maxLength={60} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
          <label>{t('role')}
            <select className="select" value={draft.role} onChange={e => setDraft({ ...draft, role: e.target.value as Role })}>
              {ROLES.map(r => <option key={r} value={r}>{ROLE_NAMES[r][i]}</option>)}
            </select>
          </label>
          <label>{draft.id ? t('newPin') : t('pin')}
            <input className="input num" inputMode="numeric" autoComplete="off" maxLength={6} value={draft.pin} onChange={e => setDraft({ ...draft, pin: e.target.value.replace(/\D/g, '') })} />
          </label>
          <fieldset className="days">
            <legend>{t('shiftDays')}</legend>
            {DAYS.map((d, n) => (
              <label key={n} className="mg-check">
                <input type="checkbox" checked={draft.days.includes(n)} onChange={e => setDraft({ ...draft, days: e.target.checked ? [...draft.days, n].sort() : draft.days.filter(x => x !== n) })} />{d[i]}
              </label>
            ))}
          </fieldset>
          <div className="row">
            <label>{t('shiftStart')}<input className="input" type="time" value={draft.start} onChange={e => setDraft({ ...draft, start: e.target.value })} /></label>
            <label>{t('shiftEnd')}<input className="input" type="time" value={draft.end} onChange={e => setDraft({ ...draft, end: e.target.value })} /></label>
          </div>
          <div className="row">
            <button type="submit" className="btn go" disabled={!draft.name.trim() || (!draft.id && draft.pin.length < 4)}>{t('save')}</button>
            <button type="button" className="btn ghost" onClick={() => setDraft(null)}>{t('cancel')}</button>
          </div>
        </form>
      )}
    </Page>
  )
}
