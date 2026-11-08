/*
  Draws the pictures of the wallet pass from the loyalty card's own design in Client (index.css, .lc-*):
  the gold card with its ten stamps (black discs with the gold bean, dashed empties with their number,
  the tenth marked free) and the emblem in the card's gold.

    npm run wallet-assets -w Backend

  writes into "Digital Loyalty Card/":
    apple/strip-<n>.png, @2x, @3x   the stamps panel with n stamps (0 to 9), under the pass's header
    apple/icon.png, @2x, @3x         the emblem, for notifications and the lock screen
    apple/logo.png, @2x, @3x         the emblem at the pass's top
    google/logo.png                  the program logo (Google shows the strips at /wallet/assets/strip-<n>.png)

  Run it again after changing the card's design or the emblem; the Backend bundles these files.
*/
import { Resvg } from '@resvg/resvg-js'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const out = join(root, 'Digital Loyalty Card')
const emblem = `data:image/png;base64,${readFileSync(join(root, 'Client', 'public', 'emblem.png')).toString('base64')}`

// the card's colours (Client/src/index.css)
const GOLD = ['#EAD8AA', '#CDAA6C', '#AE884D', '#D9BE86']
const BLACK = '#141210'
const INK38 = 'rgba(20,18,16,.38)'
const INK55 = 'rgba(20,18,16,.55)'
const GOAL = 10

const gradient = id => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="${GOLD[0]}"/><stop offset=".38" stop-color="${GOLD[1]}"/><stop offset=".66" stop-color="${GOLD[2]}"/><stop offset="1" stop-color="${GOLD[3]}"/></linearGradient>`

/** The bean of a stamp, as in Client's sprite (symbol "bean"), centred on (x, y). */
const bean = (x, y, r) => `<g transform="translate(${x} ${y}) scale(${r / 10}) rotate(-30)">
  <ellipse rx="6.6" ry="8.8" fill="${GOLD[0]}"/><path d="M0-6.6C3-2.8-3 2.8 0 6.6" fill="none" stroke="${BLACK}" stroke-width="1.7" stroke-linecap="round"/></g>`

/** The stamps panel: 375 x 144, the size of a store card's strip. Two rows of five, like the card. */
function strip(stamps, label) {
  const W = 375, H = 144, cols = 5, d = 46, gapY = 12
  const top = (H - 2 * d - gapY) / 2
  const cells = []
  for (let i = 0; i < GOAL; i++) {
    const k = i + 1
    const cx = (W / cols) * ((i % cols) + 0.5)
    const cy = top + d / 2 + Math.floor(i / cols) * (d + gapY)
    const rot = [-8, 6, -4, 9, -6, 5, -9, 4, -5, 7][i]
    if (k <= stamps) cells.push(`<g transform="rotate(${rot} ${cx} ${cy})"><circle cx="${cx}" cy="${cy}" r="${d / 2}" fill="${BLACK}"/>${bean(cx, cy, d * 0.28)}</g>`)
    else if (k === GOAL) cells.push(`<circle cx="${cx}" cy="${cy}" r="${d / 2 - 0.8}" fill="none" stroke="${BLACK}" stroke-width="1.6"/>
      <text x="${cx}" y="${cy + 3.5}" text-anchor="middle" font-family="Consolas, Menlo, monospace" font-size="10" font-weight="600" letter-spacing="1" fill="${BLACK}">${label}</text>`)
    else cells.push(`<circle cx="${cx}" cy="${cy}" r="${d / 2 - 0.75}" fill="none" stroke="${INK38}" stroke-width="1.5" stroke-dasharray="3 3"/>
      <text x="${cx}" y="${cy + 4.5}" text-anchor="middle" font-family="Consolas, Menlo, monospace" font-size="13" fill="${INK55}">${k}</text>`)
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>${gradient('g')}<mask id="w" mask-type="alpha"><image href="${emblem}" x="${W - 150}" y="40" width="170" height="178" transform="rotate(-10 ${W - 60} 120)"/></mask></defs>
  <rect width="${W}" height="${H}" fill="url(#g)"/>
  <rect width="${W}" height="${H}" fill="${BLACK}" opacity=".12" mask="url(#w)"/>
  ${cells.join('\n  ')}
</svg>`
}

/** The emblem painted in the card's gold, on the pass's black (`bg`) or on nothing. */
function mark(size, bg, pad = 0.14) {
  const inner = size * (1 - 2 * pad)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>${gradient('g')}<mask id="m" mask-type="alpha"><image href="${emblem}" x="${size * pad}" y="${size * pad}" width="${inner}" height="${inner}" preserveAspectRatio="xMidYMid meet"/></mask></defs>
  ${bg ? `<rect width="${size}" height="${size}" fill="${bg}"/>` : ''}
  <rect width="${size}" height="${size}" fill="url(#g)" mask="url(#m)"/>
</svg>`
}

function png(svg, file, scale = 1) {
  const r = new Resvg(svg, { fitTo: { mode: 'zoom', value: scale }, font: { loadSystemFonts: true } })
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, r.render().asPng())
}

const scales = [['', 1], ['@2x', 2], ['@3x', 3]]
for (let n = 0; n < GOAL; n++) {
  for (const [suffix, s] of scales) png(strip(n, 'FREE'), join(out, 'apple', `strip-${n}${suffix}.png`), s)
}
for (const [suffix, s] of scales) {
  png(mark(29, BLACK, 0.12), join(out, 'apple', `icon${suffix}.png`), s)
  png(mark(50, null, 0.04), join(out, 'apple', `logo${suffix}.png`), s)
}
png(mark(660, BLACK, 0.2), join(out, 'google', 'logo.png'))
console.log('wallet pictures written to', out)
