import { useCallback, useEffect, useRef, useState } from 'react'
import * as cocoSsd from '@tensorflow-models/coco-ssd'
import '@tensorflow/tfjs'
import { branch as loadBranch, forget, getPairing, pair, report, type BranchInfo, type Pairing } from './api'
import { Counter, type Box, type Door, type Zone } from './counter'

/*
  The camera's page. It runs in a browser on a computer or tablet next to the camera (a USB camera, or
  any camera the system shows as a webcam). The video stays on this device: each second a detector
  (COCO-SSD, TensorFlow.js) finds people and objects, and every few seconds only the counts go to the
  Backend: people per table, people through the door, and what was left on a table after its guests went.
*/

const ZONES_KEY = 'planb.vision.zones.v1'
const REPORT_MS = 5000
const DETECT_MS = 1000

type Lang = 'ar' | 'en'
const S: Record<string, [string, string]> = {
  title: ['الكاميرا', 'Camera'],
  pairLead: ['أدخل رمز كاميرا من لوحة المالك (إعداد الفرع ← الأجهزة) أو من صفحة الأجهزة عند المسؤول.', 'Enter a camera code from the owner\'s console (Branch setup → Devices) or the manager\'s devices page.'],
  code: ['رمز الربط', 'Pairing code'], label: ['اسم الكاميرا (مثلاً: الصالة)', 'Camera name (e.g. Hall)'], pair: ['ربط', 'Pair'],
  badCode: ['الرمز غير صحيح أو ليس رمز كاميرا', 'Wrong code, or not a camera code'], offline: ['تعذّر الاتصال بالخادم', 'Could not reach the server'],
  start: ['تشغيل الكاميرا', 'Start the camera'], loadingModel: ['جارٍ تحميل نموذج الرؤية…', 'Loading the vision model…'],
  pickCam: ['الكاميرا', 'Camera'], drawZone: ['ارسم منطقة طاولة', 'Draw a table zone'], drawDoor: ['ارسم خط الباب', 'Draw the door line'],
  table: ['الطاولة', 'Table'], clear: ['مسح المناطق', 'Clear zones'], noDoor: ['بلا باب', 'No door'],
  people: ['أشخاص', 'people'], entered: ['دخل', 'in'], leftDoor: ['خرج', 'out'], sent: ['آخر إرسال', 'Last sent'], notSent: ['لم يُرسل', 'Not sent'],
  privacy: ['الفيديو لا يغادر هذا الجهاز: تُرسل الأعداد فقط.', 'The video never leaves this device: only the counts are sent.'],
  howZone: ['اختر الطاولة ثم اسحب على الصورة لتحديد منطقتها. للباب: اسحب خطاً؛ من يعبره نحو يسار الخط (من البداية للنهاية) يُحسب داخلاً.', 'Pick the table, then drag on the picture to mark its zone. For the door, drag a line; crossing it towards its left (start to end) counts as coming in.'],
  unpair: ['فك الربط', 'Unpair'], noCamera: ['لا يمكن فتح الكاميرا (تحتاج https أو localhost وإذن الكاميرا)', 'The camera cannot be opened (it needs https or localhost, and camera permission)']
}

interface Saved { zones: Zone[]; door: Door | null }
const loadSaved = (): Saved => { try { return JSON.parse(localStorage.getItem(ZONES_KEY) ?? '') as Saved } catch { return { zones: [], door: null } } }

export function App() {
  const [lang, setLang] = useState<Lang>('ar')
  const t = (k: string) => S[k][lang === 'ar' ? 0 : 1]
  const [paired, setPaired] = useState<Pairing | null>(getPairing)
  const [code, setCode] = useState('')
  const [label, setLabel] = useState('')
  const [err, setErr] = useState('')

  useEffect(() => {
    document.documentElement.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr')
    document.documentElement.setAttribute('lang', lang)
  }, [lang])

  if (!paired) {
    return (
      <main className="pair">
        <h1>{t('title')}</h1>
        <p>{t('pairLead')}</p>
        <input inputMode="numeric" maxLength={6} placeholder={t('code')} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} />
        <input maxLength={40} placeholder={t('label')} value={label} onChange={e => setLabel(e.target.value)} />
        {err && <p className="err">{err}</p>}
        <button type="button" disabled={code.length !== 6} onClick={async () => {
          const r = await pair(code, label)
          if (typeof r === 'string') setErr(r === 'offline' ? t('offline') : t('badCode'))
          else setPaired(r)
        }}>{t('pair')}</button>
        <button type="button" className="ghost" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}>{lang === 'ar' ? 'English' : 'العربية'}</button>
      </main>
    )
  }
  return <Camera pairing={paired} lang={lang} setLang={setLang} t={t} onUnpair={() => { forget(); setPaired(null) }} />
}

function Camera({ pairing, lang, setLang, t, onUnpair }: { pairing: Pairing; lang: Lang; setLang: (l: Lang) => void; t: (k: string) => string; onUnpair: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const overlay = useRef<HTMLCanvasElement>(null)
  const model = useRef<cocoSsd.ObjectDetection | null>(null)
  const counter = useRef(new Counter())
  const [branch, setBranch] = useState<BranchInfo | null>(null)
  const [cams, setCams] = useState<MediaDeviceInfo[]>([])
  const [camId, setCamId] = useState('')
  const [running, setRunning] = useState(false)
  const [status, setStatus] = useState('')
  const [saved, setSaved] = useState<Saved>(loadSaved)
  const [tool, setTool] = useState<'zone' | 'door'>('zone')
  const [table, setTable] = useState('')
  const [drag, setDrag] = useState<{ x: number; y: number; x2: number; y2: number } | null>(null)
  const [live, setLive] = useState<{ tables: Record<string, number>; inn: number; out: number; sent: number | null }>({ tables: {}, inn: 0, out: 0, sent: null })
  const latest = useRef<{ tables: Record<string, number>; left: Record<string, string[]> }>({ tables: {}, left: {} })
  const pendingLeft = useRef<Record<string, string[]>>({})
  const seq = useRef(Date.now())
  const door = useRef({ in: 0, out: 0 })

  useEffect(() => { void loadBranch().then(b => { setBranch(b); setTable(b.tables[0]?.id ?? '') }).catch(() => setStatus(t('offline'))) }, [t])
  useEffect(() => { try { localStorage.setItem(ZONES_KEY, JSON.stringify(saved)) } catch { /* kept for this visit */ } }, [saved])

  const start = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: camId ? { deviceId: { exact: camId } } : { width: 1280, height: 720 }, audio: false })
      if (video.current) { video.current.srcObject = stream; await video.current.play() }
      setCams((await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'))
    } catch {
      setStatus(t('noCamera'))
      return
    }
    setStatus(t('loadingModel'))
    model.current ??= await cocoSsd.load({ base: 'lite_mobilenet_v2' })
    setStatus('')
    setRunning(true)
  }, [camId, t])

  // one detection a second
  useEffect(() => {
    if (!running) return
    let stop = false
    const tick = async () => {
      const v = video.current
      if (stop || !v || !model.current || !v.videoWidth) return
      const W = v.videoWidth, H = v.videoHeight
      const found = await model.current.detect(v, 30, 0.4)
      const dets = found.map(d => ({ cls: d.class, score: d.score, box: { x: d.bbox[0] / W, y: d.bbox[1] / H, w: d.bbox[2] / W, h: d.bbox[3] / H } }))
      const r = counter.current.update(dets, saved.zones, saved.door, Date.now())
      latest.current = r
      for (const [k, v2] of Object.entries(r.left)) pendingLeft.current[k] = v2
      const d = counter.current.takeDoor()
      door.current = { in: door.current.in + d.in, out: door.current.out + d.out }
      setLive(l => ({ ...l, tables: r.tables, inn: l.inn + d.in, out: l.out + d.out }))
      draw(dets)
    }
    const id = setInterval(() => { void tick() }, DETECT_MS)
    return () => { stop = true; clearInterval(id) }
  }, [running, saved])

  // the counts go out every few seconds; what failed goes again with the same number, so the door is not counted twice
  useEffect(() => {
    if (!running) return
    const id = setInterval(async () => {
      const body = { camera: pairing.deviceId, seq: seq.current, tables: latest.current.tables, entrance: door.current, left: pendingLeft.current }
      if (await report(body)) {
        seq.current++
        door.current = { in: 0, out: 0 }
        pendingLeft.current = {}
        setLive(l => ({ ...l, sent: Date.now() }))
      }
    }, REPORT_MS)
    return () => clearInterval(id)
  }, [running, pairing.deviceId])

  function draw(dets: { cls: string; score: number; box: Box }[]) {
    const c = overlay.current
    const v = video.current
    if (!c || !v) return
    c.width = c.clientWidth
    c.height = c.clientHeight
    const g = c.getContext('2d')!
    const W = c.width, H = c.height
    g.clearRect(0, 0, W, H)
    g.lineWidth = 2
    g.font = '14px sans-serif'
    for (const z of saved.zones) {
      g.strokeStyle = '#d9be86'
      g.strokeRect(z.x * W, z.y * H, z.w * W, z.h * H)
      g.fillStyle = '#d9be86'
      g.fillText(`${z.table} · ${latest.current.tables[z.table] ?? 0}`, z.x * W + 4, z.y * H + 16)
    }
    if (saved.door) {
      g.strokeStyle = '#4fc3f7'
      g.beginPath(); g.moveTo(saved.door.x1 * W, saved.door.y1 * H); g.lineTo(saved.door.x2 * W, saved.door.y2 * H); g.stroke()
    }
    for (const d of dets) {
      g.strokeStyle = d.cls === 'person' ? '#66bb6a' : '#ef5350'
      g.strokeRect(d.box.x * W, d.box.y * H, d.box.w * W, d.box.h * H)
    }
  }

  const point = (e: React.PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }
  }
  const finish = () => {
    if (!drag) return
    if (tool === 'door') setSaved(s => ({ ...s, door: { x1: drag.x, y1: drag.y, x2: drag.x2, y2: drag.y2 } }))
    else if (table && Math.abs(drag.x2 - drag.x) > 0.02 && Math.abs(drag.y2 - drag.y) > 0.02) {
      const z: Zone = { table, x: Math.min(drag.x, drag.x2), y: Math.min(drag.y, drag.y2), w: Math.abs(drag.x2 - drag.x), h: Math.abs(drag.y2 - drag.y) }
      setSaved(s => ({ ...s, zones: [...s.zones.filter(x => x.table !== table), z] }))
    }
    setDrag(null)
  }

  return (
    <main className="cam">
      <header>
        <h1>{t('title')} · {branch ? (lang === 'ar' ? branch.ar : branch.en) : pairing.branch.id}</h1>
        <div className="row">
          <button type="button" className="ghost" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}>{lang === 'ar' ? 'EN' : 'ع'}</button>
          <button type="button" className="ghost" onClick={onUnpair}>{t('unpair')}</button>
        </div>
      </header>
      <p className="note">{t('privacy')}</p>
      {!running && (
        <div className="row">
          {cams.length > 1 && <select value={camId} onChange={e => setCamId(e.target.value)}>{cams.map(c => <option key={c.deviceId} value={c.deviceId}>{c.label || c.deviceId.slice(0, 8)}</option>)}</select>}
          <button type="button" onClick={() => { void start() }}>{t('start')}</button>
        </div>
      )}
      {status && <p className="err">{status}</p>}
      <div className="stage"
        onPointerDown={e => { const p = point(e); setDrag({ x: p.x, y: p.y, x2: p.x, y2: p.y }) }}
        onPointerMove={e => { if (drag) { const p = point(e); setDrag({ ...drag, x2: p.x, y2: p.y }) } }}
        onPointerUp={finish}>
        <video ref={video} muted playsInline />
        <canvas ref={overlay} />
        {drag && tool === 'zone' && <i className="draft" style={{ left: `${Math.min(drag.x, drag.x2) * 100}%`, top: `${Math.min(drag.y, drag.y2) * 100}%`, width: `${Math.abs(drag.x2 - drag.x) * 100}%`, height: `${Math.abs(drag.y2 - drag.y) * 100}%` }} />}
      </div>
      <div className="row tools">
        <button type="button" className={tool === 'zone' ? '' : 'ghost'} onClick={() => setTool('zone')}>{t('drawZone')}</button>
        <select value={table} onChange={e => setTable(e.target.value)} aria-label={t('table')}>{branch?.tables.map(tb => <option key={tb.id} value={tb.id}>{t('table')} {tb.id}</option>)}</select>
        <button type="button" className={tool === 'door' ? '' : 'ghost'} onClick={() => setTool('door')}>{t('drawDoor')}</button>
        <button type="button" className="ghost" onClick={() => setSaved(s => ({ ...s, door: null }))}>{t('noDoor')}</button>
        <button type="button" className="ghost" onClick={() => setSaved({ zones: [], door: null })}>{t('clear')}</button>
      </div>
      <p className="note">{t('howZone')}</p>
      <ul className="counts">
        {saved.zones.map(z => <li key={z.table}><b>{t('table')} {z.table}</b> {live.tables[z.table] ?? 0} {t('people')}</li>)}
        {saved.door && <li><b>{t('entered')}</b> {live.inn} · <b>{t('leftDoor')}</b> {live.out}</li>}
        <li><b>{t('sent')}</b> {live.sent ? new Date(live.sent).toLocaleTimeString() : t('notSent')}</li>
      </ul>
    </main>
  )
}
