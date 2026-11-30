import { useEffect, useMemo, useRef, useState } from 'react'
import { isOpen, type SystemOrder } from '@shared/orders/types.ts'
import { linesFor } from '@shared/orders/lifecycle.ts'
import { useOrders } from '../../data/orders/useOrders'
import { itemName, recipeOf, STATIONS, stationName } from '../../data/menu/menu'
import { useAudioArmed } from '../../notifications/useAudioArmed'
import { useKitchenAlerts } from '../../notifications/useKitchenAlerts'
import { playTone } from '../../notifications/sound'
import { ModeBadge } from '../../shared/ModeBadge'
import { PrefsButtons } from '../../shared/PrefsButtons'
import { usePrefs, useT } from '../../shared/prefs-context'
import { useNow } from '../../shared/useNow'
import { useOps } from '../../shared/useOps'
import { urgency } from '../../dashboard/modes/urgency'
import { S } from './strings'
import { Ticket, type Column } from './Ticket'
import './kitchen.css'
import { printOrder } from '../../shared/print'

const COLS = [
  { status: 'received', title: 'colReceived' },
  { status: 'preparing', title: 'colPreparing' },
  { status: 'ready', title: 'colReady' }
] as const

const MUTE_KEY = 'marouf.system.kitchen.muted'
const PRINT_KEY = 'salas.kitchen.autoprint'
const STATION_KEY = 'planb.staff.kitchen.station'
const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* storage blocked */ } }

/** Where an order stands for a station: that station's own status, or the whole order's on the all-stations board. */
const statusFor = (o: SystemOrder, station: string) => (station ? o.stations[station] : o.status)

/**
 * The kitchen board. Each device shows one station (the bar, the kitchen…) or all of them; a ticket
 * shows only its station's lines, and the order is ready when every station has marked its part.
 * Tickets that wait past the mode's limit are late: they turn red, sound once, and are listed at the
 * top with what they are made of, so whoever is free can help.
 */
export function Kitchen() {
  const t = useT(S)
  const { lang } = usePrefs()
  const { orders, online, loaded, skew, setStatus } = useOrders()
  const { mode } = useOps()
  const now = useNow(1000) + skew
  const armed = useAudioArmed()
  const [muted, setMuted] = useState(() => read(MUTE_KEY) === '1')
  const [station, setStation] = useState(() => { const s = read(STATION_KEY) ?? ''; return STATIONS.some(x => x.id === s) ? s : '' })
  const notice = useKitchenAlerts(orders, loaded, muted)

  // a kitchen with a ticket printer: every order that reaches this screen prints once, on this device only
  const [autoPrint, setAutoPrint] = useState(() => read(PRINT_KEY) === '1')
  const printed = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!loaded) return
    const shown = orders.filter(o => isOpen(o) && !o.held && !o.cancelled)
    if (!printed.current) { printed.current = new Set(shown.map(o => o.id)); return } // what was already there when the screen opened stays quiet
    for (const o of shown) {
      if (printed.current.has(o.id)) continue
      printed.current.add(o.id)
      if (autoPrint) printOrder(o, 'kitchen', lang)
    }
  }, [orders, loaded, autoPrint, lang])
  const toggleAutoPrint = () => { const next = !autoPrint; setAutoPrint(next); write(PRINT_KEY, next ? '1' : '0') }

  const open = useMemo(() => orders.filter(o => isOpen(o) && !o.held && (!station || (station in o.stations && linesFor(o, station).length > 0))), [orders, station])
  const late = useMemo(() => open.filter(o => {
    const s = statusFor(o, station)
    return s !== 'done' && s !== 'ready' && urgency({ ...o, status: s }, now, mode) === 'danger'
  }), [open, station, now, mode])

  // a ticket that turns late sounds once
  const warned = useRef(new Set<string>())
  useEffect(() => {
    const fresh = late.filter(o => !warned.current.has(o.id))
    for (const o of late) warned.current.add(o.id)
    if (fresh.length && !muted) playTone('late')
  }, [late, muted])

  const toggleMute = () => {
    const next = !muted
    setMuted(next)
    write(MUTE_KEY, next ? '1' : '0')
  }
  const pick = (s: string) => { setStation(s); write(STATION_KEY, s) }
  const sep = lang === 'ar' ? '، ' : ', '

  return (
    <div className="kds">
      <header className="top">
        <a className="back" href="#/">{t('home')}</a>
        <h1 className="top-title">{station ? stationName(station, lang) : t('title')}</h1>
        <span className="count">{t('open', { n: open.length })}</span>
        <ModeBadge mode={mode} />
        <div className="top-a">
          {STATIONS.length > 1 && (
            <div className="seg stations" role="group" aria-label={t('station')}>
              <button type="button" className={!station ? 'on' : ''} aria-pressed={!station} onClick={() => pick('')}>{t('allStations')}</button>
              {STATIONS.map(s => <button key={s.id} type="button" className={station === s.id ? 'on' : ''} aria-pressed={station === s.id} onClick={() => pick(s.id)}>{stationName(s.id, lang)}</button>)}
            </div>
          )}
          {loaded && <span className={`pill${online ? ' on' : ''}`}><i />{online ? t('online') : t('offline')}</span>}
          <button type="button" className={`btn sm${autoPrint ? ' go' : ' ghost'}`} aria-pressed={autoPrint} title={t('autoPrintOn')} onClick={toggleAutoPrint}>🖨 {t('autoPrint')}</button>
          <button className={`icon-btn${muted ? ' off' : ''}`} type="button" onClick={toggleMute} aria-pressed={muted} aria-label={muted ? t('unmute') : t('mute')} title={muted ? t('unmute') : t('mute')}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M11 5 6 9H3v6h3l5 4z" />
              {muted ? <path d="m16 9 5 6M21 9l-5 6" /> : <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />}
            </svg>
          </button>
          <PrefsButtons />
        </div>
      </header>

      <div className="strips">
        {!armed && !muted && <p className="strip info" role="status">{t('enableSound')}</p>}
        {loaded && !online && <p className="strip warn" role="status">{t('offlineNote')}</p>}
        {notice && <p className="strip danger" role="alert">{t('cancelled', { no: notice.no })}</p>}
        {late.length > 0 && (
          <div className="strip danger late" role="alert">
            <b>{t('lateTitle', { n: late.length })}</b>
            <ul>
              {late.map(o => (
                <li key={o.id}>
                  <b>#{o.no}</b> {linesFor(o, station || undefined).map(l => {
                    const parts = recipeOf(l.id, lang)
                    return `${l.qty}× ${itemName(l.id, lang)}${parts.length ? ` (${parts.join(sep)})` : ''}`
                  }).join(' · ')}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <main className="board">
        {COLS.map(col => {
          const list = open.filter(o => statusFor(o, station) === col.status).sort((a, b) => a.ts - b.ts)
          return (
            <section key={col.status} className={`col ${col.status}`} aria-label={t(col.title)}>
              <h2>{t(col.title)}<span>{list.length}</span></h2>
              <div className="col-body">
                {list.length
                  ? list.map(o => <Ticket key={o.id} order={o} station={station} status={col.status as Column} now={now} mode={mode} onMove={(id, s) => { void setStatus(id, s, station || undefined) }} />)
                  : <p className="col-empty">{t('empty')}</p>}
              </div>
            </section>
          )
        })}
      </main>
    </div>
  )
}
