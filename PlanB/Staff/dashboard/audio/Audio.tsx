import { useMemo } from 'react'
import { MAX_ZONES, type Playlist, type Track, type Zone } from '@shared/audio/types.ts'
import { PrefsButtons } from '../../shared/PrefsButtons'
import { useT } from '../../shared/prefs-context'
import { useNow } from '../../shared/useNow'
import { Library } from './Library'
import { Playlists } from './Playlists'
import { S } from './strings'
import { useAudio } from './useAudio'
import { ZoneCard } from './ZoneCard'
import '../signage/signage.css'
import './audio.css'

const uid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`

/**
 * The control page for the café's speakers, like the one for its screens: every zone with what it plays
 * and its buttons, the music library, and the playlists. It is behind the manager's PIN.
 */
export function Audio() {
  const t = useT(S)
  const { data, online, cfg, auth, save, edit, command, upload } = useAudio()
  // the Backend's clock, so "player is running" agrees with what the Backend saw
  const skew = useMemo(() => (data ? data.now - Date.now() : 0), [data])
  const now = useNow(1000) + skew

  const canEdit = !!auth
  const zones = cfg?.zones ?? []

  const patchZone = (id: number, change: (z: Zone) => Zone) => edit(c => ({ ...c, zones: c.zones.map(z => (z.id === id ? change(z) : z)) }))
  const patchList = (id: string, change: (p: Playlist) => Playlist) => edit(c => ({ ...c, playlists: c.playlists.map(p => (p.id === id ? change(p) : p)) }))

  const addZone = () => {
    if (!cfg || cfg.zones.length >= MAX_ZONES) return
    const id = Array.from({ length: 99 }, (_, i) => i + 1).find(n => !cfg.zones.some(z => z.id === n)) ?? 99
    edit(c => ({ ...c, zones: [...c.zones, { id, name: t('zoneName', { n: id }), enabled: true }].sort((a, b) => a.id - b.id) }))
  }

  const addPlaylist = () => edit(c => ({ ...c, playlists: [...c.playlists, { id: uid('p'), name: t('playlistName', { n: c.playlists.length + 1 }), trackIds: [], shuffle: false }] }))
  const saveTrack = (track: Track) => edit(c => ({ ...c, tracks: [...c.tracks, track] }))
  const deleteTrack = (id: string) => edit(c => ({ ...c, tracks: c.tracks.filter(x => x.id !== id), playlists: c.playlists.map(p => ({ ...p, trackIds: p.trackIds.filter(x => x !== id) })) }))

  return (
    <div className="sp">
      <header className="top">
        <a className="back" href="#/manage">{t('home')}</a>
        <h1 className="top-title">{t('title')}</h1>
        <div className="top-a">
          {save === 'saving' && <span className="sp-state">{t('saving')}</span>}
          {save === 'error' && <span className="sp-state bad">{t('saveFailed')}</span>}
          {data && <span className={`pill${online ? ' on' : ''}`}><i />{online ? t('online') : t('offline')}</span>}
          <PrefsButtons />
        </div>
      </header>

      <main className="sp-main">
        {!cfg || !data ? null : (
          <>
            <section className="au-box">
              <div className="sl-h">
                <h2>{t('zones')}</h2>
                <div className="au-all">
                  <span className="mute">{t('allZones')}</span>
                  <button type="button" className="btn sm" disabled={!canEdit} onClick={() => { void command({ zone: 'all', action: 'play' }) }}>▶ {t('playAll')}</button>
                  <button type="button" className="btn sm ghost" disabled={!canEdit} onClick={() => { void command({ zone: 'all', action: 'pause' }) }}>⏸ {t('pauseAll')}</button>
                  <button type="button" className="btn sm go" disabled={!canEdit || zones.length >= MAX_ZONES} onClick={addZone}>+ {t('addZone')}</button>
                </div>
              </div>
              <ul className="au-zones">
                {zones.map(z => (
                  <ZoneCard
                    key={z.id} zone={z} cfg={cfg} now={now} canEdit={canEdit}
                    live={data.live[String(z.id)] ?? { playing: false, volume: 40, playlistId: null, cmd: { type: null, n: 0 } }}
                    status={data.status.find(s => s.zone === z.id)}
                    onCommand={c => { void command(c) }}
                    onChange={change => patchZone(z.id, change)}
                    onDelete={() => edit(c => ({ ...c, zones: c.zones.filter(x => x.id !== z.id) }))}
                  />
                ))}
              </ul>
              <p className="pad-sub">{t('playerHelp')}</p>
            </section>

            <div className="sp-grid two">
              <Playlists cfg={cfg} canEdit={canEdit} onChange={patchList} onAdd={addPlaylist} onDelete={id => edit(c => ({ ...c, playlists: c.playlists.filter(p => p.id !== id) }))} />
              <Library cfg={cfg} canEdit={canEdit} upload={upload} onSave={saveTrack} onDelete={deleteTrack} />
            </div>
          </>
        )}
      </main>
    </div>
  )
}
