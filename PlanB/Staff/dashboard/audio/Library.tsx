import { useEffect, useRef, useState } from 'react'
import { MAX_TRACKS, type AudioConfig, type Track } from '@shared/audio/types.ts'
import { useT } from '../../shared/prefs-context'
import { S } from './strings'

interface Props {
  cfg: AudioConfig
  canEdit: boolean
  /** resolves to the file's address in the Backend, or null when it could not be sent */
  upload: (file: File) => Promise<string | null>
  onSave: (track: Track) => void
  onDelete: (id: string) => void
}

const newId = () => `t-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`

/** Every song and radio stream the café can play. */
export function Library({ cfg, canEdit, upload, onSave, onDelete }: Props) {
  const t = useT(S)
  const [adding, setAdding] = useState(false)
  const [confirm, setConfirm] = useState<string | null>(null)

  useEffect(() => {
    if (!confirm) return
    const id = setTimeout(() => setConfirm(null), 4000)
    return () => clearTimeout(id)
  }, [confirm])

  const uses = (id: string) => cfg.playlists.filter(p => p.trackIds.includes(id)).length

  return (
    <section className="lib au-box">
      <div className="sl-h">
        <h2>{t('library')}</h2>
        <button type="button" className="btn sm go" disabled={!canEdit || cfg.tracks.length >= MAX_TRACKS} onClick={() => setAdding(true)}>+ {t('addTrack')}</button>
      </div>
      {cfg.tracks.length === 0 && <p className="ed-empty">{t('trackEmpty')}</p>}
      <ul className="au-rows">
        {cfg.tracks.map(x => (
          <li key={x.id} className="au-row">
            <div className="au-row-main">
              <b>{x.title}</b>
              <span className="cc-m"><span className="chip">{t(`k_${x.kind}`)}</span><span>{uses(x.id) ? t('usedIn', { n: uses(x.id) }) : t('unused')}</span></span>
            </div>
            <button type="button" className={`btn sm ${confirm === x.id ? 'danger' : 'ghost'}`} disabled={!canEdit} onClick={() => { if (confirm === x.id) { setConfirm(null); onDelete(x.id) } else setConfirm(x.id) }}>{confirm === x.id ? t('confirmDel') : t('delete')}</button>
          </li>
        ))}
      </ul>
      <p className="pad-sub">{t('licence')}</p>
      {adding && <TrackForm upload={upload} onCancel={() => setAdding(false)} onSave={x => { onSave(x); setAdding(false) }} />}
    </section>
  )
}

function TrackForm({ upload, onSave, onCancel }: { upload: Props['upload']; onSave: (x: Track) => void; onCancel: () => void }) {
  const t = useT(S)
  const [title, setTitle] = useState('')
  const [src, setSrc] = useState('')
  const [kind, setKind] = useState<Track['kind']>('file')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)

  const pickFile = async (f: File | undefined) => {
    if (!f) return
    setBusy(true)
    setError(null)
    const url = await upload(f)
    setBusy(false)
    if (!url) { setError(t('fUploadFailed')); return }
    setSrc(url)
    setKind('file')
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, ''))
  }

  const submit = () => {
    const s = src.trim()
    if (!s) { setError(t('needSource')); return }
    onSave({ id: newId(), title: title.trim() || s.split('/').pop() || s, src: s, kind: s.startsWith('/media/') ? 'file' : kind })
  }

  return (
    <div className="scrim" role="presentation" onClick={onCancel}>
      <form className="modal cform" role="dialog" aria-modal="true" aria-label={t('addTrack')} onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); submit() }}>
        <h2>{t('addTrack')}</h2>
        <label>{t('fTitle')}<input className="input" value={title} maxLength={80} onChange={e => setTitle(e.target.value)} /></label>
        <button type="button" className="btn" disabled={busy} onClick={() => file.current?.click()}>{busy ? t('fUploading') : t('fFile')}</button>
        <input ref={file} type="file" hidden accept="audio/mpeg,audio/mp4,audio/aac,audio/ogg,audio/wav,.mp3,.m4a,.aac,.ogg,.wav" onChange={e => { void pickFile(e.target.files?.[0]); e.target.value = '' }} />
        <label>{t('fUrl')}<input className="input" dir="ltr" value={src} placeholder="/media/… https://…" onChange={e => { setSrc(e.target.value); setKind('stream') }} /></label>
        {src && <audio className="au-preview" src={src} controls preload="none" />}
        <p className={`pad-err${error ? ' show' : ''}`} role="alert">{error ?? ' '}</p>
        <div className="cform-b">
          <button type="button" className="btn ghost" onClick={onCancel}>{t('cancel')}</button>
          <button type="submit" className="btn go" disabled={busy}>{t('save')}</button>
        </div>
      </form>
    </div>
  )
}
