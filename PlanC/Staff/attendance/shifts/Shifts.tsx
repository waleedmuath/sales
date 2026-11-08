import type { PublicStaff } from '@shared/staff/types.ts'
import { usePrefs, useT } from '../../shared/prefs-context'
import { ROLE_NAMES } from '../../shared/roles'
import { hhmm } from '../format'
import { todayState, type AttendanceRecord } from '@shared/staff/attendance.ts'
import { S } from '../strings'

interface Props { staff: readonly PublicStaff[]; records: readonly AttendanceRecord[]; now: number }

/** A Sunday, to read weekday names from the browser's own calendar instead of typing them. */
const SUNDAY = new Date(2024, 0, 7)

const TONE = { present: 'ok', late: 'warn', done: 'mute', upcoming: 'info', absent: 'danger', off: 'mute' } as const

/** Who works today and where they stand, then the week's schedule. */
export function Shifts({ staff, records, now }: Props) {
  const t = useT(S)
  const { lang } = usePrefs()
  const dayNames = Array.from({ length: 7 }, (_, i) => new Date(SUNDAY.getTime() + i * 86_400_000).toLocaleDateString(lang === 'ar' ? 'ar' : 'en', { weekday: 'short' }))
  const today = new Date(now).getDay()

  // everyone scheduled today, plus anyone who came in on a day off
  const rows = staff.map(s => ({ s, st: todayState(s, records, now) })).filter(r => r.st.state !== 'off')

  return (
    <div className="att-shifts">
      <section className="att-card">
        <h2>{t('today')}</h2>
        {rows.length === 0 ? <p className="att-empty">{t('noShiftToday')}</p> : (
          <ul className="today">
            {rows.map(({ s, st }) => (
              <li key={s.id}>
                <span className="who"><b>{s.name}</b><small>{ROLE_NAMES[s.role][lang === 'ar' ? 0 : 1]}</small></span>
                <span className="when">{s.shift ? `${s.shift.start}–${s.shift.end}` : '—'}</span>
                <span className={`chip tone ${TONE[st.state]}`}>
                  {st.state === 'present' || st.state === 'late'
                    ? t(`st_${st.state}`, { time: hhmm(st.inTs ?? now), m: st.late })
                    : t(`st_${st.state}`, { time: '', m: 0 })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="att-card">
        <h2>{t('week')}</h2>
        <div className="grid-wrap">
          <table className="grid">
            <thead>
              <tr><th>{t('person')}</th>{dayNames.map((d, i) => <th key={i} className={i === today ? 'today-col' : ''}>{d}</th>)}</tr>
            </thead>
            <tbody>
              {staff.map(s => (
                <tr key={s.id}>
                  <th scope="row"><b>{s.name}</b><small>{ROLE_NAMES[s.role][lang === 'ar' ? 0 : 1]}</small></th>
                  {dayNames.map((_, i) => (
                    <td key={i} className={i === today ? 'today-col' : ''}>
                      {s.shift?.days.includes(i) ? <span className="cell-shift">{s.shift.start}<br />{s.shift.end}</span> : <span className="cell-off">—</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
