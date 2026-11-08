import { nowPlaying } from '@shared/signage/timeline.ts'
import type { SignageConfig } from '@shared/signage/types.ts'
import { useT } from '../../shared/prefs-context'
import { KindIcon } from '../../shared/signage/KindIcon'
import { S } from './strings'

interface Props {
  cfg: SignageConfig
  now: number
  selected: number | null
  onSelect: (id: number) => void
  canEdit: boolean
  onToggle: (id: number) => void
  onSkip: (id: number) => void
  onRestart: (id: number) => void
  onAdd: () => void
}

const left = (seconds: number) => {
  const s = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** The screens in number order, each with an icon for what it is showing right now and its quick controls. */
export function ScreenList({ cfg, now, selected, onSelect, canEdit, onToggle, onSkip, onRestart, onAdd }: Props) {
  const t = useT(S)
  return (
    <section className="sl" aria-label={t('screens')}>
      <div className="sl-h">
        <h2>{t('screens')}</h2>
        <button type="button" className="btn sm" disabled={!canEdit} onClick={onAdd}>+ {t('addScreen')}</button>
      </div>
      <ul>
        {cfg.screens.map(s => {
          const playing = s.enabled ? nowPlaying(s, cfg.contents, now) : null
          return (
            <li key={s.id} className={`sl-card${selected === s.id ? ' sel' : ''}${s.enabled ? '' : ' off'}`}>
              <button type="button" className="sl-pick" onClick={() => onSelect(s.id)} aria-pressed={selected === s.id}>
                <span className="sl-no">{s.id}</span>
                <span className="sl-main">
                  <b>{s.name}</b>
                  <span className="sl-now">
                    {!s.enabled ? t('off') : playing ? (
                      <>
                        <KindIcon kind={playing.slot.content.kind} size={16} />
                        <span className="sl-title">{playing.slot.content.title}</span>
                        <time>{left(playing.slot.seconds - playing.elapsed)}</time>
                      </>
                    ) : t('nothing')}
                  </span>
                </span>
              </button>
              <div className="sl-actions">
                <button type="button" role="switch" aria-checked={s.enabled} aria-label={t('on')} className={`switch${s.enabled ? ' on' : ''}`} disabled={!canEdit} onClick={() => onToggle(s.id)}><i /></button>
                <button type="button" className="icon-btn sm" disabled={!canEdit || !playing} onClick={() => onSkip(s.id)} aria-label={t('skip')} title={t('skip')}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5v14l9-7zM17 5h2v14h-2z" /></svg>
                </button>
                <button type="button" className="icon-btn sm" disabled={!canEdit || !playing} onClick={() => onRestart(s.id)} aria-label={t('restart')} title={t('restart')}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5" /></svg>
                </button>
                <a className="icon-btn sm" href={`#/screen/${s.id}`} target="_blank" rel="noreferrer" aria-label={t('openPlayer')} title={t('openPlayer')}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M10 6H5a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5" /></svg>
                </a>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
