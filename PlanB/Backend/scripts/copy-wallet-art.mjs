/*
  Part of `npm run build`: copies the wallet pass pictures ("Digital Loyalty Card/apple" and "/google")
  into the Worker's static files at /wallet-art/, where src/wallet/images.ts reads them. Kept out of
  the Worker itself so it stays under the 3 MB of Cloudflare's free plan.
*/
import { cpSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const backend = join(dirname(fileURLToPath(import.meta.url)), '..')
const from = join(backend, '..', 'Digital Loyalty Card')
const to = join(backend, 'dist', 'public', 'wallet-art')
mkdirSync(to, { recursive: true })
for (const d of ['apple', 'google']) cpSync(join(from, d), join(to, d), { recursive: true, filter: f => !/\.(md|ts)$/.test(f) })
console.log('wallet pictures copied to dist/public/wallet-art/')
