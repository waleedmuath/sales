import { useEffect, useRef, useState } from 'react'
import { ZONE_ONLINE_MS, type AudioConfig, type Zone, type ZoneLive, type ZoneStatus } from '@shared/audio/types.ts'
import { useT } from '../../shared/prefs-context'
import type { Command } from './useAudio'
import { S } from './strings'

interface Props {
  zone: Zone
  cfg: AudioConfig
  live: ZoneLive
  status: ZoneStatus | undefined
  now: number
  canEdit: boolean
  onCommand: (c: Command) => void
  onChange: (change: (z: Zone) => Zone) => void
  onDelete: () => void
}

/** One place with speakers: what it is playing, its buttons, its volume and its playlist. */
export function ZoneCard({ zone, cfg, live, status, now, canEdit, onCommand, onChange, onDelete }: Props) {
  const t = useT(S)
  const [vol, setVol] = useState(live.volume)
  const dragging = useRef(false)
  const [confirm, setConfirm] = useState(false)

  // the slider follows the Backend unless the finger is on it
  useEffect(() => { if (!dragging.current) setVol(live.volume) }, [live.volume])
  useEffect(() => {
    if (!confirm) return
    const id = setTimeout(() => setConfirm(false), 4000)
    return () => clearTimeout(id)
  }, [confirm])

  const player = !!status && now - status.ts < ZONE_ONLINE_MS
  const track = status?.trackId ? cfg.tracks.find(x => x.id === status.trackId) : undefined
  const idle = !live.playlistId
  const send = (action: Command['action'], extra: Partial<Command> = {}) => onCommand({ zone: zone.id, action, ...extra })
  const commitVolume = () => { dragging.current = false; send('volume', { value: vol }) }

  return (
    <li className={`au-zone${zone.enabled ? '' : ' off'}`}>
      <div className="au-head">
        <span className="au-no">{zone.id}</span>
        <input
          className="input au-name" value={zone.name} maxLength={40} disabled={!canEdit} aria-label={t('rename')}
          onChange={e => onChange(z => ({ ...z, name: e.target.value }))}
        />
        <span className={`pill${player ? ' on' : ''}`}><i />{player ? t('playerOn') : t('playerOff')}</span>
      </div>

      <p className={`au-now${status?.error ? ' bad' : ''}`} role="status">
        {status?.error ? t('trackError') : track && live.playing ? track.title : idle ? t('nothingPlaying') : live.playing ? (track?.title ?? '…') : t('paused')}
      </p>

      <div className="au-keys">
        <button type="button" className="icon-btn" aria-label={t('prev')} title={t('prev')} disabled={!canEdit || idle} onClick={() => send('prev')}>⏮</button>
        <button type="button" className={`icon-btn au-play${live.playing ? ' on' : ''}`} aria-label={t(live.playing ? 'pause' : 'play')} title={t(live.playing ? 'pause' : 'play')} disabled={!canEdit || idle} onClick={() => send('toggle')}>{live.playing ? '⏸' : '▶'}</button>
        <button type="button" className="icon-btn" aria-label={t('next')} title={t('next')} disabled={!canEdit || idle} onClick={() => send('next')}>⏭</button>
        <button type="button" className="btn sm ghost" disabled={!canEdit || idle} onClick={() => send('restart')}>{t('restart')}</button>
      </div>

      <label className="au-vol">
        <span>{t('volume')}</span>
        <input
          type="range" min={0} max={100} step={1} value={vol} disabled={!canEdit} aria-label={t('volume')}
          onChange={e => { dragging.current = true; setVol(Number(e.target.value)) }}
          onPointerUp={commitVolume} onKeyUp={commitVolume} onBlur={() => { if (dragging.current) commitVolume() }}
        />
        <b>{vol}</b>
      </label>

      <label className="au-list">
        <span>{t('playlistOf')}</span>
        <select className="select" value={live.playlistId ?? ''} disabled={!canEdit} onChange={e => send('playlist', { playlistId: e.target.value })}>
          <option value="">{t('noPlaylist')}</option>
          {cfg.playlists.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>

      <div className="au-foot">
        <button type="button" className={`switch${zone.enabled ? ' on' : ''}`} role="switch" aria-checked={zone.enabled} aria-label={t('enabled')} title={t('enabled')} disabled={!canEdit} onClick={() => onChange(z => ({ ...z, enabled: !z.enabled }))}><i /></button>
        <a className="btn sm ghost" href={`#/speaker/${zone.id}`} target="_blank" rel="noreferrer">{t('openPlayer')}</a>
        <button type="button" className={`btn sm ${confirm ? 'danger' : 'ghost'}`} disabled={!canEdit} onClick={() => { if (confirm) onDelete(); else setConfirm(true) }}>{t(confirm ? 'confirmDel' : 'delZone')}</button>
      </div>
    </li>
  )
}
