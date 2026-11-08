import { CONTENT_KINDS, MAX_CONTENTS, MAX_ENTRIES, MAX_SCREENS, type Content, type ContentKind, type Entry, type Screen, type SignageConfig } from './types.ts'

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const num = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}
const whole = (v: unknown, min: number, max: number, fallback: number) => Math.round(num(v, min, max, fallback))

/** A file this system serves, or a web address. Anything else (javascript:, data:, paths up the tree) is refused. */
export function safeSrc(v: unknown): string {
  const s = text(v, 400)
  if (/^\/media\/[\w.-]+$/.test(s) && !s.includes('..')) return s
  return /^https?:\/\/\S+$/i.test(s) ? s : ''
}

function parseContent(raw: unknown): Content | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const id = text(r.id, 40)
  const kind = r.kind as ContentKind
  if (!id || !CONTENT_KINDS.includes(kind)) return null
  const src = safeSrc(r.src)
  if ((kind === 'video' || kind === 'image') && !src) return null
  const content: Content = { id, kind, title: text(r.title, 80) || id, seconds: whole(r.seconds, 1, 3600, 10) }
  if (src && (kind === 'video' || kind === 'image')) content.src = src
  if (kind === 'text') content.text = text(r.text, 400)
  if (kind === 'menu') content.category = text(r.category, 20)
  return content
}

function parseEntry(raw: unknown, known: ReadonlySet<string>): Entry | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const id = text(r.id, 40)
  const contentId = text(r.contentId, 40)
  if (!id || !known.has(contentId)) return null
  const entry: Entry = { id, contentId, repeat: whole(r.repeat, 1, 20, 1) }
  if (r.seconds !== undefined && r.seconds !== null) entry.seconds = whole(r.seconds, 1, 3600, 10)
  if (r.from !== undefined && r.to !== undefined && r.from !== null && r.to !== null) {
    entry.from = whole(r.from, 0, 23, 0)
    entry.to = whole(r.to, 0, 24, 24) % 24
  }
  return entry
}

/** Validates a whole config sent by the control page. Returns null if it is not a config at all. */
export function parseConfig(raw: unknown): SignageConfig | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (!Array.isArray(r.contents) || !Array.isArray(r.screens)) return null

  const contents: Content[] = []
  const seen = new Set<string>()
  for (const c of r.contents.slice(0, MAX_CONTENTS)) {
    const parsed = parseContent(c)
    if (parsed && !seen.has(parsed.id)) { seen.add(parsed.id); contents.push(parsed) }
  }

  const screens: Screen[] = []
  const ids = new Set<number>()
  for (const s of r.screens.slice(0, MAX_SCREENS)) {
    if (!s || typeof s !== 'object') continue
    const x = s as Record<string, unknown>
    const id = whole(x.id, 1, 99, 0)
    if (!id || ids.has(id)) continue
    ids.add(id)
    const entryIds = new Set<string>()
    const entries: Entry[] = []
    for (const e of (Array.isArray(x.entries) ? x.entries : []).slice(0, MAX_ENTRIES)) {
      const parsed = parseEntry(e, seen)
      if (parsed && !entryIds.has(parsed.id)) { entryIds.add(parsed.id); entries.push(parsed) }
    }
    screens.push({
      id, name: text(x.name, 40) || `#${id}`, x: num(x.x, 0, 100, 50), y: num(x.y, 0, 100, 50), w: num(x.w, 8, 40, 20),
      enabled: x.enabled !== false, entries, anchor: num(x.anchor, 0, 8.64e15, Date.now())
    })
  }
  screens.sort((a, b) => a.id - b.id)
  return { contents, screens }
}
