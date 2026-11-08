import { useCallback, useState, type ReactNode } from 'react'
import type { PublicStaff } from '@shared/staff/types.ts'
import { callEvent } from './api'
import { setManagerAuth, useManagerAuth } from './manager'
import { PinPad } from './PinPad'
import { PrefsButtons } from './PrefsButtons'
import { useT } from './prefs-context'
import { usePolled } from './usePolled'

const S = {
  title: ['الإدارة', 'Management'],
  home: ['الرئيسية', 'Home'],
  closed: ['هذه الصفحة للمسؤول. أدخل رمز المسؤول لفتحها.', 'This page is for the manager. Enter the manager PIN to open it.'],
  open: ['أدخل الرمز', 'Enter PIN'],
  pinTitle: ['رمز المسؤول', 'Manager PIN'],
  who: ['من المسؤول؟', 'Which manager?'],
  noManager: ['لا يوجد مسؤول في قائمة الفريق', 'There is no manager on the team list'],
  wrong: ['الرمز غير صحيح', 'Wrong PIN'],
  locked: ['محاولات كثيرة، انتظر دقيقة', 'Too many tries, wait a minute'],
  failed: ['تعذّر الاتصال بالخادم', 'Could not reach the server']
} as const

const NONE: PublicStaff[] = []

/** Shows its page only to someone who has given a manager's PIN in this tab. The Backend still checks the PIN itself. */
export function ManagerGate({ children }: { children: ReactNode }) {
  const t = useT(S)
  const auth = useManagerAuth()
  const managers = (usePolled<{ staff: PublicStaff[] }>('api/staff', 60_000).data?.staff ?? NONE).filter(s => s.role === 'manager')
  const [asking, setAsking] = useState(false)
  const [manager, setManager] = useState<string | null>(null)
  const managerId = manager ?? (managers.length === 1 ? managers[0].id : null)

  const submit = useCallback(async (pin: string): Promise<string | null> => {
    if (!managerId) return null
    const { status } = await callEvent('auth.check', { staffId: managerId, pin })
    if (status === 200) { setManagerAuth({ staffId: managerId, pin }); return null }
    return t(status === 403 ? 'wrong' : status === 429 ? 'locked' : 'failed')
  }, [managerId, t])

  if (auth) return <>{children}</>

  return (
    <div className="gate">
      <header className="top">
        <a className="back" href="#/">{t('home')}</a>
        <h1 className="top-title">{t('title')}</h1>
        <div className="top-a"><PrefsButtons /></div>
      </header>
      <main className="gate-body">
        <p>{t('closed')}</p>
        {managers.length === 0 && <p className="mute">{t('noManager')}</p>}
        {managers.length > 1 && (
          <div className="gate-who" role="group" aria-label={t('who')}>
            {managers.map(m => <button key={m.id} type="button" className={`btn${managerId === m.id ? ' go' : ''}`} onClick={() => setManager(m.id)}>{m.name}</button>)}
          </div>
        )}
        <button type="button" className="btn go" disabled={!managerId} onClick={() => setAsking(true)}>{t('open')}</button>
      </main>
      {asking && managerId && <PinPad title={t('pinTitle')} onSubmit={submit} onCancel={() => setAsking(false)} />}
    </div>
  )
}
