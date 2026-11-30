/* The wallet pass pictures, drawn by scripts/wallet-assets.mjs into "Digital Loyalty Card". */
import { zlibSync } from 'fflate'
import { customBrand, type Brand } from '../../../Shared/brand/types.ts'
import { PASS } from '../../../Digital Loyalty Card/pass.config.ts'
import type { Env } from '../env.ts'
import { getSettings } from '../lib/settings.ts'

/*
  The pass pictures ("Digital Loyalty Card/apple" and "/google") are not bundled into the Worker: about
  4 MB of PNGs would push it past the 3 MB size of Cloudflare's free plan. `npm run build` copies them
  into the static files at /wallet-art/, and they are read from there when a pass is made.

  Those pictures are the demo venue's (its emblem and gold stamps). A venue of its own (customBrand)
  gets its own pass instead: the logo the owner uploaded in Admin → Appearance (kept as a PNG, which is
  all Apple and Google take), the card colour it chose, and no gold stamps panel; the stamps still show
  as a number on the pass. With no logo uploaded yet, the icon is a square of the venue's colour.
*/
const read = async (env: Env, path: string): Promise<ArrayBuffer | null> => {
  const r = await env.ASSETS.fetch(new Request(`https://assets.invalid/wallet-art/${path}`))
  return r.ok ? r.arrayBuffer() : null
}

const HEX = /^#[0-9a-f]{6}$/i
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47]

/** The colours of the pass: the demo venue's black and gold, or the card colour the owner chose. */
export function passColors(b: Brand): { background: string; foreground: string; label: string } {
  if (!customBrand(b)) return { ...PASS.colors }
  const colour = HEX.test(b.cardColor) ? b.cardColor : HEX.test(b.accent) ? b.accent : PASS.colors.label
  if (b.cardStyle === 'dark') return { background: '#141210', foreground: colour, label: colour }
  const ink = luminance(colour) > 0.45 ? '#141210' : '#FFFFFF'
  return { background: colour, foreground: ink, label: ink }
}

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16)
  const ch = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * ch((n >> 16) & 255) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255)
}

/** The owner's uploaded logo, when it is a PNG. */
async function ownLogo(env: Env, b: Brand): Promise<ArrayBuffer | null> {
  const key = b.logo.replace('/media/', '')
  if (!key) return null
  const obj = await env.MEDIA.get(key)
  if (!obj) return null
  const data = await obj.arrayBuffer()
  const head = new Uint8Array(data, 0, Math.min(4, data.byteLength))
  return PNG_MAGIC.every((v, i) => head[i] === v) ? data : null
}

/* ---------- a one-colour PNG, for the icon of a venue with no logo yet ---------- */

const CRC = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 }
  return t
})()
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  const v = new DataView(out.buffer)
  v.setUint32(0, data.length)
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i)
  out.set(data, 8)
  v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}

export function solidPng(size: number, hex: string): ArrayBuffer {
  const n = parseInt((HEX.test(hex) ? hex : PASS.colors.label).slice(1), 16)
  const row = new Uint8Array(1 + size * 3)
  for (let x = 0; x < size; x++) row.set([(n >> 16) & 255, (n >> 8) & 255, n & 255], 1 + x * 3)
  const raw = new Uint8Array(row.length * size)
  for (let y = 0; y < size; y++) raw.set(row, y * row.length)
  const ihdr = new Uint8Array(13)
  const v = new DataView(ihdr.buffer)
  v.setUint32(0, size); v.setUint32(4, size); ihdr[8] = 8; ihdr[9] = 2 // 8-bit RGB
  const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlibSync(raw)), chunk('IEND', new Uint8Array())]
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0))
  let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out.buffer
}

/** The pass files of a card with `stamps` stamps, by their name in the .pkpass. */
export async function appleImages(env: Env, stamps: number): Promise<Record<string, ArrayBuffer>> {
  const brand = (await getSettings(env)).brand
  if (customBrand(brand)) {
    const logo = await ownLogo(env, brand)
    const icon = logo ?? solidPng(87, passColors(brand).background === '#141210' ? passColors(brand).foreground : passColors(brand).background)
    return {
      'icon.png': icon, 'icon@2x.png': icon, 'icon@3x.png': icon,
      ...(logo ? { 'logo.png': logo, 'logo@2x.png': logo, 'logo@3x.png': logo } : {})
    }
  }
  const n = Math.min(9, Math.max(0, stamps))
  const names: Record<string, string> = {
    'icon.png': 'icon.png', 'icon@2x.png': 'icon@2x.png', 'icon@3x.png': 'icon@3x.png',
    'logo.png': 'logo.png', 'logo@2x.png': 'logo@2x.png', 'logo@3x.png': 'logo@3x.png',
    'strip.png': `strip-${n}.png`, 'strip@2x.png': `strip-${n}@2x.png`, 'strip@3x.png': `strip-${n}@3x.png`
  }
  const out: Record<string, ArrayBuffer> = {}
  await Promise.all(Object.entries(names).map(async ([inPass, file]) => {
    const data = await read(env, `apple/${file}`)
    if (!data) throw new Error(`wallet picture missing: apple/${file} (run npm run build)`)
    out[inPass] = data
  }))
  return out
}

/** Pictures Google Wallet fetches by address: /wallet/assets/<name>. */
export async function publicImage(env: Env, name: string): Promise<ArrayBuffer | null> {
  const brand = (await getSettings(env)).brand
  if (customBrand(brand)) {
    if (name !== 'logo.png') return null
    return (await ownLogo(env, brand)) ?? solidPng(660, passColors(brand).background === '#141210' ? passColors(brand).foreground : passColors(brand).background)
  }
  if (name === 'logo.png') return read(env, 'google/logo.png')
  const m = /^strip-(\d)\.png$/.exec(name)
  return m ? read(env, `apple/strip-${m[1]}@3x.png`) : null
}

