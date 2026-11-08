import { useState } from 'react'
import type { PublicStaff } from '@shared/staff/types.ts'
import { PrefsButtons } from '../shared/PrefsButtons'
import { useT } from '../shared/prefs-context'
import { useNow } from '../shared/useNow'
import { usePolled } from '../shared/usePolled'
import type { AttendanceRecord } from '@shared/staff/attendance.ts'
import { Reports } from './reports/Reports'
import { Shifts } from './shifts/Shifts'
import { S } from './strings'
import './attendance.css'

const NONE_STAFF: PublicStaff[] = []
const NONE_RECORDS: AttendanceRecord[] = []

/** For the manager: who is on shift against the schedule, and hours worked over time. */
export function Attendance() {
  const t = useT(S)
  const staff = usePolled<{ staff: PublicStaff[] }>('api/staff', 60_000).data?.staff ?? NONE_STAFF
  const { data, online } = usePolled<{ records: AttendanceRecord[] }>('api/attendance', 5000)
  const records = data?.records ?? NONE_RECORDS
  const now = useNow(30_000)
  const [tab, setTab] = useState<'shifts' | 'reports'>('shifts')

  return (
    <div className="att">
      <header className="top">
        <a className="back" href="#/">{t('home')}</a>
        <h1 className="top-title">{t('title')}</h1>
        <div className="top-a">
          <span className={`pill${online ? ' on' : ''}`}><i />{online ? t('online') : t('offline')}</span>
          <PrefsButtons />
        </div>
      </header>

      <main className="att-body">
        <div className="seg tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'shifts'} className={tab === 'shifts' ? 'on' : ''} onClick={() => setTab('shifts')}>{t('tabShifts')}</button>
          <button type="button" role="tab" aria-selected={tab === 'reports'} className={tab === 'reports' ? 'on' : ''} onClick={() => setTab('reports')}>{t('tabReports')}</button>
        </div>
        {tab === 'shifts' ? <Shifts staff={staff} records={records} now={now} /> : <Reports staff={staff} records={records} now={now} />}
      </main>
    </div>
  )
}
