import { useEffect, useState } from 'react'
import { SCREENS } from '../../app/screens'
import { callEvent } from '../../shared/api'
import { TABLES } from '../../shared/branch'
import { withManager } from '../../shared/manager'
import { usePrefs, useT } from '../../shared/prefs-context'
import { useNow } from '../../shared/useNow'
import { usePolled } from '../../shared/usePolled'
import { S } from '../strings'
import { deviceScreenName, isOnline, type DeviceInfo } from './online'

const NO_DEVICES: DeviceInfo[] = []
const NO_PRESSES: Record<string, number> = {}

/** Which screens are up, pairing a new device, the tables' call buttons, and the links to every screen. */
export function Devices() {
  const t = useT(S)
  const { lang } = usePrefs()
  const i = lang === 'ar' ? 0 : 1
  const { data } = usePolled<{ now: number; devices: DeviceInfo[]; presses: Record<string, number> }>('api/devices', 4000)
  const now = useNow(1000)
  const [copied, setCopied] = useState<string | null>(null)
  const [code, setCode] = useState<{ code: string; expires: number; purpose: string } | null>(null)
  const [callUrl, setCallUrl] = useState<string | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    if (!copied) return
    const id = setTimeout(() => setCopied(null), 2000)
    return () => clearTimeout(id)
  }, [copied])

  // the server's clock decides who is online, whatever this device's clock says
  const skew = data ? data.now - Date.now() : 0
  const list = [...(data?.devices ?? NO_DEVICES)].sort((a, b) => b.lastSeen - a.lastSeen)
  const base = `${window.location.origin}${window.location.pathname}`
  const presses = data?.presses ?? NO_PRESSES

  const copy = (id: string, url: string) => {
    void navigator.clipboard?.writeText(url).then(() => setCopied(id), () => {})
  }

  const ago = (ms: number) => {
    const s = Math.max(0, Math.round(ms / 1000))
    return s < 60 ? `${s}s` : `${Math.round(s / 60)}m`
  }

  const newCode = async (purpose: 'screen' | 'camera') => {
    const { status, body } = await callEvent<{ code: string; expires: number }>('pair.code', withManager({ purpose }))
    setError(status !== 200)
    if (status === 200 && body) setCode({ ...body, purpose })
  }

  const showCallKey = async () => {
    const { status, body } = await callEvent<{ url: string }>('callkey.show', withManager({}))
    setError(status !== 200)
    if (status === 200 && body) setCallUrl(body.url)
  }

  return (
    <div className="devices">
      <section className="tile-card wide">
        <h2>{t('pairTitle')}</h2>
        <p className="mute">{t('pairNote')}</p>
        <div className="row">
          <button type="button" className="btn" onClick={() => { void newCode('screen') }}>{t('pairScreen')}</button>
          <button type="button" className="btn ghost" onClick={() => { void newCode('camera') }}>{t('pairCamera')}</button>
        </div>
        {code && code.expires > Date.now() && (
          <p className="pair-code">
            <b dir="ltr">{code.code}</b>
            <span>{t(code.purpose === 'camera' ? 'pairCodeCamera' : 'pairCodeScreen', { min: Math.max(1, Math.round((code.expires - now) / 60000)) })}</span>
          </p>
        )}
        {error && <p className="callout">{t('failedAction')}</p>}
      </section>

      <section className="tile-card wide">
        <h2>{t('devicesTitle')}</h2>
        {list.length === 0 ? <p className="mute">{t('noDevices')}</p> : (
          <ul className="dev-list">
            {list.map(d => {
              const up = data ? isOnline(d, data.now) : false
              return (
                <li key={d.id}>
                  <i className={`dev-dot${up ? ' on' : ''}`} aria-hidden="true" />
                  <b>{deviceScreenName(d.screen, i)}</b>
                  <code>{d.id}</code>
                  <span className="dev-s">{up ? t('deviceOnline') : t('deviceGone')} · {t('seen', { s: ago(now + skew - d.lastSeen) })}</span>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="tile-card wide">
        <h2>{t('buttonsTitle')}</h2>
        <p className="mute">{t('buttonsNote')}</p>
        {callUrl
          ? <div className="row"><code dir="ltr">{`${callUrl}05`}</code><button type="button" className="btn sm ghost" onClick={() => copy('call', callUrl)}>{copied === 'call' ? t('copied') : t('copy')}</button></div>
          : <button type="button" className="btn sm" onClick={() => { void showCallKey() }}>{t('showCallKey')}</button>}
        <p className="mute">{t('buttonsKey')}</p>
        <ul className="presses">
          {TABLES.map(n => (
            <li key={n} className={presses[n] ? 'on' : ''}>
              <b>{n}</b>
              <span>{presses[n] ? t('seen', { s: ago(now + skew - presses[n]) }) : t('neverPressed')}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="tile-card wide">
        <h2>{t('openOn')}</h2>
        <p className="mute">{t('openOnNote')}</p>
        <ul className="links">
          {SCREENS.filter(s => s.ready).map(s => {
            const url = `${base}#/${s.id}`
            return (
              <li key={s.id}>
                <a href={`#/${s.id}`}><b>{s.name[i]}</b></a>
                <code>{url}</code>
                <button type="button" className="btn sm ghost" onClick={() => copy(s.id, url)}>{copied === s.id ? t('copied') : t('copy')}</button>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
