import { useMemo, useState } from 'react'
import type { PublicStaff } from '@shared/staff/types.ts'
import { usePrefs, useT } from '../../shared/prefs-context'
import { ROLE_NAMES } from '../../shared/roles'
import { hoursMinutes } from '../format'
import { GRACE_MIN, rangeFor, summarize, type AttendanceRecord, type Period } from '@shared/staff/attendance.ts'
import { S } from '../strings'

interface Props { staff: readonly PublicStaff[]; records: readonly AttendanceRecord[]; now: number }

const PERIODS: { id: Period; label: 'pToday' | 'pWeek' | 'pMonth' }[] = [
  { id: 'today', label: 'pToday' },
  { id: 'week', label: 'pWeek' },
  { id: 'month', label: 'pMonth' }
]

/** Hours, lateness and overtime per person for the day, week or month. */
export function Reports({ staff, records, now }: Props) {
  const t = useT(S)
  const { lang } = usePrefs()
  const [period, setPeriod] = useState<Period>('week')

  const rows = useMemo(() => summarize(records, staff, rangeFor(period, now), now), [records, staff, period, now])
  const worked = rows.filter(r => r.days > 0)
  const sum = (pick: (r: (typeof rows)[number]) => number) => rows.reduce((s, r) => s + pick(r), 0)

  return (
    <section className="att-card">
      <div className="seg" role="tablist">
        {PERIODS.map(p => (
          <button key={p.id} type="button" role="tab" aria-selected={period === p.id} className={period === p.id ? 'on' : ''} onClick={() => setPeriod(p.id)}>{t(p.label)}</button>
        ))}
      </div>

      {worked.length === 0 ? <p className="att-empty">{t('emptyReport')}</p> : (
        <div className="grid-wrap">
          <table className="grid report">
            <thead>
              <tr><th>{t('person')}</th><th>{t('days')}</th><th>{t('hours')}</th><th>{t('lateDays')}</th><th>{t('overtime')}</th></tr>
            </thead>
            <tbody>
              {worked.map(r => (
                <tr key={r.staff.id}>
                  <th scope="row"><b>{r.staff.name}</b><small>{ROLE_NAMES[r.staff.role][lang === 'ar' ? 0 : 1]}</small></th>
                  <td>{r.days}</td>
                  <td>{hoursMinutes(r.minutes)}</td>
                  <td className={r.lateDays ? 'bad' : ''}>{r.lateDays ? `${r.lateDays} · ${r.lateMinutes} د/m` : '0'}</td>
                  <td>{r.overtimeMinutes ? hoursMinutes(r.overtimeMinutes) : '—'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr><th>{t('total')}</th><td>{sum(r => r.days)}</td><td>{hoursMinutes(sum(r => r.minutes))}</td><td>{sum(r => r.lateDays)}</td><td>{sum(r => r.overtimeMinutes) ? hoursMinutes(sum(r => r.overtimeMinutes)) : '—'}</td></tr>
            </tfoot>
          </table>
        </div>
      )}
      <p className="att-note">{t('reportNote', { m: GRACE_MIN })}</p>
    </section>
  )
}
