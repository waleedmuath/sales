import type { Brand, FontId, Pattern } from './types.ts'
import { customBrand } from './types.ts'

/*
  The venue's look, made from what the owner picked in Admin → Appearance: the accent colour (the
  system's "gold"), the card's colour and style, an ornament, the corners, the typeface, the logo and
  the film or picture at the top of the guest's page. Every app calls applyTheme() with the brand it
  got from the Backend; with nothing picked the built-in look stays exactly as it was.
*/

export const ACCENT_PRESETS: { id: string; ar: string; en: string; hex: string }[] = [
  { id: 'gold', ar: 'ذهبي', en: 'Gold', hex: '' },
  { id: 'madaba', ar: 'أزرق مادبا', en: 'Madaba blue', hex: '#1F5F8B' },
  { id: 'ochre', ar: 'مغرة', en: 'Ochre', hex: '#B8641F' },
  { id: 'olive', ar: 'زيتوني', en: 'Olive', hex: '#5E7A2E' },
  { id: 'berry', ar: 'توتي', en: 'Berry', hex: '#A2304F' },
  { id: 'teal', ar: 'فيروزي', en: 'Teal', hex: '#12807A' },
  { id: 'plum', ar: 'برقوقي', en: 'Plum', hex: '#6B3FA0' }
]

export const PATTERN_NAMES: Record<Pattern, [string, string]> = {
  none: ['بدون', 'None'], mosaic: ['فسيفساء', 'Mosaic'], arabesque: ['نجمة عربية', 'Arabesque'], stars: ['نجوم', 'Stars'],
  waves: ['أمواج', 'Waves'], dots: ['نقاط', 'Dots'], lattice: ['مشربية', 'Lattice']
}

/** Typefaces: the family, and the Google Fonts request that loads it ('' for the device's own fonts). */
export const FONT_INFO: Record<FontId, { ar: string; en: string; family: string; load: string }> = {
  system: { ar: 'خط الجهاز', en: 'Device font', family: '', load: '' },
  kufi: { ar: 'ريم كوفي', en: 'Reem Kufi', family: 'Reem Kufi', load: 'Reem+Kufi:wght@400;500;600;700' },
  cairo: { ar: 'القاهرة', en: 'Cairo', family: 'Cairo', load: 'Cairo:wght@400;500;600;700;800' },
  tajawal: { ar: 'تجوّل', en: 'Tajawal', family: 'Tajawal', load: 'Tajawal:wght@400;500;700;800' },
  amiri: { ar: 'أميري', en: 'Amiri', family: 'Amiri', load: 'Amiri:wght@400;700' },
  plex: { ar: 'بلكس عربي', en: 'IBM Plex Arabic', family: 'IBM Plex Sans Arabic', load: 'IBM+Plex+Sans+Arabic:wght@400;500;600;700' }
}

type Look = Pick<Brand, 'accent' | 'cardColor' | 'cardStyle' | 'pattern' | 'corners' | 'font' | 'mode' | 'tint'>
/** Whole looks the owner can start from with one tap, then change any part of. */
export const THEME_PRESETS: { id: string; ar: string; en: string; look: Look }[] = [
  { id: 'classic', ar: 'ذهبي كلاسيكي', en: 'Classic gold', look: { accent: '', cardColor: '', cardStyle: 'gradient', pattern: 'none', corners: 'soft', font: 'system', mode: 'auto', tint: false } },
  { id: 'madaba', ar: 'فسيفساء مادبا', en: 'Madaba mosaic', look: { accent: '#1F5F8B', cardColor: '#B8641F', cardStyle: 'gradient', pattern: 'mosaic', corners: 'soft', font: 'kufi', mode: 'light', tint: true } },
  { id: 'olive', ar: 'زيتون بلدي', en: 'Olive grove', look: { accent: '#5E7A2E', cardColor: '', cardStyle: 'gradient', pattern: 'arabesque', corners: 'round', font: 'tajawal', mode: 'light', tint: true } },
  { id: 'night', ar: 'ليل وذهب', en: 'Night and gold', look: { accent: '#C9A24B', cardColor: '#C9A24B', cardStyle: 'dark', pattern: 'stars', corners: 'soft', font: 'cairo', mode: 'dark', tint: false } },
  { id: 'rose', ar: 'وردي ناعم', en: 'Soft rose', look: { accent: '#A2304F', cardColor: '#E8B4BF', cardStyle: 'solid', pattern: 'dots', corners: 'round', font: 'tajawal', mode: 'light', tint: true } },
  { id: 'sea', ar: 'بحري', en: 'Seaside', look: { accent: '#12807A', cardColor: '#0E3B4F', cardStyle: 'gradient', pattern: 'waves', corners: 'round', font: 'cairo', mode: 'auto', tint: false } },
  { id: 'heritage', ar: 'تراثي', en: 'Heritage', look: { accent: '#8A3B1E', cardColor: '#2B2118', cardStyle: 'gradient', pattern: 'lattice', corners: 'sharp', font: 'amiri', mode: 'light', tint: true } }
]

export const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)

type RGB = [number, number, number]
const rgb = (hex: string): RGB => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] }
const hex = (c: RGB) => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const WHITE: RGB = [255, 255, 255]
const BLACK: RGB = [0, 0, 0]
const INK = '#141210', CREAM = '#FBF7EF', GOLD = '#B38D52'
/** relative luminance, 0 (black) to 1 (white) */
const lum = (c: RGB) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]) }

/** The accent's family of shades, for the light and the dark look. */
export function accentShades(accent: string) {
  const a = rgb(accent)
  // the dark look wants a slightly lighter accent so it stays readable on near-black
  const d = lum(a) < 0.25 ? mix(a, WHITE, 0.28) : a
  const on = (c: RGB) => (lum(c) > 0.5 ? INK : '#FFFFFF')
  return {
    light: { gold: hex(a), hi: hex(mix(a, WHITE, 0.16)), lo: hex(mix(a, BLACK, 0.14)), ink: hex(mix(a, BLACK, 0.28)), soft: hex(mix(a, WHITE, 0.86)), on: on(a), bg: hex(mix(a, WHITE, 0.93)) },
    dark: { gold: hex(d), hi: hex(mix(d, WHITE, 0.14)), lo: hex(mix(d, BLACK, 0.16)), ink: hex(mix(d, WHITE, 0.34)), soft: hex(mix(d, [28, 26, 23], 0.82)), on: on(d), bg: hex(mix(d, [14, 13, 11], 0.94)) }
  }
}

/**
 * The guest's card: four stops of its gradient, the ink written on it, and what is written on that
 * ink where it is used as a ground (the back of the card, small badges). The ink always contrasts
 * with the first stop, which is also the writing colour on ink grounds.
 */
export function cardShades(color: string, style: Brand['cardStyle']) {
  const c = rgb(color)
  if (style === 'dark') return { stops: ['#2A2622', '#1C1916', '#141210', '#231F1B'], ink: hex(mix(c, WHITE, lum(c) < 0.3 ? 0.55 : 0.25)), onInk: INK }
  const dark = lum(c) < 0.18
  const stops = style === 'solid' ? [c, c, c, c]
    : dark ? [mix(c, WHITE, 0.2), mix(c, WHITE, 0.06), mix(c, BLACK, 0.22), mix(c, WHITE, 0.1)]
      : [mix(c, WHITE, 0.6), mix(c, WHITE, 0.3), mix(c, WHITE, 0.06), mix(c, WHITE, 0.4)]
  return { stops: stops.map(hex), ink: dark ? CREAM : INK, onInk: dark ? hex(mix(c, BLACK, 0.3)) : CREAM }
}

/** One tile of an ornament as an SVG picture in `color`; '' for none. */
export function patternUrl(p: Pattern, color: string, opacity: number): string {
  if (p === 'mosaic') opacity *= 0.55 // filled tiles read much stronger than the line ornaments
  const s = `stroke="${color}" stroke-opacity="${opacity}" fill="none" stroke-width="1.2"`
  const f = (k = 1) => `fill="${color}" fill-opacity="${(opacity * k).toFixed(3)}"`
  let w = 0, h = 0, body = ''
  switch (p) {
    case 'mosaic': {
      // little stone squares, every third one stronger, like a floor of tesserae
      w = h = 32
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) body += `<rect x="${x * 8 + 1}" y="${y * 8 + 1}" width="6" height="6" rx="1" ${f((x + y) % 3 === 0 ? 1.5 : (x * 3 + y) % 4 === 1 ? 0.45 : 0.9)}/>`
      break
    }
    case 'arabesque':
      // the eight-pointed star: two squares, one turned, with a small one at each corner so the tiles join
      w = h = 56
      body = `<g ${s}><path d="M14 14h28v28h-28z"/><path d="M14 14h28v28h-28z" transform="rotate(45 28 28)"/><circle cx="28" cy="28" r="5"/>` +
        [[0, 0], [56, 0], [0, 56], [56, 56]].map(([x, y]) => `<path d="M${x - 6} ${y - 6}h12v12h-12z" transform="rotate(45 ${x} ${y})"/>`).join('') + '</g>'
      break
    case 'stars':
      w = h = 48
      body = `<path d="M12 4l1.8 6.2L20 12l-6.2 1.8L12 20l-1.8-6.2L4 12l6.2-1.8z" ${f(1.3)}/><path d="M36 28l1.2 4.3 4.3 1.2-4.3 1.2L36 39l-1.2-4.3-4.3-1.2 4.3-1.2z" ${f()}/><circle cx="38" cy="10" r="1.1" ${f()}/><circle cx="10" cy="38" r="1.1" ${f()}/>`
      break
    case 'waves':
      w = 60; h = 22
      body = `<g ${s}><path d="M0 7q15-9 30 0t30 0"/><path d="M0 18q15-9 30 0t30 0" stroke-opacity="${(opacity * 0.55).toFixed(3)}"/></g>`
      break
    case 'dots':
      w = h = 20
      body = `<circle cx="5" cy="5" r="1.7" ${f(1.2)}/><circle cx="15" cy="15" r="1.7" ${f(0.7)}/>`
      break
    case 'lattice':
      // a carved wooden screen: a diagonal grid with a ring at each crossing
      w = h = 34
      body = `<g ${s}><path d="M0 0l34 34M34 0L0 34"/><circle cx="17" cy="17" r="5.5"/><circle cx="0" cy="0" r="5.5"/><circle cx="34" cy="0" r="5.5"/><circle cx="0" cy="34" r="5.5"/><circle cx="34" cy="34" r="5.5"/></g>`
      break
    default:
      return ''
  }
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)}")`
}

const CORNER_VARS: Record<Brand['corners'], string> = {
  soft: '',
  round: '--r-group:26px;--r-card:28px;--r-tile:20px;--r-btn:22px;--r-sheet:32px;--r-ctl:18px;',
  sharp: '--r-group:6px;--r-card:8px;--r-tile:4px;--r-btn:6px;--r-sheet:10px;--r-ctl:5px;'
}

/**
 * The CSS that repaints an app in the venue's look; '' when the owner kept the built-in one.
 * `bodyFont` false keeps the app's own typeface for running text and offers the venue's as --f-brand
 * for headings: the staff screens and the owner's console are dense, and must stay easy to read.
 */
export function themeCss(b: Brand, bodyFont = true): string {
  let root = '', light = '', dark = ''
  const accent = isHex(b.accent) ? b.accent : ''
  if (accent) {
    const s = accentShades(accent)
    const vars = (v: typeof s.light) => `--gold:${v.gold};--gold-hi:${v.hi};--gold-lo:${v.lo};--gold-ink:${v.ink};--gold-soft:${v.soft};--on-gold:${v.on};`
    light += vars(s.light); dark += vars(s.dark)
    // the menu page is always light: its writing and its tab take a deep shade of the accent
    root += `--menu-ink:${hex(mix(rgb(accent), BLACK, lum(rgb(accent)) > 0.2 ? 0.72 : 0.45))};`
  }
  if (b.tint) { const s = accentShades(accent || GOLD); light += `--bg:${s.light.bg};`; dark += `--bg:${s.dark.bg};` }
  // the card follows its own colour, else the accent; untouched when neither was picked and the style is the usual one
  const cardBase = isHex(b.cardColor) ? b.cardColor : accent
  let cardInk = INK
  if (cardBase || b.cardStyle !== 'gradient') {
    const c = cardShades(cardBase || '#CDAA6C', b.cardStyle)
    cardInk = c.ink
    root += `--brand-gold-1:${c.stops[0]};--brand-gold-2:${c.stops[1]};--brand-gold-3:${c.stops[2]};--brand-gold-4:${c.stops[3]};--brand-black:${c.ink};--brand-cream:${c.onInk};` +
      `--brand-ink-08:${c.ink}14;--brand-ink-12:${c.ink}1F;--brand-ink-15:${c.ink}26;--brand-ink-38:${c.ink}61;--brand-ink-55:${c.ink}8C;--brand-ink-75:${c.ink}BF;--brand-chip:${c.ink === INK ? 'rgba(255,255,255,.36)' : 'rgba(255,255,255,.12)'};`
  }
  if (b.pattern !== 'none') {
    root += `--pat-card:${patternUrl(b.pattern, cardInk, 0.2)};--pat-hero:${patternUrl(b.pattern, '#FFFFFF', 0.24)};`
    light += `--pat-page:${patternUrl(b.pattern, accent || GOLD, 0.085)};`
    dark += `--pat-page:${patternUrl(b.pattern, accent ? accentShades(accent).dark.gold : '#C49E62', 0.055)};`
  }
  root += CORNER_VARS[b.corners]
  const fam = FONT_INFO[b.font]?.family
  if (fam) {
    const stack = `"${fam}",-apple-system,BlinkMacSystemFont,"Segoe UI",Tahoma,sans-serif`
    root += `--f-brand:${stack};` + (bodyFont ? `--f-menu:${stack};--f-sans:${stack};--f-display:${stack};--f-round:${stack};--f-ar:${stack};` : '')
  }
  if (!root && !light && !dark) return ''
  // html[lang] in the selector: the Arabic page sets its own font variables one step more specifically than :root
  return `:root:root,html:root[lang]{${light}${root}}` +
    (dark ? `@media (prefers-color-scheme:dark){:root:root:not([data-theme="light"]){${dark}}}:root:root[data-theme="dark"]{${dark}}` : '')
}

export { customBrand }

/** Paints the page: colours, card, ornament, corners, typeface, and `no-wm` on <html> when the name should be text. Safe to call again. */
export function applyTheme(b: Brand, doc: Document = document, bodyFont = true) {
  let el = doc.getElementById('venue-theme') as HTMLStyleElement | null
  if (!el) { el = doc.createElement('style'); el.id = 'venue-theme'; doc.head.appendChild(el) }
  const css = themeCss(b, bodyFont)
  if (el.textContent !== css) el.textContent = css
  const load = FONT_INFO[b.font]?.load ?? ''
  let link = doc.getElementById('venue-font') as HTMLLinkElement | null
  const href = load ? `https://fonts.googleapis.com/css2?family=${load}&display=swap` : ''
  if (href) {
    if (!link) { link = doc.createElement('link'); link.id = 'venue-font'; link.rel = 'stylesheet'; doc.head.appendChild(link) }
    if (link.getAttribute('href') !== href) link.setAttribute('href', href)
  } else link?.remove()
  const root = doc.documentElement
  root.classList.toggle('no-wm', customBrand(b))
  root.classList.toggle('no-logo', customBrand(b) && !b.logo) // its emblem is then its initial, drawn by the Backend
  root.classList.toggle('own-hero', !!b.hero || !!b.heroVideo)
  root.classList.toggle('has-pattern', b.pattern !== 'none')
}
