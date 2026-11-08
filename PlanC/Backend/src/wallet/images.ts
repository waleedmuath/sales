/* The wallet pass pictures (drawn by scripts/wallet-assets.mjs into "Digital Loyalty Card"), bundled into the Worker. */

import strip0x1 from '../../../Digital Loyalty Card/apple/strip-0.png'
import strip0x2 from '../../../Digital Loyalty Card/apple/strip-0@2x.png'
import strip0x3 from '../../../Digital Loyalty Card/apple/strip-0@3x.png'
import strip1x1 from '../../../Digital Loyalty Card/apple/strip-1.png'
import strip1x2 from '../../../Digital Loyalty Card/apple/strip-1@2x.png'
import strip1x3 from '../../../Digital Loyalty Card/apple/strip-1@3x.png'
import strip2x1 from '../../../Digital Loyalty Card/apple/strip-2.png'
import strip2x2 from '../../../Digital Loyalty Card/apple/strip-2@2x.png'
import strip2x3 from '../../../Digital Loyalty Card/apple/strip-2@3x.png'
import strip3x1 from '../../../Digital Loyalty Card/apple/strip-3.png'
import strip3x2 from '../../../Digital Loyalty Card/apple/strip-3@2x.png'
import strip3x3 from '../../../Digital Loyalty Card/apple/strip-3@3x.png'
import strip4x1 from '../../../Digital Loyalty Card/apple/strip-4.png'
import strip4x2 from '../../../Digital Loyalty Card/apple/strip-4@2x.png'
import strip4x3 from '../../../Digital Loyalty Card/apple/strip-4@3x.png'
import strip5x1 from '../../../Digital Loyalty Card/apple/strip-5.png'
import strip5x2 from '../../../Digital Loyalty Card/apple/strip-5@2x.png'
import strip5x3 from '../../../Digital Loyalty Card/apple/strip-5@3x.png'
import strip6x1 from '../../../Digital Loyalty Card/apple/strip-6.png'
import strip6x2 from '../../../Digital Loyalty Card/apple/strip-6@2x.png'
import strip6x3 from '../../../Digital Loyalty Card/apple/strip-6@3x.png'
import strip7x1 from '../../../Digital Loyalty Card/apple/strip-7.png'
import strip7x2 from '../../../Digital Loyalty Card/apple/strip-7@2x.png'
import strip7x3 from '../../../Digital Loyalty Card/apple/strip-7@3x.png'
import strip8x1 from '../../../Digital Loyalty Card/apple/strip-8.png'
import strip8x2 from '../../../Digital Loyalty Card/apple/strip-8@2x.png'
import strip8x3 from '../../../Digital Loyalty Card/apple/strip-8@3x.png'
import strip9x1 from '../../../Digital Loyalty Card/apple/strip-9.png'
import strip9x2 from '../../../Digital Loyalty Card/apple/strip-9@2x.png'
import strip9x3 from '../../../Digital Loyalty Card/apple/strip-9@3x.png'
import iconx1 from '../../../Digital Loyalty Card/apple/icon.png'
import iconx2 from '../../../Digital Loyalty Card/apple/icon@2x.png'
import iconx3 from '../../../Digital Loyalty Card/apple/icon@3x.png'
import logox1 from '../../../Digital Loyalty Card/apple/logo.png'
import logox2 from '../../../Digital Loyalty Card/apple/logo@2x.png'
import logox3 from '../../../Digital Loyalty Card/apple/logo@3x.png'
import googleLogo from '../../../Digital Loyalty Card/google/logo.png'

/** The pass files of a card with `stamps` stamps, by their name in the .pkpass. */
export function appleImages(stamps: number): Record<string, ArrayBuffer> {
  const strips: ArrayBuffer[][] = [
    [strip0x1, strip0x2, strip0x3],
    [strip1x1, strip1x2, strip1x3],
    [strip2x1, strip2x2, strip2x3],
    [strip3x1, strip3x2, strip3x3],
    [strip4x1, strip4x2, strip4x3],
    [strip5x1, strip5x2, strip5x3],
    [strip6x1, strip6x2, strip6x3],
    [strip7x1, strip7x2, strip7x3],
    [strip8x1, strip8x2, strip8x3],
    [strip9x1, strip9x2, strip9x3],
  ]
  const [s1, s2, s3] = strips[Math.min(9, Math.max(0, stamps))]
  return {
    'icon.png': iconx1, 'icon@2x.png': iconx2, 'icon@3x.png': iconx3,
    'logo.png': logox1, 'logo@2x.png': logox2, 'logo@3x.png': logox3,
    'strip.png': s1, 'strip@2x.png': s2, 'strip@3x.png': s3
  }
}

/** Pictures Google Wallet fetches by address: /wallet/assets/<name>. */
export function publicImage(name: string): ArrayBuffer | null {
  if (name === 'logo.png') return googleLogo
  const m = /^strip-(\d)\.png$/.exec(name)
  return m ? appleImages(Number(m[1]))['strip@3x.png'] : null
}
