/* The wallet pass pictures, drawn by scripts/wallet-assets.mjs into "Digital Loyalty Card". */
import type { Env } from '../env.ts'

/*
  The pass pictures ("Digital Loyalty Card/apple" and "/google") are not bundled into the Worker: about
  4 MB of PNGs would push it past the 3 MB size of Cloudflare's free plan. `npm run build` copies them
  into the static files at /wallet-art/, and they are read from there when a pass is made.
*/
const read = async (env: Env, path: string): Promise<ArrayBuffer | null> => {
  const r = await env.ASSETS.fetch(new Request(`https://assets.invalid/wallet-art/${path}`))
  return r.ok ? r.arrayBuffer() : null
}

/** The pass files of a card with `stamps` stamps, by their name in the .pkpass. */
export async function appleImages(env: Env, stamps: number): Promise<Record<string, ArrayBuffer>> {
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
  if (name === 'logo.png') return read(env, 'google/logo.png')
  const m = /^strip-(\d)\.png$/.exec(name)
  return m ? read(env, `apple/strip-${m[1]}@3x.png`) : null
}
