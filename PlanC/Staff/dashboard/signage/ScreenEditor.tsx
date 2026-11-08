import { useEffect, useState } from 'react'
import { entrySeconds, nowPlaying, slotsAt } from '@shared/signage/timeline.ts'
import type { Entry, Screen, SignageConfig } from '@shared/signage/types.ts'
import { MAX_ENTRIES } from '@shared/signage/types.ts'
import { useT } from '../../shared/prefs-context'
import { KindIcon } from '../../shared/signage/KindIcon'
import { S } from './strings'

interface Props {
  screen: Screen | null
  cfg: SignageConfig
  now: number
  canEdit: boolean
  onChange: (update: (s: Screen) => Screen) => void
  onDelete: () => void
  onCopyAll: () => void
}

const uid = () => `e-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
const HOURS = Array.from({ length: 24 }, (_, h) => h)

const clock = (seconds: number) => {
  const s = Math.round(seconds)
  return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`
}

/** One screen's settings and its playlist: what plays, how many times in a row, for how long, and at which hours. */
export function ScreenEditor({ screen, cfg, now, canEdit, onChange, onDelete, onCopyAll }: Props) {
  const t = useT(S)
  const [pick, setPick] = useState('')
  const [confirmDel, setConfirmDel] = useState(false)

  useEffect(() => { setConfirmDel(false) }, [screen?.id])
  useEffect(() => {
    if (!confirmDel) return
    const id = setTimeout(() => setConfirmDel(false), 4000)
    return () => clearTimeout(id)
  }, [confirmDel])

  if (!screen) return <section className="ed"><p className="ed-empty">{t('pickScreen')}</p></section>

  const byId = new Map(cfg.contents.map(c => [c.id, c]))
  const playing = screen.enabled ? nowPlaying(screen, cfg.contents, now) : null
  const cycle = slotsAt(screen, cfg.contents, new Date(now).getHours()).reduce((s, x) => s + x.seconds, 0)

  const setEntry = (id: string, patch: Partial<Entry>) =>
    onChange(s => ({ ...s, entries: s.entries.map(e => (e.id === id ? { ...e, ...patch } : e)) }))
  const move = (index: number, by: -1 | 1) =>
    onChange(s => {
      const entries = s.entries.slice()
      const to = index + by
      if (to < 0 || to >= entries.length) return s
      ;[entries[index], entries[to]] = [entries[to], entries[index]]
      return { ...s, entries }
    })
  const setWindow = (e: Entry, from: string, to: string) => {
    if (from === '' || to === '') { setEntry(e.id, { from: undefined, to: undefined }); return }
    setEntry(e.id, { from: Number(from), to: Number(to) % 24 })
  }
  const addLine = () => {
    if (!pick || screen.entries.length >= MAX_ENTRIES) return
    onChange(s => ({ ...s, entries: [...s.entries, { id: uid(), contentId: pick, repeat: 1 }] }))
    setPick('')
  }

  return (
    <section className="ed">
      <div className="ed-h">
        <span className="ed-no">{screen.id}</span>
        <h2>{t('editor', { n: screen.id })}</h2>
      </div>

      <div className="ed-fields">
        <label>{t('name')}<input className="input" value={screen.name} disabled={!canEdit} maxLength={40} onChange={e => onChange(s => ({ ...s, name: e.target.value }))} /></label>
        <label>{t('width')}<input type="range" min={8} max={40} value={screen.w} disabled={!canEdit} onChange={e => onChange(s => ({ ...s, w: Number(e.target.value) }))} /></label>
      </div>

      <h3>{t('playlist')}</h3>
      {screen.entries.length === 0 ? <p className="ed-empty">{t('emptyPlaylist')}</p> : (
        <ul className="lines">
          {screen.entries.map((e, i) => {
            const c = byId.get(e.contentId)
            const live = playing?.slot.entry.id === e.id
            return (
              <li key={e.id} className={`line${live ? ' live' : ''}`}>
                <div className="line-c">
                  <span className="line-i"><KindIcon kind={c?.kind ?? 'text'} size={18} /></span>
                  <select className="select" value={e.contentId} disabled={!canEdit} aria-label={t('colContent')} onChange={ev => setEntry(e.id, { contentId: ev.target.value })}>
                    {cfg.contents.map(x => <option key={x.id} value={x.id}>{x.title}</option>)}
                  </select>
                  {live && <span className="chip live-chip">{t('nowPlaying')}</span>}
                </div>
                <div className="line-f">
                  <label className="mini">{t('colRepeat')}
                    <span className="stepper">
                      <button type="button" disabled={!canEdit || e.repeat <= 1} onClick={() => setEntry(e.id, { repeat: e.repeat - 1 })} aria-label="−">−</button>
                      <b>{e.repeat}×</b>
                      <button type="button" disabled={!canEdit || e.repeat >= 20} onClick={() => setEntry(e.id, { repeat: e.repeat + 1 })} aria-label="+">+</button>
                    </span>
                  </label>
                  <label className="mini">{t('colSeconds')}
                    <input
                      className="input num" type="number" min={1} max={3600} disabled={!canEdit} title={t('secondsHint')}
                      placeholder={c ? String(entrySeconds({ ...e, seconds: undefined }, c)) : ''} value={e.seconds ?? ''}
                      onChange={ev => setEntry(e.id, { seconds: ev.target.value === '' ? undefined : Math.max(1, Math.min(3600, Number(ev.target.value))) })}
                    />
                  </label>
                  <label className="mini">{t('colHours')}
                    <span className="hours">
                      <select className="select" disabled={!canEdit} value={e.from ?? ''} aria-label={t('hoursFrom')} onChange={ev => setWindow(e, ev.target.value, ev.target.value === '' ? '' : String(e.to === undefined ? (Number(ev.target.value) + 8) % 24 : e.to))}>
                        <option value="">{t('always')}</option>
                        {HOURS.map(h => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
                      </select>
                      {e.from !== undefined && (
                        <select className="select" disabled={!canEdit} value={e.to === 0 ? 24 : e.to ?? ''} aria-label={t('hoursTo')} onChange={ev => setWindow(e, String(e.from), ev.target.value)}>
                          {HOURS.slice(1).concat(24).map(h => <option key={h} value={h}>{String(h % 24).padStart(2, '0')}:00</option>)}
                        </select>
                      )}
                    </span>
                  </label>
                  <span className="line-b">
                    <button type="button" className="icon-btn sm" disabled={!canEdit || i === 0} onClick={() => move(i, -1)} aria-label={t('up')} title={t('up')}>↑</button>
                    <button type="button" className="icon-btn sm" disabled={!canEdit || i === screen.entries.length - 1} onClick={() => move(i, 1)} aria-label={t('down')} title={t('down')}>↓</button>
                    <button type="button" className="icon-btn sm" disabled={!canEdit} onClick={() => onChange(s => ({ ...s, entries: s.entries.filter(x => x.id !== e.id) }))} aria-label={t('remove')} title={t('remove')}>×</button>
                  </span>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <div className="ed-add">
        <select className="select" value={pick} disabled={!canEdit} onChange={e => setPick(e.target.value)} aria-label={t('addLine')}>
          <option value="">{t('addLine')}</option>
          {cfg.contents.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
        <button type="button" className="btn sm go" disabled={!canEdit || !pick} onClick={addLine}>{t('add')}</button>
      </div>

      <p className="ed-loop">{t('loop', { time: clock(cycle) })} <span>{t('loopNow')}</span></p>

      <div className="ed-foot">
        <button type="button" className="btn sm ghost" disabled={!canEdit || cfg.screens.length < 2} onClick={onCopyAll}>{t('copyAll')}</button>
        <button
          type="button" className={`btn sm ${confirmDel ? 'danger' : 'ghost'}`} disabled={!canEdit}
          onClick={() => { if (confirmDel) onDelete(); else setConfirmDel(true) }}
        >{confirmDel ? t('confirmDel') : t('delScreen')}</button>
      </div>
    </section>
  )
}
