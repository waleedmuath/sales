import { useCallback, useEffect, useState } from 'react'
import { DEMO } from '../../shared/demo'
import { hhmm } from '../../attendance/format'
import type { PublicStaff } from '@shared/staff/types.ts'
import { callEvent } from '../../shared/api'
import { PinPad } from '../../shared/PinPad'
import { usePrefs, useT } from '../../shared/prefs-context'
import { useOps } from '../../shared/useOps'
import { usePolled } from '../../shared/usePolled'
import { S } from '../strings'
import { MODE_IDS, MODE_NAMES, MODES, type Column, type Mode } from '@shared/staff/modes.ts'

const NO_STAFF: PublicStaff[] = []
const COLUMNS: { id: Column; label: 'st_received' | 'st_preparing' | 'st_ready' }[] = [
  { id: 'received', label: 'st_received' },
  { id: 'preparing', label: 'st_preparing' },
  { id: 'ready', label: 'st_ready' }
]

/** Sets the café mode, which every screen follows. Changing it takes a manager's PIN. */
export function ModeControl() {
  const t = useT(S)
  const { lang } = usePrefs()
  const i = lang === 'ar' ? 0 : 1
  const { ops, mode, refresh } = useOps()
  const staff = usePolled<{ staff: PublicStaff[] }>('api/staff', 60_000).data?.staff ?? NO_STAFF
  const managers = staff.filter(s => s.role === 'manager')
  const [target, setTarget] = useState<Mode | null>(null)
  const [manager, setManager] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  // with one manager there is nothing to choose
  const managerId = manager ?? (managers.length === 1 ? managers[0].id : null)

  useEffect(() => {
    if (!done) return
    const id = setTimeout(() => setDone(null), 5000)
    return () => clearTimeout(id)
  }, [done])

  const close = () => { setTarget(null); setManager(null) }

  const submit = useCallback(async (pin: string): Promise<string | null> => {
    if (!target || !managerId) return null
    const { status } = await callEvent('mode.changed', { mode: target, staffId: managerId, pin })
    if (status === 200) {
      setDone(t('applied', { mode: MODE_NAMES[target][i] }))
      setTarget(null)
      setManager(null)
      void refresh()
      return null
    }
    if (status === 403) return t('wrongPin')
    if (status === 429) return t('locked')
    return t('failed')
  }, [target, managerId, t, i, refresh])

  const pickMode = async (m: Mode) => {
    if (m === mode) return
    // a real screen asks for the manager's PIN; only a test build tries the test PIN first
    if (!DEMO) { setTarget(m); return }
    const id = managerId || 'st-test-manager'
    const { status } = await callEvent('mode.changed', { mode: m, staffId: id, pin: '1234' })
    if (status === 200) {
      setDone(t('applied', { mode: MODE_NAMES[m][i] }))
      void refresh()
    } else {
      setTarget(m)
    }
  }

  const by = ops?.mode.by ? staff.find(s => s.id === ops.mode.by)?.name : undefined

  return (
    <div className="modes">
      <section className="tile-card wide">
        <h2>{t('modePick')}</h2>
        <div className="mode-cards">
          {MODE_IDS.map(m => (
            <button key={m} type="button" className={`mode-card ${m}${m === mode ? ' on' : ''}`} aria-pressed={m === mode} onClick={() => void pickMode(m)}>
              <b>{MODE_NAMES[m][i]}</b>
              <span>{t(`md_${m}`)}</span>
              {m === mode && <em>{t('current')}{ops ? ` · ${t('since', { time: hhmm(ops.mode.ts) })}${by ? ` · ${t('by', { name: by })}` : ''}` : ''}</em>}
            </button>
          ))}
        </div>
      </section>

      <section className="tile-card wide">
        <h2>{t('limitsTitle')}</h2>
        <div className="grid-wrap">
          <table className="grid">
            <thead>
              <tr><th>{t('column')}</th>{MODE_IDS.map(m => <th key={m} className={m === mode ? 'today-col' : ''}>{MODE_NAMES[m][i]}</th>)}</tr>
            </thead>
            <tbody>
              {COLUMNS.map(c => (
                <tr key={c.id}>
                  <th scope="row">{t(c.label)}</th>
                  {MODE_IDS.map(m => (
                    <td key={m} className={m === mode ? 'today-col' : ''}>{MODES[m].late[c.id].warn} / {MODES[m].late[c.id].danger}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mute">{t('limitsNote')}</p>
      </section>

      {target && managers.length === 0 && (
        <div className="scrim" role="presentation" onClick={close}>
          <div className="modal" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
            <p className="pad-sub">{t('noManager')}</p>
          </div>
        </div>
      )}

      {target && managers.length > 1 && !managerId && (
        <div className="scrim" role="presentation" onClick={close}>
          <div className="modal who-pick" role="dialog" aria-modal="true" aria-label={t('chooseManager')} onClick={e => e.stopPropagation()}>
            <h2>{t('chooseManager')}</h2>
            {managers.map(m => <button key={m.id} type="button" className="btn" onClick={() => setManager(m.id)}>{m.name}</button>)}
          </div>
        </div>
      )}

      {target && managerId && (
        <PinPad title={t('pinTitle', { mode: MODE_NAMES[target][i] })} subtitle={t('pinSub')} onSubmit={submit} onCancel={close} />
      )}

      <div className="strips">{done && <p className="strip ok" role="status">{done}</p>}</div>
    </div>
  )
}
