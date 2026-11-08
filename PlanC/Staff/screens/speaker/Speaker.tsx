import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { tracksOf } from '@shared/audio/logic.ts'
import type { AudioState, Track } from '@shared/audio/types.ts'
import { sendEvent } from '../../shared/api'
import { usePolled } from '../../shared/usePolled'
import './speaker.css'

const REPORT_MS = 20_000
/** A track that cannot play is skipped after this long, so one dead link does not silence the café. */
const SKIP_MS = 3000

function shuffled<T>(list: readonly T[]): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * What the device wired to a zone's speakers runs: `#/speaker/<zone>`. It asks the Backend what its zone
 * should be doing (playlist, play or pause, volume, next) and does exactly that, and tells the Backend
 * what it is playing so the control page can show it. Browsers refuse sound until someone taps the page
 * once, so a fresh device shows one big button.
 */
export function Speaker({ n }: { n: number }) {
  const { data } = usePolled<AudioState>('api/audio', 2000)
  const el = useRef<HTMLAudioElement>(null)
  const [blocked, setBlocked] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const [queue, setQueue] = useState<Track[]>([])
  const [index, setIndex] = useState(0)
  // goes up when the queue must start again from the top (restart, or a newly chosen playlist)
  const [round, setRound] = useState(0)

  const zone = data?.zones.find(z => z.id === n)
  const live = data?.live[String(n)]
  const playlist = data?.playlists.find(p => p.id === live?.playlistId)
  const tracks = useMemo(() => (data ? tracksOf(data, live?.playlistId ?? null) : []), [data, live?.playlistId])
  const sig = `${live?.playlistId ?? ''}|${playlist?.shuffle ? 1 : 0}|${tracks.map(x => `${x.id}@${x.src}`).join(',')}`
  const wanted = !!zone?.enabled && !!live?.playing && tracks.length > 0

  const latest = useRef({ tracks, shuffle: !!playlist?.shuffle, playing: wanted, volume: live?.volume ?? 0 })
  const currentId = useRef<string | null>(null)
  const fresh = useRef(true)
  const queueLen = useRef(0)
  const seen = useRef<number | null>(null)
  useEffect(() => { latest.current = { tracks, shuffle: !!playlist?.shuffle, playing: wanted, volume: live?.volume ?? 0 } })
  useEffect(() => { queueLen.current = queue.length }, [queue])

  // the queue follows the playlist: an edit keeps the song that is playing, a restart goes to the top
  useEffect(() => {
    const { tracks: list, shuffle } = latest.current
    const q = shuffle ? shuffled(list) : list
    const at = fresh.current ? -1 : q.findIndex(x => x.id === currentId.current)
    fresh.current = false
    setQueue(q)
    setIndex(at >= 0 ? at : 0)
  }, [sig, round])

  const cmd = live?.cmd
  useEffect(() => {
    if (!cmd) return
    // the first answer only tells where the counter is, so a reload does not replay an old command
    if (seen.current === null) { seen.current = cmd.n; return }
    if (cmd.n === seen.current) return
    seen.current = cmd.n
    const len = queueLen.current
    if (cmd.type === 'next' && len) setIndex(i => (i + 1) % len)
    else if (cmd.type === 'prev' && len) setIndex(i => (i - 1 + len) % len)
    else if (cmd.type === 'restart') { fresh.current = true; setRound(r => r + 1) }
  }, [cmd])

  const track = queue[index] ?? null
  useEffect(() => { currentId.current = track?.id ?? null }, [track])

  const play = useCallback(async () => {
    const a = el.current
    if (!a?.src) return
    try {
      await a.play()
      setBlocked(false)
    } catch (e) {
      // NotAllowedError: nobody has tapped the page yet. AbortError: the track changed under us, which is fine.
      if (e instanceof DOMException && e.name === 'NotAllowedError') setBlocked(true)
    }
  }, [])

  const next = useCallback(() => {
    const len = queueLen.current
    if (len) setIndex(i => (i + 1) % len)
  }, [])

  const trackKey = track ? `${track.id}|${track.src}|${round}` : ''
  useEffect(() => {
    const a = el.current
    if (!a) return
    setFailed(null)
    if (!track) { a.pause(); a.removeAttribute('src'); a.load(); return }
    a.src = track.src
    // one song on repeat has no "next" to move to, so the element loops it
    a.loop = queue.length === 1 && track.kind === 'file'
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackKey])

  useEffect(() => {
    const a = el.current
    if (!a) return
    if (wanted && track && !failed) void play()
    else a.pause()
  }, [wanted, trackKey, failed, track, play])

  useEffect(() => { if (el.current) el.current.volume = Math.min(1, Math.max(0, (live?.volume ?? 0) / 100)) }, [live?.volume])

  useEffect(() => {
    if (!failed || queue.length < 2) return
    const id = setTimeout(next, SKIP_MS)
    return () => clearTimeout(id)
  }, [failed, queue.length, next])

  // report what this zone is doing, now and every 20 seconds, so the control page can say the player is alive
  const report = useRef({ zone: n, trackId: null as string | null, playing: false, error: '' })
  const playing = wanted && !blocked && !failed
  const send = useCallback(() => { void sendEvent('audio.report', report.current) }, [])
  useEffect(() => {
    report.current = { zone: n, trackId: track?.id ?? null, playing, error: failed ?? '' }
    send()
  }, [n, track, playing, failed, send])
  useEffect(() => {
    const id = setInterval(send, REPORT_MS)
    return () => clearInterval(id)
  }, [send])

  // a tablet that goes to sleep stops the music
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    const hold = () => { navigator.wakeLock?.request('screen').then(l => { lock = l }).catch(() => {}) }
    hold()
    const again = () => { if (document.visibilityState === 'visible') hold() }
    document.addEventListener('visibilitychange', again)
    return () => { document.removeEventListener('visibilitychange', again); void lock?.release() }
  }, [])

  const audio = <audio ref={el} preload="auto" onEnded={next} onError={() => setFailed('track')} />

  if (!data) return <div className="speaker">{audio}</div>
  if (!zone) return <div className="speaker">{audio}<p className="sk-note">Zone {n} is not set up · المنطقة {n} غير معرّفة</p></div>

  return (
    <div className="speaker">
      {audio}
      <span className="sk-no">{n}</span>
      <h1 className="sk-name">{zone.name}</h1>
      <p className={`sk-now${failed ? ' bad' : ''}`} role="status">
        {failed ? 'تعذّر تشغيل المقطع · Could not play this track' : !zone.enabled ? 'المنطقة مطفأة · Zone is off' : track && live?.playing ? track.title : live?.playlistId ? 'متوقف · Paused' : 'لا قائمة تشغيل · No playlist'}
      </p>
      <div className="sk-vol" aria-hidden="true"><i style={{ width: `${live?.volume ?? 0}%` }} /></div>
      {blocked && <button type="button" className="sk-tap" onClick={() => { void play() }}>اضغط لتفعيل الصوت · Tap to enable sound</button>}
    </div>
  )
}
