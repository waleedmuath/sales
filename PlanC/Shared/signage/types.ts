/** What a screen can show. */
export type ContentKind = 'video' | 'image' | 'text' | 'orders' | 'menu'
export const CONTENT_KINDS: readonly ContentKind[] = ['video', 'image', 'text', 'orders', 'menu']

/** One thing the café can put on a screen. The library holds many; playlists point at them. */
export interface Content {
  id: string
  kind: ContentKind
  title: string
  /** video and image: a file this system serves (`/media/...`) or a web address */
  src?: string
  /** text: the message, with line breaks kept */
  text?: string
  /** menu: which menu category to show */
  category?: string
  /** how long it stays up in a playlist; for a video, its length */
  seconds: number
}

/** One line of a playlist: a piece of content, how many times in a row, and when of the day. */
export interface Entry {
  id: string
  contentId: string
  /** plays this many times in a row before the next line (1 to 20) */
  repeat: number
  /** overrides the content's own length */
  seconds?: number
  /** only plays from this hour (0-23) up to, not including, `to`; a window past midnight is fine (22 to 2) */
  from?: number
  to?: number
}

/** A physical screen: where it hangs on the plan and what it plays. */
export interface Screen {
  /** the number painted on the plan and in the list, also the player's address: #/screen/<id> */
  id: number
  name: string
  /** centre on the plan, in percent */
  x: number
  y: number
  /** width on the plan, in percent (the height follows 16:9) */
  w: number
  enabled: boolean
  entries: Entry[]
  /** when the playlist's first line began; the loop is measured from here, so every device shows the same moment */
  anchor: number
}

export interface SignageConfig { contents: Content[]; screens: Screen[] }

/** What the relay sends: the config, its revision, and the server's clock. */
export interface SignageState extends SignageConfig {
  rev: number
  now: number
  /** while the server's clock is before this, every player shows its number in large type */
  identifyUntil: number
}

export const MAX_SCREENS = 20
export const MAX_ENTRIES = 40
export const MAX_CONTENTS = 100
