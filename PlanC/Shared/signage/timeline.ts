import type { Content, Entry, Screen } from './types.ts'

/** One play of one playlist line, with the length it gets on screen. */
export interface Slot {
  entry: Entry
  content: Content
  seconds: number
  /** which repeat of the line this is, from 0 */
  round: number
}

export const entrySeconds = (e: Entry, c: Content) => Math.max(1, Math.round(e.seconds ?? c.seconds))

/** Whether the line plays at this hour. A window that runs past midnight (22 to 2) counts. */
export function inWindow(e: Entry, hour: number): boolean {
  if (e.from === undefined || e.to === undefined || e.from === e.to) return true
  return e.from < e.to ? hour >= e.from && hour < e.to : hour >= e.from || hour < e.to
}

/** The plays that make up one loop at this hour: lines whose window is open, each repeated. */
export function slotsAt(screen: Pick<Screen, 'entries'>, contents: readonly Content[], hour: number): Slot[] {
  const byId = new Map(contents.map(c => [c.id, c]))
  const slots: Slot[] = []
  for (const entry of screen.entries) {
    const content = byId.get(entry.contentId)
    if (!content || !inWindow(entry, hour)) continue
    const seconds = entrySeconds(entry, content)
    for (let round = 0; round < entry.repeat; round++) slots.push({ entry, content, seconds, round })
  }
  return slots
}

export interface Playing {
  slot: Slot
  /** seconds into this play */
  elapsed: number
  /** seconds in the whole loop at this hour */
  cycle: number
  /** which pass of the loop this is; with `slot` it names one play, so a repeated video restarts */
  pass: number
  /** position of the slot in the loop */
  index: number
}

/**
 * What the screen shows at `now`. It depends only on the playlist, the anchor and the clock, so the
 * control page, the real screen and a second screen with the same playlist all agree without talking.
 */
export function nowPlaying(screen: Pick<Screen, 'entries' | 'anchor'>, contents: readonly Content[], now: number, hourOf: (ts: number) => number = ts => new Date(ts).getHours()): Playing | null {
  const slots = slotsAt(screen, contents, hourOf(now))
  const cycle = slots.reduce((s, x) => s + x.seconds, 0)
  if (!cycle) return null
  const t = Math.max(0, (now - screen.anchor) / 1000)
  const pass = Math.floor(t / cycle)
  let pos = t - pass * cycle
  for (let index = 0; index < slots.length; index++) {
    if (pos < slots[index].seconds) return { slot: slots[index], elapsed: pos, cycle, pass, index }
    pos -= slots[index].seconds
  }
  return null
}

/** The anchor that makes the next play start right now. */
export function skippedAnchor(screen: Pick<Screen, 'entries' | 'anchor'>, contents: readonly Content[], now: number, hourOf?: (ts: number) => number): number {
  const p = nowPlaying(screen, contents, now, hourOf)
  return p ? screen.anchor - Math.ceil((p.slot.seconds - p.elapsed) * 1000) : screen.anchor
}
