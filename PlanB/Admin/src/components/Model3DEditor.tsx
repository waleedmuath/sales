import { useEffect, useRef, useState } from 'react'
import { mount3D } from '@shared/menu/viewer3d.ts'
import type { MenuItem, Model3D } from '@shared/menu/types.ts'
import { api } from '../lib/api'
import { cutout, loadImage } from '../lib/cutout'
import { useStore } from '../store/context'

/** The item turning in 3D. */
export function Preview3D({ model, src }: { model: Model3D; src?: string }) {
  const { t } = useStore()
  const ref = useRef<HTMLDivElement>(null)
  const [noGl, setNoGl] = useState(false)
  const { src: msrc, kind, depth } = model
  useEffect(() => {
    // a fresh canvas each run: a stopped WebGL canvas cannot start again
    const canvas = document.createElement('canvas')
    ref.current!.append(canvas)
    let stop: (() => void) | null = null, gone = false
    void mount3D(canvas, { src: msrc, kind, depth }, src).then(v => { if (gone) { if (v) v.stop(); return } if (v) stop = v.stop; else setNoGl(true) })
    return () => { gone = true; stop?.(); canvas.remove() }
  }, [msrc, kind, depth, src])
  return (
    <div className="m3d-preview">
      {noGl ? <p className="mute small">{t('m3dNoGl')}</p> : <div className="m3d-canvas" ref={ref} />}
      <span className="mute small">{t('m3dDrag')}</span>
    </div>
  )
}

/**
 * Item → 3D: the owner picks a photo, the background is cut away here in the browser, they see it turning,
 * and "Use this 3D" puts the cut-out in R2 and on the item. Saving the menu shows it to the guests.
 */
export function Model3DEditor({ item, onChange }: { item: MenuItem; onChange: (fn: (it: MenuItem) => void) => void }) {
  const { t, toast } = useStore()
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [tol, setTol] = useState(20)
  const [kind, setKind] = useState<Model3D['kind']>(item.model3d?.kind ?? 'cup')
  const [depth, setDepth] = useState(item.model3d?.depth ?? 0.35)
  const [draft, setDraft] = useState<{ blob: Blob; url: string } | null>(null)
  const [busy, setBusy] = useState(false)

  // cut again whenever the photo or the strength changes
  useEffect(() => {
    if (!img) return
    let gone = false
    const id = setTimeout(() => {
      void cutout(img, tol).then(blob => {
        if (gone) return
        if (!blob) { toast(t('m3dEmpty')); return }
        setDraft(d => { if (d) URL.revokeObjectURL(d.url); return { blob, url: URL.createObjectURL(blob) } })
      })
    }, 200)
    return () => { gone = true; clearTimeout(id) }
  }, [img, tol, t, toast])

  const setShape = (k: Model3D['kind'], d: number) => {
    setKind(k); setDepth(d)
    if (item.model3d) onChange(it => { it.model3d = { ...it.model3d!, kind: k, ...(k === 'plate' ? { depth: d } : { depth: undefined }) } })
  }

  const use = async () => {
    if (!draft) return
    setBusy(true)
    try {
      const r = await api<{ src: string }>(`/api/admin/media?name=${encodeURIComponent(`${item.id || 'item'}-3d.png`)}`, { raw: draft.blob, type: 'image/png' })
      onChange(it => { it.model3d = { src: r.src, kind, ...(kind === 'plate' ? { depth } : {}) } })
      URL.revokeObjectURL(draft.url); setDraft(null); setImg(null)
      toast(t('m3dDone'))
    } catch { toast(t('saveFailed')) } finally { setBusy(false) }
  }

  const shown: Model3D | null = draft ? { src: draft.url, kind, depth } : item.model3d ?? null

  return (
    <fieldset className="m3d"><legend>{t('m3d')}</legend>
      <p className="mute small">{t('m3dHint')}</p>
      <div className="m3d-grid">
        <div className="m3d-controls">
          <label className="field"><span>{t('m3dPhoto')}</span>
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { const f = e.target.files?.[0]; if (f) void loadImage(f).then(setImg).catch(() => toast(t('saveFailed'))) }} />
          </label>
          <label className="field"><span>{t('m3dKind')}</span>
            <select className="select" value={kind} onChange={e => setShape(e.target.value as Model3D['kind'], depth)}>
              <option value="cup">{t('m3dCup')}</option>
              <option value="plate">{t('m3dPlate')}</option>
            </select>
          </label>
          {img && <label className="field"><span>{t('m3dTol')}</span><input type="range" min={8} max={90} value={tol} onChange={e => setTol(Number(e.target.value))} /></label>}
          {kind === 'plate' && <label className="field"><span>{t('m3dDepth')}</span><input type="range" min={0.1} max={0.8} step={0.05} value={depth} onChange={e => setShape(kind, Number(e.target.value))} /></label>}
          <div className="row-gap">
            {draft && <button className="btn sm primary" type="button" disabled={busy} onClick={() => { void use() }}>{t('m3dUse')}</button>}
            {item.model3d && !draft && <button className="btn sm" type="button" onClick={() => onChange(it => { delete it.model3d })}>{t('m3dRemove')}</button>}
          </div>
        </div>
        {shown && <Preview3D model={shown} />}
      </div>
    </fieldset>
  )
}
