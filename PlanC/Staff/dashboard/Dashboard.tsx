import { useState } from 'react'
import { ModeBadge } from '../shared/ModeBadge'
import { PrefsButtons } from '../shared/PrefsButtons'
import { useT } from '../shared/prefs-context'
import { useOps } from '../shared/useOps'
import { Devices } from './devices/Devices'
import { Live } from './live/Live'
import { ModeControl } from './modes/ModeControl'
import { S } from './strings'
import './dashboard.css'

const TABS = [
  { id: 'live', label: 'tabLive' },
  { id: 'mode', label: 'tabMode' },
  { id: 'devices', label: 'tabDevices' }
] as const

/** The shift supervisor's board: the floor now, the café mode, and the screens that are up. */
export function Dashboard() {
  const t = useT(S)
  const { mode, online } = useOps()
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('live')

  return (
    <div className="dash">
      <header className="top">
        <a className="back" href="#/">{t('home')}</a>
        <h1 className="top-title">{t('title')}</h1>
        <ModeBadge mode={mode} />
        <div className="top-a">
          <span className={`pill${online ? ' on' : ''}`}><i />{online ? t('online') : t('offline')}</span>
          <PrefsButtons />
        </div>
      </header>

      <main className="dash-body">
        <div className="dash-nav">
          <div className="seg tabs" role="tablist">
            {TABS.map(x => (
              <button key={x.id} type="button" role="tab" aria-selected={tab === x.id} className={tab === x.id ? 'on' : ''} onClick={() => setTab(x.id)}>{t(x.label)}</button>
            ))}
          </div>
          <a className="btn sm ghost" href="#/signage">{t('signageLink')}</a>
        </div>
        {tab === 'live' && <Live />}
        {tab === 'mode' && <ModeControl />}
        {tab === 'devices' && <Devices />}
      </main>
    </div>
  )
}
