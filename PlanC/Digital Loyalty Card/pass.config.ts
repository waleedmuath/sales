/* Settings of the loyalty card in Apple Wallet and Google Wallet: one place for its look and its limits.
   The Backend reads this file when it builds a pass; the picture script (Backend/scripts/wallet-assets.mjs)
   draws the images in the same colours. Texts that depend on the member's language are in Backend/src/wallet/words.ts. */

export const PASS = {
  /** the café's name on the pass */
  brand: { ar: 'معروف كوفي', en: 'Marouf Coffee' },
  /** the card's colours: black back, gold type, as the card in Client */
  colors: { background: '#141210', foreground: '#EAD8AA', label: '#CDAA6C' },
  /** the barcode: Code 128 carrying the member's code */
  barcode: { format: 'PKBarcodeFormatCode128', encoding: 'iso-8859-1' },
  /** nearby notification: Apple shows the pass on the lock screen within this many metres of a branch (up to 10 branches) */
  nearby: { maxDistance: 150, maxBranches: 10 },
  /** the owner's messages and stamps show as a notification on the pass */
  notifications: { onStamp: true, onOrderReady: true, onOwnerMessage: true }
} as const

/** '#RRGGBB' as the 'rgb(r, g, b)' Apple wants */
export function rgb(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
}
