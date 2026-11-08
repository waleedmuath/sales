import { LOSABLE } from '@shared/cameras/types.ts'

/*
  What the camera makes of each frame's detections, with no picture kept: people per table zone,
  people crossing the door line, and objects left in a zone that has had nobody in it for a while.
  Coordinates are fractions of the frame (0 to 1), so zones survive a change of camera resolution.
*/

export interface Box { x: number; y: number; w: number; h: number }
export interface Zone extends Box { table: string }
/** The door line, from (x1, y1) to (x2, y2). Crossing it towards its left side (seen from 1 to 2) counts as coming in. */
export interface Door { x1: number; y1: number; x2: number; y2: number }
export interface Detection { cls: string; score: number; box: Box }

const inside = (z: Box, x: number, y: number) => x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h
const side = (d: Door, x: number, y: number) => Math.sign((d.x2 - d.x1) * (y - d.y1) - (d.y2 - d.y1) * (x - d.x1))

/** A person followed from frame to frame by the nearest centre, so a crossing is counted once. */
interface Track { id: number; x: number; y: number; side: number; seen: number }

/** How long a zone must be empty before what is on it counts as left behind. */
export const LEFT_AFTER_MS = 90_000
/** An object must be seen this many times in a row on an empty table before it is reported. */
const LEFT_HITS = 3

export class Counter {
  private tracks: Track[] = []
  private nextId = 1
  private emptySince = new Map<string, number>()
  private hadPeople = new Set<string>()
  private leftHits = new Map<string, number>()
  inCount = 0
  outCount = 0

  /** Takes one frame's detections. Returns people per zone, and what each long-empty zone has on it. */
  update(dets: Detection[], zones: Zone[], door: Door | null, now: number): { tables: Record<string, number>; left: Record<string, string[]> } {
    const people = dets.filter(d => d.cls === 'person' && d.score >= 0.5)
    const tables: Record<string, number> = {}
    const left: Record<string, string[]> = {}
    for (const z of zones) {
      const n = people.filter(p => inside(z, p.box.x + p.box.w / 2, p.box.y + p.box.h * 0.75)).length
      tables[z.table] = (tables[z.table] ?? 0) + n
    }
    for (const z of zones) {
      const n = tables[z.table]
      if (n > 0) { this.hadPeople.add(z.table); this.emptySince.delete(z.table); this.leftHits.delete(z.table); continue }
      if (!this.emptySince.has(z.table)) this.emptySince.set(z.table, now)
      // only a table that had guests and has been empty long enough: an empty table from the start has nothing "left"
      if (!this.hadPeople.has(z.table) || now - this.emptySince.get(z.table)! < LEFT_AFTER_MS) continue
      const things = [...new Set(dets.filter(d => d.score >= 0.45 && (LOSABLE as readonly string[]).includes(d.cls) && inside(z, d.box.x + d.box.w / 2, d.box.y + d.box.h / 2)).map(d => d.cls))]
      if (!things.length) { this.leftHits.delete(z.table); this.hadPeople.delete(z.table); continue }
      const hits = (this.leftHits.get(z.table) ?? 0) + 1
      this.leftHits.set(z.table, hits)
      if (hits >= LEFT_HITS) {
        left[z.table] = things
        // reported once; the next guests at the table start it again
        this.hadPeople.delete(z.table)
        this.leftHits.delete(z.table)
      }
    }
    if (door) this.door(people, door, now)
    return { tables, left }
  }

  private door(people: Detection[], door: Door, now: number) {
    const centres = people.map(p => ({ x: p.box.x + p.box.w / 2, y: p.box.y + p.box.h / 2 }))
    const used = new Set<number>()
    for (const c of centres) {
      let best: Track | null = null
      let bestD = 0.15
      for (const t of this.tracks) {
        if (used.has(t.id)) continue
        const d = Math.hypot(t.x - c.x, t.y - c.y)
        if (d < bestD) { best = t; bestD = d }
      }
      const s = side(door, c.x, c.y)
      if (best) {
        used.add(best.id)
        if (s && best.side && s !== best.side) { if (s > 0) this.inCount++; else this.outCount++ }
        best.x = c.x; best.y = c.y; best.seen = now
        if (s) best.side = s
      } else {
        const t = { id: this.nextId++, x: c.x, y: c.y, side: s, seen: now }
        this.tracks.push(t)
        used.add(t.id)
      }
    }
    this.tracks = this.tracks.filter(t => now - t.seen < 4000)
  }

  /** People who crossed the door since the last call. */
  takeDoor(): { in: number; out: number } {
    const r = { in: this.inCount, out: this.outCount }
    this.inCount = 0
    this.outCount = 0
    return r
  }
}
