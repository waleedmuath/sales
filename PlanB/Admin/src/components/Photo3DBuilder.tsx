import { useRef, useState } from 'react'
import type { MenuItem } from '@shared/menu/types.ts'
import { api } from '../lib/api'
import { useStore } from '../store/context'

/*
  A real 3D model of a round item (cup, mug, bottle, bowl) from 1–4 phone photos taken around it, plus
  an optional photo from above. Everything runs here in the owner's browser, free: the background is cut
  by a small AI model downloaded on first use (about 16 MB), the body is built from the outlines, and
  the result is one .glb file kept with the café's media. The engine is public/photo3d/photo3d.js.
*/

type Slot = 'front' | 'right' | 'back' | 'left' | 'top'
const SLOTS: Slot[] = ['front', 'right', 'back', 'left', 'top']
interface Built { url: string; bytes: number; cutout: HTMLCanvasElement; masks: Partial<Record<Slot, unknown>>; imgs: Partial<Record<Slot, ImageData>> }
interface Engine {
  build: (photos: Partial<Record<Slot, File>>, o: { diameterCm: number; glass: boolean; noHandle: boolean; maxChars: number; onStatus: (s: string) => void }) => Promise<Built>
}
declare global { interface Window { Photo3D?: Engine } }

let loading: Promise<Engine> | null = null
const engine = () => loading ??= new Promise<Engine>((ok, no) => {
  if (window.Photo3D) return ok(window.Photo3D)
  const s = document.createElement('script')
  s.src = `${import.meta.env.BASE_URL}photo3d/photo3d.js`
  s.onload = () => (window.Photo3D ? ok(window.Photo3D) : no(new Error('engine')))
  s.onerror = () => { loading = null; no(new Error('engine')) }
  document.head.append(s)
})

export function Photo3DBuilder({ item, onChange }: { item: MenuItem; onChange: (fn: (it: MenuItem) => void) => void }) {
  const { t, toast } = useStore()
  const [files, setFiles] = useState<Partial<Record<Slot, File>>>({})
  const [thumbs, setThumbs] = useState<Partial<Record<Slot, string>>>({})
  const [diam, setDiam] = useState(8.5)
  const [glass, setGlass] = useState(false)
  const [noHandle, setNoHandle] = useState(false)
  const [step, setStep] = useState('')
  const busy = useRef(false)

  const pick = (k: Slot, f: File | undefined) => {
    if (!f) return
    setFiles(x => ({ ...x, [k]: f }))
    setThumbs(x => { if (x[k]) URL.revokeObjectURL(x[k]!); return { ...x, [k]: URL.createObjectURL(f) } })
  }

  const build = async () => {
    if (busy.current || !files.front) return
    busy.current = true
    try {
      setStep('load')
      const e = await engine()
      const r = await e.build(files, { diameterCm: diam, glass, noHandle, maxChars: 4e6, onStatus: setStep })
      setStep('save')
      const glb = await (await fetch(r.url)).blob()
      const model = await api<{ src: string }>(`/api/admin/media?name=${encodeURIComponent(`${item.id || 'item'}-3d.glb`)}`, { raw: glb, type: 'model/gltf-binary' })
      // the cut-out front photo becomes the item's picture when it has none
      let image: { src: string; w: number; h: number } | null = null
      if (!item.image) {
        const png = await new Promise<Blob | null>(done => r.cutout.toBlob(done, 'image/png'))
        if (png) image = { src: (await api<{ src: string }>(`/api/admin/media?name=${encodeURIComponent(`${item.id || 'item'}-cut.png`)}`, { raw: png, type: 'image/png' })).src, w: r.cutout.width, h: r.cutout.height }
      }
      onChange(it => { it.model3d = { src: model.src, kind: 'glb' }; if (image) { it.image = image.src; it.w = image.w; it.h = image.h } })
      toast(t('m3dDone'))
    } catch (e) {
      toast(e instanceof Error && e.message === 'too-big' ? t('p3dTooBig') : t('p3dFailed'))
    } finally { busy.current = false; setStep('') }
  }

  const stepText: Record<string, string> = { read: t('p3dRead'), load: t('p3dLoad'), cut: t('p3dCut'), shape: t('p3dShape'), pack: t('p3dPack'), save: t('p3dSave') }

  return (
    <div className="p3d">
      <h4>{t('p3d')}</h4>
      <p className="mute small">{t('p3dHint')}</p>
      <div className="p3d-slots">
        {SLOTS.map(k => (
          <label key={k} className={`p3d-slot${thumbs[k] ? ' has' : ''}`}>
            {thumbs[k] ? <img src={thumbs[k]} alt="" /> : <b>+</b>}
            <span>{t(`p3d_${k}`)}</span>
            <input type="file" accept="image/*" hidden onChange={e => { pick(k, e.target.files?.[0]); e.target.value = '' }} />
          </label>
        ))}
      </div>
      <div className="p3d-opts">
        <label className="field"><span>{t('p3dDiam')}</span><input className="input num" type="number" min={3} max={40} step={0.5} value={diam} onChange={e => setDiam(Number(e.target.value) || 8.5)} /></label>
        <label className="check"><input type="checkbox" checked={glass} onChange={e => setGlass(e.target.checked)} />{t('p3dGlass')}</label>
        <label className="check"><input type="checkbox" checked={noHandle} onChange={e => setNoHandle(e.target.checked)} />{t('p3dNoHandle')}</label>
      </div>
      <div className="row-gap">
        <button className="btn sm primary" type="button" disabled={!files.front || !!step} onClick={() => { void build() }}>{t('p3dBuild')}</button>
        {step && <span className="mute small" role="status">{stepText[step] ?? step}</span>}
      </div>
    </div>
  )
}
