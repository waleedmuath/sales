import { useEffect, useRef, useState } from 'react'
import { MENU } from '../../data/menu/menu'
import { CONTENT_KINDS, MAX_CONTENTS, type Content, type ContentKind, type SignageConfig } from '@shared/signage/types.ts'
import { usePrefs, useT } from '../../shared/prefs-context'
import { KindIcon } from '../../shared/signage/KindIcon'
import { S } from './strings'

interface Props {
  cfg: SignageConfig
  canEdit: boolean
  /** resolves to the file's address in the Backend, or null when it could not be sent */
  upload: (file: File) => Promise<{ url: string; kind: 'video' | 'image' } | null>
  onSave: (content: Content) => void
  onDelete: (id: string) => void
}

/** Reads a video's length in the browser, so a new video's slot is exactly as long as the film. */
function videoSeconds(src: string): Promise<number | null> {
  return new Promise(resolve => {
    const v = document.createElement('video')
    v.preload = 'metadata'
    v.onloadedmetadata = () => resolve(Number.isFinite(v.duration) ? Math.max(1, Math.round(v.duration)) : null)
    v.onerror = () => resolve(null)
    v.src = src
  })
}

const newId = () => `c-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`

/** Everything that can go on a screen: upload or link a video or picture, write a message, or add a menu or the order board. */
export function Library({ cfg, canEdit, upload, onSave, onDelete }: Props) {
  const t = useT(S)
  const [editing, setEditing] = useState<Content | 'new' | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)

  useEffect(() => {
    if (!confirm) return
    const id = setTimeout(() => setConfirm(null), 4000)
    return () => clearTimeout(id)
  }, [confirm])

  const uses = (id: string) => cfg.screens.filter(s => s.entries.some(e => e.contentId === id)).length

  return (
    <section className="lib">
      <div className="sl-h">
        <h2>{t('library')}</h2>
        <button type="button" className="btn sm go" disabled={!canEdit || cfg.contents.length >= MAX_CONTENTS} onClick={() => setEditing('new')}>+ {t('addContent')}</button>
      </div>
      <ul className="lib-cards">
        {cfg.contents.map(c => (
          <li key={c.id} className="cc">
            <div className="cc-thumb">
              {c.kind === 'image' && c.src ? <img src={c.src} alt="" loading="lazy" /> : <KindIcon kind={c.kind} size={30} />}
            </div>
            <b className="cc-t">{c.title}</b>
            <span className="cc-m">
              <span className="chip">{t(`k_${c.kind}`)}</span>
              {(c.kind !== 'orders') && <span>{t('sec', { n: c.seconds })}</span>}
              <span>{uses(c.id) ? t('usedOn', { n: uses(c.id) }) : t('unused')}</span>
            </span>
            <span className="cc-a">
              <button type="button" className="btn sm ghost" disabled={!canEdit} onClick={() => setEditing(c)}>{t('edit')}</button>
              <button
                type="button" className={`btn sm ${confirm === c.id ? 'danger' : 'ghost'}`} disabled={!canEdit}
                onClick={() => { if (confirm === c.id) { setConfirm(null); onDelete(c.id) } else setConfirm(c.id) }}
              >{confirm === c.id ? t('confirmDel') : t('delete')}</button>
            </span>
          </li>
        ))}
      </ul>
      {editing && (
        <ContentForm
          initial={editing === 'new' ? null : editing}
          upload={upload}
          onCancel={() => setEditing(null)}
          onSave={c => { onSave(c); setEditing(null) }}
        />
      )}
    </section>
  )
}

interface FormProps {
  initial: Content | null
  upload: Props['upload']
  onSave: (c: Content) => void
  onCancel: () => void
}

function ContentForm({ initial, upload, onSave, onCancel }: FormProps) {
  const t = useT(S)
  const { lang } = usePrefs()
  const [kind, setKind] = useState<ContentKind>(initial?.kind ?? 'video')
  const [title, setTitle] = useState(initial?.title ?? '')
  const [src, setSrc] = useState(initial?.src ?? '')
  const [text, setText] = useState(initial?.text ?? '')
  const [category, setCategory] = useState(initial?.category ?? MENU[0].id)
  const [seconds, setSeconds] = useState(initial?.seconds ?? 10)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)

  const useSource = async (url: string, as: ContentKind) => {
    setSrc(url)
    if (as === 'video') {
      const n = await videoSeconds(url)
      if (n) setSeconds(n)
    }
  }

  const pickFile = async (f: File | undefined) => {
    if (!f) return
    setBusy(true)
    setError(null)
    const res = await upload(f)
    setBusy(false)
    if (!res) { setError(t('fUploadFailed')); return }
    setKind(res.kind)
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, ''))
    await useSource(res.url, res.kind)
  }

  const submit = () => {
    if ((kind === 'video' || kind === 'image') && !src.trim()) { setError(t('needSource')); return }
    const base: Content = { id: initial?.id ?? newId(), kind, title: title.trim() || t(`k_${kind}`), seconds: Math.max(1, Math.min(3600, Math.round(seconds) || 10)) }
    if (kind === 'video' || kind === 'image') base.src = src.trim()
    if (kind === 'text') base.text = text
    if (kind === 'menu') base.category = category
    onSave(base)
  }

  return (
    <div className="scrim" role="presentation" onClick={onCancel}>
      <form className="modal cform" role="dialog" aria-modal="true" aria-label={t(initial ? 'editContent' : 'addContent')} onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); submit() }}>
        <h2>{t(initial ? 'editContent' : 'addContent')}</h2>

        {!initial && (
          <div className="seg kinds" role="group">
            {CONTENT_KINDS.map(k => (
              <button key={k} type="button" className={kind === k ? 'on' : ''} aria-pressed={kind === k} onClick={() => setKind(k)}>
                <KindIcon kind={k} size={16} />{t(`k_${k}`)}
              </button>
            ))}
          </div>
        )}

        <label>{t('fTitle')}<input className="input" value={title} maxLength={80} onChange={e => setTitle(e.target.value)} /></label>

        {(kind === 'video' || kind === 'image') && (
          <>
            <button type="button" className="btn" disabled={busy} onClick={() => file.current?.click()}>{busy ? t('fUploading') : t('fFile')}</button>
            <input ref={file} type="file" hidden accept="video/mp4,video/webm,video/quicktime,image/jpeg,image/png,image/webp,image/gif" onChange={e => { void pickFile(e.target.files?.[0]); e.target.value = '' }} />
            <label>{t('fUrl')}<input className="input" dir="ltr" value={src} placeholder="/media/… https://…" onChange={e => setSrc(e.target.value)} onBlur={() => { if (src.trim()) void useSource(src.trim(), kind) }} /></label>
            {src && kind === 'image' && <img className="cform-img" src={src} alt="" />}
            {src && kind === 'video' && <video className="cform-img" src={src} muted controls preload="metadata" />}
          </>
        )}
        {kind === 'text' && <label>{t('fText')}<textarea className="input" rows={3} maxLength={400} value={text} onChange={e => setText(e.target.value)} /></label>}
        {kind === 'menu' && (
          <label>{t('fCategory')}
            <select className="select" value={category} onChange={e => setCategory(e.target.value)}>
              {MENU.map(c => <option key={c.id} value={c.id}>{lang === 'ar' ? c.ar : c.en}</option>)}
            </select>
          </label>
        )}
        {kind === 'orders' && <p className="pad-sub">{t('fOrdersNote')}</p>}
        {kind === 'menu' && <p className="pad-sub">{t('fMenuNote')}</p>}
        {kind !== 'orders' && <label>{t('fSeconds')}<input className="input num" type="number" min={1} max={3600} value={seconds} onChange={e => setSeconds(Number(e.target.value))} /></label>}

        <p className={`pad-err${error ? ' show' : ''}`} role="alert">{error ?? ' '}</p>
        <div className="cform-b">
          <button type="button" className="btn ghost" onClick={onCancel}>{t('cancel')}</button>
          <button type="submit" className="btn go" disabled={busy}>{t('save')}</button>
        </div>
      </form>
    </div>
  )
}
