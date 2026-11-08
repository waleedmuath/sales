/** One song or stream the café can play. A `stream` is a web address that never ends (an internet radio). */
export interface Track {
  id: string
  title: string
  /** a file this system serves (`/media/...`) or a web address */
  src: string
  kind: 'file' | 'stream'
}

/** An ordered list of tracks. A zone plays one playlist, round and round. */
export interface Playlist {
  id: string
  name: string
  trackIds: string[]
  shuffle: boolean
}

/** A place with speakers: the hall, the terrace. Its player is `#/speaker/<id>` on the device wired to those speakers. */
export interface Zone {
  id: number
  name: string
  enabled: boolean
}

export interface AudioConfig { tracks: Track[]; playlists: Playlist[]; zones: Zone[] }

/** What a zone is doing right now. The control page changes it; the zone's player obeys it. */
export interface ZoneLive {
  playing: boolean
  /** 0 to 100 */
  volume: number
  playlistId: string | null
  /** a one-off command for the player: `n` goes up with every command, so the player acts once per number */
  cmd: { type: 'next' | 'prev' | 'restart' | null; n: number }
}

export type AudioLive = Record<string, ZoneLive>

/** What a zone's player says it is doing, for the control page. */
export interface ZoneStatus { zone: number; trackId: string | null; playing: boolean; ts: number; error?: string }

/** What the relay sends. */
export interface AudioState extends AudioConfig {
  rev: number
  now: number
  live: AudioLive
  status: ZoneStatus[]
}

/** The commands the control page can give. `zone` is a zone number, or `all`. */
export type ControlAction = 'play' | 'pause' | 'toggle' | 'next' | 'prev' | 'restart' | 'volume' | 'playlist'
export const CONTROL_ACTIONS: readonly ControlAction[] = ['play', 'pause', 'toggle', 'next', 'prev', 'restart', 'volume', 'playlist']

export const MAX_ZONES = 12
export const MAX_TRACKS = 200
export const MAX_PLAYLISTS = 30
export const DEFAULT_VOLUME = 40
/** A player reports every 20 seconds; a zone silent for this long is shown offline. */
export const ZONE_ONLINE_MS = 60_000
