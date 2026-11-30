import { useCallback, useEffect, useState } from 'react'
import { DEMO } from '../../shared/demo'
import type { PublicStaff } from '@shared/staff/types.ts'
import { callEvent } from '../../shared/api'
import { PinPad } from '../../shared/PinPad'
import { PrefsButtons } from '../../shared/PrefsButtons'
import { usePrefs, useT } from '../../shared/prefs-context'
import { ROLE_NAMES } from '../../shared/roles'
import { useNow } from '../../shared/useNow'
import { usePolled } from '../../shared/usePolled'
import { hhmm, hoursMinutes } from '../format'
import { isLate, lateMinutes, openRecord, type AttendanceRecord } from '@shared/staff/attendance.ts'
import { S } from './strings'
import './checkin.css'

const NONE_STAFF: PublicStaff[] = []
const NONE_RECORDS: AttendanceRecord[] = []

type Notice = { kind: 'ok' | 'error'; text: string }

/** The kiosk by the staff door: tap your name, enter your PIN, and you are in or out. */
export function CheckIn() {
  const t = useT(S)
  const { lang } = usePrefs()
  const staff = usePolled<{ staff: PublicStaff[] }>('api/staff', 60_000).data?.staff ?? NONE_STAFF
  const { data: att, online, refresh } = usePolled<{ records: AttendanceRecord[] }>('api/attendance', 4000)
  const records = att?.records ?? NONE_RECORDS
  const now = useNow(1000)
  const [who, setWho] = useState<PublicStaff | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)

  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => setNotice(null), 6000)
    return () => clearTimeout(id)
  }, [notice])

  const doCheckIn = async (s: PublicStaff) => {
    // a real screen always asks for the person's own PIN; only a test build clocks in with the test PIN
    if (!DEMO) { setWho(s); return }
    const leaving = !!openRecord(records, s.id)
    const { status, body } = await callEvent<{ record: AttendanceRecord }>(leaving ? 'attendance.out' : 'attendance.in', { staffId: s.id, pin: '1234' })
    if (status === 200 && body) {
      const rec = body.record
      if (leaving) {
        const worked = ((rec.outTs ?? Date.now()) - rec.inTs) / 60000
        setNotice({ kind: 'ok', text: t('checkedOut', { name: s.name, time: hhmm(rec.outTs ?? Date.now()), hours: hoursMinutes(worked) }) })
      } else {
        const late = lateMinutes(s, rec.inTs)
        setNotice({ kind: 'ok', text: t('checkedIn', { name: s.name, time: hhmm(rec.inTs) }) + (isLate(late) ? ` · ${t('late', { m: late })}` : '') })
      }
      setWho(null)
      void refresh()
    }
  }

  const submit = useCallback(async (pin: string): Promise<string | null> => {
    if (!who) return null
    const leaving = !!openRecord(records, who.id)
    const { status, body } = await callEvent<{ record: AttendanceRecord }>(leaving ? 'attendance.out' : 'attendance.in', { staffId: who.id, pin })
    if (status === 200 && body) {
      const rec = body.record
      if (leaving) {
        const worked = ((rec.outTs ?? Date.now()) - rec.inTs) / 60000
        setNotice({ kind: 'ok', text: t('checkedOut', { name: who.name, time: hhmm(rec.outTs ?? Date.now()), hours: hoursMinutes(worked) }) })
      } else {
        const late = lateMinutes(who, rec.inTs)
        setNotice({ kind: 'ok', text: t('checkedIn', { name: who.name, time: hhmm(rec.inTs) }) + (isLate(late) ? ` · ${t('late', { m: late })}` : '') })
      }
      setWho(null)
      void refresh()
      return null
    }
    if (status === 403) return t('wrongPin')
    if (status === 429) return t('locked')
    if (status === 409) { void refresh(); return t('conflict') }
    return t('failed')
  }, [who, records, t, refresh])

  return (
    <div className="ci">
      <header className="top">
        <a className="back" href="#/">{t('home')}</a>
        <h1 className="top-title">{t('title')}</h1>
        <time className="ci-clock">{hhmm(now)}</time>
        <div className="top-a">
          <span className={`pill${online ? ' on' : ''}`}><i />{online ? t('online') : t('offline')}</span>
          <PrefsButtons />
        </div>
      </header>

      <main className="ci-body">
        <h2>{t('pick')}</h2>
        {staff.length === 0 && <p className="ci-empty">{t('empty')}</p>}
        <div className="people">
          {staff.map(s => {
            const open = openRecord(records, s.id)
            return (
              <button key={s.id} type="button" className={`person${open ? ' in' : ''}`} onClick={() => void doCheckIn(s)}>
                <span className="avatar" aria-hidden="true">{s.name.slice(0, 1)}</span>
                <span className="person-n">{s.name}</span>
                <span className="person-r">{ROLE_NAMES[s.role][lang === 'ar' ? 0 : 1]}</span>
                <span className="person-s">{open ? t('onShift', { time: hhmm(open.inTs) }) : t('offShift')}</span>
              </button>
            )
          })}
        </div>
      </main>

      {who && (
        <PinPad
          title={t(openRecord(records, who.id) ? 'padOut' : 'padIn', { name: who.name })}
          subtitle={t('padSub')}
          onSubmit={submit}
          onCancel={() => setWho(null)}
        />
      )}

      <div className="strips">
        {notice && <p className={`strip ${notice.kind === 'ok' ? 'ok' : 'danger'}`} role="status">{notice.text}</p>}
      </div>
    </div>
  )
}
