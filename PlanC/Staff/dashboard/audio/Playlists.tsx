import { useEffect, useState } from 'react'
import { MAX_PLAYLISTS, MAX_TRACKS, type AudioConfig, type Playlist } from '@shared/audio/types.ts'
import { useT } from '../../shared/prefs-context'
import { S } from './strings'

interface Props {
  cfg: AudioConfig
  canEdit: boolean
  onChange: (id: string, change: (p: Playlist) => Playlist) => void
  onAdd: () => void
  onDelete: (id: string) => void
}

/** Ordered lists of the library's tracks, which the zones play. */
export function Playlists({ cfg, canEdit, onChange, onAdd, onDelete }: Props) {
  const t = useT(S)
  const [confirm, setConfirm] = useState<string | null>(null)

  useEffect(() => {
    if (!confirm) return
    const id = setTimeout(() => setConfirm(null), 4000)
    return () => clearTimeout(id)
  }, [confirm])

  const move = (p: Playlist, i: number, by: -1 | 1) => {
    const ids = [...p.trackIds]
    const j = i + by
    if (j < 0 || j >= ids.length) return
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    onChange(p.id, x => ({ ...x, trackIds: ids }))
  }

  return (
    <section className="ed au-box">
      <div className="sl-h">
        <h2>{t('playlists')}</h2>
        <button type="button" className="btn sm go" disabled={!canEdit || cfg.playlists.length >= MAX_PLAYLISTS} onClick={onAdd}>+ {t('addPlaylist')}</button>
      </div>
      {cfg.playlists.length === 0 && <p className="ed-empty">{t('playlistEmpty')}</p>}
      <ul className="lines">
        {cfg.playlists.map(p => (
          <li key={p.id} className="line">
            <div className="line-c">
              <input className="input" value={p.name} maxLength={60} disabled={!canEdit} aria-label={t('rename')} onChange={e => onChange(p.id, x => ({ ...x, name: e.target.value }))} />
              <label className="au-check"><input type="checkbox" checked={p.shuffle} disabled={!canEdit} onChange={e => onChange(p.id, x => ({ ...x, shuffle: e.target.checked }))} />{t('shuffle')}</label>
              <button type="button" className={`btn sm ${confirm === p.id ? 'danger' : 'ghost'}`} disabled={!canEdit} onClick={() => { if (confirm === p.id) { setConfirm(null); onDelete(p.id) } else setConfirm(p.id) }}>{confirm === p.id ? t('confirmDel') : t('delete')}</button>
            </div>
            {p.trackIds.length === 0 && <p className="pad-sub">{t('noTracks')}</p>}
            <ol className="au-order">
              {p.trackIds.map((id, i) => (
                <li key={`${id}-${i}`}>
                  <span className="au-title">{cfg.tracks.find(x => x.id === id)?.title ?? id}</span>
                  <button type="button" className="icon-btn sm" aria-label={t('up')} disabled={!canEdit || i === 0} onClick={() => move(p, i, -1)}>↑</button>
                  <button type="button" className="icon-btn sm" aria-label={t('down')} disabled={!canEdit || i === p.trackIds.length - 1} onClick={() => move(p, i, 1)}>↓</button>
                  <button type="button" className="icon-btn sm" aria-label={t('remove')} disabled={!canEdit} onClick={() => onChange(p.id, x => ({ ...x, trackIds: x.trackIds.filter((_, k) => k !== i) }))}>×</button>
                </li>
              ))}
            </ol>
            <select
              className="select" value="" disabled={!canEdit || cfg.tracks.length === 0 || p.trackIds.length >= MAX_TRACKS} aria-label={t('addToList')}
              onChange={e => { const id = e.target.value; if (id) onChange(p.id, x => ({ ...x, trackIds: [...x.trackIds, id] })) }}
            >
              <option value="">{t('addToList')}</option>
              {cfg.tracks.map(x => <option key={x.id} value={x.id}>{x.title}</option>)}
            </select>
          </li>
        ))}
      </ul>
    </section>
  )
}
