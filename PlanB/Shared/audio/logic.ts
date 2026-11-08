import { CONTROL_ACTIONS, DEFAULT_VOLUME, MAX_PLAYLISTS, MAX_TRACKS, MAX_ZONES, type AudioConfig, type AudioLive, type ControlAction, type Playlist, type Track, type Zone, type ZoneLive } from './types.ts'

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const whole = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.round(Math.min(max, Math.max(min, n))) : fallback
}

/** A file this system serves, or a web address. Anything else (javascript:, data:, paths up the tree) is refused. */
export function safeSrc(v: unknown): string {
  const s = text(v, 400)
  if (/^\/media\/[\w.-]+$/.test(s) && !s.includes('..')) return s
  return /^https?:\/\/\S+$/i.test(s) ? s : ''
}

/** A new branch starts with one zone and an empty library; the music itself is the café's to choose. */
export const defaultAudio = (): AudioConfig => ({ tracks: [], playlists: [], zones: [{ id: 1, name: 'الصالة', enabled: true }] })

export const freshLive = (): ZoneLive => ({ playing: false, volume: DEFAULT_VOLUME, playlistId: null, cmd: { type: null, n: 0 } })

/** Validates a whole config sent by the control page. Returns null if it is not a config at all. */
export function parseAudio(raw: unknown): AudioConfig | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (!Array.isArray(r.tracks) || !Array.isArray(r.playlists) || !Array.isArray(r.zones)) return null

  const tracks: Track[] = []
  const trackIds = new Set<string>()
  for (const t of r.tracks.slice(0, MAX_TRACKS)) {
    if (!t || typeof t !== 'object') continue
    const x = t as Record<string, unknown>
    const id = text(x.id, 40)
    const src = safeSrc(x.src)
    if (!id || !src || trackIds.has(id)) continue
    trackIds.add(id)
    tracks.push({ id, title: text(x.title, 80) || id, src, kind: x.kind === 'stream' ? 'stream' : 'file' })
  }

  const playlists: Playlist[] = []
  const listIds = new Set<string>()
  for (const p of r.playlists.slice(0, MAX_PLAYLISTS)) {
    if (!p || typeof p !== 'object') continue
    const x = p as Record<string, unknown>
    const id = text(x.id, 40)
    if (!id || listIds.has(id)) continue
    listIds.add(id)
    const ids = (Array.isArray(x.trackIds) ? x.trackIds : []).filter((t): t is string => typeof t === 'string' && trackIds.has(t)).slice(0, MAX_TRACKS)
    playlists.push({ id, name: text(x.name, 60) || id, trackIds: ids, shuffle: x.shuffle === true })
  }

  const zones: Zone[] = []
  const zoneIds = new Set<number>()
  for (const z of r.zones.slice(0, MAX_ZONES)) {
    if (!z || typeof z !== 'object') continue
    const x = z as Record<string, unknown>
    const id = whole(x.id, 1, 99, 0)
    if (!id || zoneIds.has(id)) continue
    zoneIds.add(id)
    zones.push({ id, name: text(x.name, 40) || `#${id}`, enabled: x.enabled !== false })
  }
  zones.sort((a, b) => a.id - b.id)
  return { tracks, playlists, zones }
}

/** The live state of exactly the zones the config has: a new zone starts silent, a removed one is forgotten, a deleted playlist is let go. */
export function reconcileLive(config: AudioConfig, saved: unknown): AudioLive {
  const src = saved && typeof saved === 'object' ? (saved as Record<string, unknown>) : {}
  const lists = new Set(config.playlists.map(p => p.id))
  const out: AudioLive = {}
  for (const z of config.zones) {
    const x = src[String(z.id)] && typeof src[String(z.id)] === 'object' ? (src[String(z.id)] as Record<string, unknown>) : {}
    const cmd = x.cmd && typeof x.cmd === 'object' ? (x.cmd as Record<string, unknown>) : {}
    const list = typeof x.playlistId === 'string' && lists.has(x.playlistId) ? x.playlistId : null
    out[String(z.id)] = {
      playing: x.playing === true && !!list,
      volume: whole(x.volume, 0, 100, DEFAULT_VOLUME),
      playlistId: list,
      cmd: { type: cmd.type === 'next' || cmd.type === 'prev' || cmd.type === 'restart' ? cmd.type : null, n: whole(cmd.n, 0, 1e9, 0) }
    }
  }
  return out
}

export interface Control { zone: number | 'all'; action: ControlAction; value?: number; playlistId?: string }

export function parseControl(raw: Record<string, unknown>): Control | null {
  const action = CONTROL_ACTIONS.find(a => a === raw.action)
  if (!action) return null
  const zone = raw.zone === 'all' ? 'all' : whole(raw.zone, 1, 99, 0)
  if (!zone) return null
  if (action === 'volume') return typeof raw.value === 'number' || typeof raw.value === 'string' ? { zone, action, value: whole(raw.value, 0, 100, DEFAULT_VOLUME) } : null
  if (action === 'playlist') return { zone, action, playlistId: text(raw.playlistId, 40) }
  return { zone, action }
}

/** Applies one command to the live state. A zone with no playlist cannot be played. `all` reaches only the zones that are switched on. */
export function applyControl(config: AudioConfig, live: AudioLive, c: Control): AudioLive {
  const lists = new Set(config.playlists.map(p => p.id))
  const targets = config.zones.filter(z => (c.zone === 'all' ? z.enabled : z.id === c.zone))
  const next: AudioLive = { ...live }
  for (const z of targets) {
    const cur = next[String(z.id)] ?? freshLive()
    const cmd = (type: 'next' | 'prev' | 'restart') => ({ type, n: cur.cmd.n + 1 })
    switch (c.action) {
      case 'play': next[String(z.id)] = { ...cur, playing: !!cur.playlistId }; break
      case 'pause': next[String(z.id)] = { ...cur, playing: false }; break
      case 'toggle': next[String(z.id)] = { ...cur, playing: cur.playing ? false : !!cur.playlistId }; break
      case 'next': case 'prev': case 'restart': next[String(z.id)] = { ...cur, cmd: cmd(c.action) }; break
      case 'volume': next[String(z.id)] = { ...cur, volume: c.value ?? cur.volume }; break
      case 'playlist': {
        const id = c.playlistId && lists.has(c.playlistId) ? c.playlistId : null
        // choosing a playlist starts it from the top; choosing none stops the zone
        next[String(z.id)] = { ...cur, playlistId: id, playing: !!id, cmd: cmd('restart') }
        break
      }
    }
  }
  return next
}

/** The tracks of a playlist, in order, skipping any that were deleted from the library. */
export function tracksOf(config: AudioConfig, playlistId: string | null): Track[] {
  const list = config.playlists.find(p => p.id === playlistId)
  if (!list) return []
  const byId = new Map(config.tracks.map(t => [t.id, t]))
  return list.trackIds.flatMap(id => byId.get(id) ?? [])
}
