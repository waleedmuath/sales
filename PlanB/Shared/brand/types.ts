/*
  Who the venue is: its names, tagline, links and guest Wi-Fi default. The owner edits it in Admin
  (Settings → Brand), so one copy of the system can run any café or restaurant without touching code.
  The defaults are the demo venue the test data ships with.
*/
export interface BrandLinks {
  website: string
  review: string
  menu: string
  findUs: string
  instagram: string
  facebook: string
  x: string
  youtube: string
}

export interface Brand {
  /** full name, e.g. «بن معروف» / "Marouf Coffee" */
  nameAr: string
  nameEn: string
  /** short name used in sentences, e.g. «في معروف» */
  shortAr: string
  shortEn: string
  taglineAr: string
  taglineEn: string
  /** shown under the emblem; empty hides it */
  domain: string
  links: BrandLinks
  /** false when the venue has no guest Wi-Fi: the guest's page shows no Wi-Fi card and Admin hides its fields */
  wifi: boolean
  wifiSsid: string
  wifiPassword: string
  /** 'hotel': tables are rooms, guests may charge to the room, and Staff has a reception screen */
  kind: 'cafe' | 'hotel'
  /** the accent colour, '#RRGGBB'; '' keeps the built-in gold */
  accent: string
  /** the uploaded logo, '/media/<file>'; '' keeps the built-in emblem. A PNG with a clear background works best */
  logo: string
  /** the picture at the top of the guest's page, '/media/<file>'; '' keeps the built-in film */
  hero: string
  /** the venue's own film at the top of the guest's page, '/media/<file>.mp4'; '' shows the picture (or the built-in film) */
  heroVideo: string
  /** the colour of the guest's profile and loyalty card, '#RRGGBB'; '' follows the accent */
  cardColor: string
  /** how the card is painted: a shaded gradient, one flat colour, or a dark card with the colour as its writing */
  cardStyle: CardStyle
  /** the ornament drawn faintly on the card, the top panel and the page */
  pattern: Pattern
  /** how round the corners are */
  corners: Corners
  /** the typeface of every screen; 'system' loads nothing from outside */
  font: FontId
  /** the look a guest gets before choosing one themselves */
  mode: Mode
  /** the page background takes a faint tint of the accent */
  tint: boolean
  /** the offer line on the loyalty card and wallet pass, e.g. «كل عاشر مشروب علينا»; '' keeps the built-in line */
  loyaltyAr: string
  loyaltyEn: string
}

export const PATTERNS = ['none', 'mosaic', 'arabesque', 'stars', 'waves', 'dots', 'lattice'] as const
export type Pattern = (typeof PATTERNS)[number]
export const CORNERS = ['soft', 'round', 'sharp'] as const
export type Corners = (typeof CORNERS)[number]
export const FONTS = ['system', 'kufi', 'cairo', 'tajawal', 'amiri', 'plex'] as const
export type FontId = (typeof FONTS)[number]
export const MODES = ['auto', 'light', 'dark'] as const
export type Mode = (typeof MODES)[number]
export const CARD_STYLES = ['gradient', 'solid', 'dark'] as const
export type CardStyle = (typeof CARD_STYLES)[number]

export const DEFAULT_BRAND: Brand = {
  nameAr: 'بن معروف',
  nameEn: 'Marouf Coffee',
  shortAr: 'معروف',
  shortEn: 'Marouf',
  taglineAr: 'قهوة فاخرة، مخبوزات وشوكولاتة',
  taglineEn: 'Premium coffee, bakery and chocolate',
  domain: 'maroufcoffee.com',
  links: {
    website: 'https://maroufcoffee.com/',
    review: 'https://www.google.com/maps/search/?api=1&query=Marouf%20Coffee',
    menu: 'https://maroufcoffee.com/menu-cafe/',
    findUs: 'https://maroufcoffee.com/find-us/',
    instagram: 'https://www.instagram.com/maroufcoffeeofficial/',
    facebook: 'https://www.facebook.com/MaroufCoffee',
    x: 'https://twitter.com/maroufcoffee',
    youtube: 'https://www.youtube.com/@MaroufOfficial'
  },
  wifiSsid: 'Marouf Coffee - Guest',
  wifiPassword: 'marouf@free',
  wifi: true,
  kind: 'cafe',
  accent: '',
  logo: '',
  hero: '',
  heroVideo: '',
  cardColor: '',
  cardStyle: 'gradient',
  pattern: 'none',
  corners: 'soft',
  font: 'system',
  mode: 'auto',
  tint: false,
  loyaltyAr: '',
  loyaltyEn: ''
}

const LINK_KEYS = Object.keys(DEFAULT_BRAND.links) as (keyof BrandLinks)[]
const TEXT_KEYS = ['nameAr', 'nameEn', 'shortAr', 'shortEn', 'taglineAr', 'taglineEn', 'domain', 'wifiSsid', 'wifiPassword', 'loyaltyAr', 'loyaltyEn'] as const

/** An owner's edit, cleaned: texts trimmed and capped, links only http(s) or empty. Unknown fields dropped. */
export function sanitizeBrand(input: unknown, base: Brand = DEFAULT_BRAND): Brand {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const out: Brand = { ...base, links: { ...base.links } }
  for (const k of TEXT_KEYS) {
    const v = src[k]
    if (typeof v === 'string') {
      const s = v.trim().slice(0, k.startsWith('tagline') || k.startsWith('loyalty') ? 120 : 60)
      // names cannot be empty; the rest may be
      if (s || !k.startsWith('name')) out[k] = s
    }
  }
  if (src.kind === 'cafe' || src.kind === 'hotel') out.kind = src.kind
  if (typeof src.accent === 'string') { const a = src.accent.trim(); if (a === '' || /^#[0-9a-f]{6}$/i.test(a)) out.accent = a }
  for (const k of ['logo', 'hero'] as const) {
    const v = src[k]
    // only files this system stored itself
    if (typeof v === 'string' && (v === '' || /^\/media\/[\w.-]+$/.test(v))) out[k] = v
  }
  if (typeof src.heroVideo === 'string' && (src.heroVideo === '' || /^\/media\/[\w.-]+\.(mp4|webm|mov)$/i.test(src.heroVideo))) out.heroVideo = src.heroVideo
  if (typeof src.cardColor === 'string') { const a = src.cardColor.trim(); if (a === '' || /^#[0-9a-f]{6}$/i.test(a)) out.cardColor = a }
  const oneOf = <T extends string>(list: readonly T[], v: unknown): T | null => (list as readonly unknown[]).includes(v) ? (v as T) : null
  out.cardStyle = oneOf(CARD_STYLES, src.cardStyle) ?? out.cardStyle
  out.pattern = oneOf(PATTERNS, src.pattern) ?? out.pattern
  out.corners = oneOf(CORNERS, src.corners) ?? out.corners
  out.font = oneOf(FONTS, src.font) ?? out.font
  out.mode = oneOf(MODES, src.mode) ?? out.mode
  if (typeof src.tint === 'boolean') out.tint = src.tint
  if (typeof src.wifi === 'boolean') out.wifi = src.wifi
  const links = (src.links && typeof src.links === 'object' ? src.links : {}) as Record<string, unknown>
  for (const k of LINK_KEYS) {
    const v = links[k]
    if (typeof v === 'string') {
      const s = v.trim().slice(0, 300)
      if (s === '' || /^https?:\/\//i.test(s)) out.links[k] = s
    }
  }
  return out
}

/** Fills {brand}, {short}, {tagline} and {domain} in a sentence for the given language. */
export function brandText(text: string, b: Brand, lang: 'ar' | 'en'): string {
  return text
    .replace(/\{brand\}/g, lang === 'ar' ? b.nameAr : b.nameEn)
    .replace(/\{short\}/g, lang === 'ar' ? b.shortAr : b.shortEn)
    .replace(/\{tagline\}/g, lang === 'ar' ? b.taglineAr : b.taglineEn)
    .replace(/\{domain\}/g, b.domain)
}

/** True when the venue is no longer the demo one, so its name is written out instead of the demo wordmark picture. */
export const customBrand = (b: Brand) => !!b.logo || b.nameEn !== DEFAULT_BRAND.nameEn || b.nameAr !== DEFAULT_BRAND.nameAr

/** The letter that stands for a venue with no logo yet: the first of its short Arabic name (past "ال"), else of its English one. */
export function brandInitial(b: Brand): string {
  const ar = (b.shortAr || b.nameAr).trim().replace(/^ال(?=\S{2})/, '')
  const en = (b.shortEn || b.nameEn).trim()
  return [...(ar || en || '•')][0].toUpperCase()
}

/** That letter as a picture (SVG), in the venue's accent: what /media/emblem.png serves until a logo is uploaded. */
export function initialEmblem(b: Brand): string {
  const fill = /^#[0-9a-f]{6}$/i.test(b.accent) ? b.accent : '#B38D52'
  const ch = brandInitial(b).replace(/[<>&"']/g, '')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="352" height="368" viewBox="0 0 176 184"><text x="88" y="96" text-anchor="middle" dominant-baseline="central" font-family="Tahoma,'Segoe UI',Arial,sans-serif" font-weight="700" font-size="128" fill="${fill}">${ch}</text></svg>`
}
