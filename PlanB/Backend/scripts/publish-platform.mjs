/*
  Puts YOUR platform panel on the internet, once (run it again to publish a newer panel):

    npm run platform:publish

  It makes a small Worker and a D1 database both named "salas-platform" on your Cloudflare account,
  makes a long secret key for the panel, and saves the panel's address and key in .salas-platform.json
  in this folder (keep that file to yourself; it is not part of the code). From then on
  `npm run live:publish -- <name>` adds each new restaurant to the panel by itself, with a 14-day trial.

  The panel (its address is printed at the end): the restaurants, who is on trial, who paid until
  when, and a button to record a payment. A restaurant whose time ran out keeps working for 7 more
  days; after that ordering from guests' phones stops (the till and staff screens keep working) until
  a payment is recorded.
*/
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'

const backend = join(dirname(fileURLToPath(import.meta.url)), '..')
const root = join(backend, '..')
const W = process.env.SALAS_WRANGLER || 'npx wrangler'
const NAME = 'salas-platform'
const CONFIG = 'wrangler.platform.jsonc'
const SAVED = join(root, '.salas-platform.json')

function run(cmd, { show = false, input } = {}) {
  const r = spawnSync(cmd, { cwd: backend, shell: true, encoding: 'utf8', input, stdio: show ? 'inherit' : [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'], env: process.env })
  return { ok: r.status === 0, out: `${r.stdout ?? ''}\n${r.stderr ?? ''}` }
}
function stop(msg) { console.error(`\n✖ ${msg}\n`); process.exit(1) }
const step = msg => console.log(`\n— ${msg}`)
const ask = async q => { const rl = createInterface({ input: process.stdin, output: process.stdout }); const a = (await rl.question(q)).trim(); rl.close(); return a }

step('Cloudflare account')
let who = run(`${W} whoami`)
if (/not authenticated|wrangler login/i.test(who.out)) {
  console.log('A browser window opens: sign in to Cloudflare and press "Allow".')
  if (!run(`${W} login`, { show: true }).ok) stop('Cloudflare sign-in did not finish. Run the command again.')
  who = run(`${W} whoami`)
}
if (!who.ok) stop(`Could not read the Cloudflare account:\n${who.out}`)
const accounts = [...new Set(who.out.match(/\b[0-9a-f]{32}\b/g) ?? [])]
let account = process.env.CLOUDFLARE_ACCOUNT_ID ?? ''
if (!account && accounts.length > 1) {
  accounts.forEach((a, i) => console.log(`  ${i + 1}. ${a}`))
  account = accounts[Number(await ask('More than one account. Which number is YOURS? ')) - 1] ?? stop('No such account.')
} else if (!account) account = accounts[0] ?? ''
if (account) process.env.CLOUDFLARE_ACCOUNT_ID = account
if ((await ask('\nThe panel goes on this account (yours, not a restaurant\'s). Type yes to go on: ')).toLowerCase() !== 'yes') stop('Stopped. Nothing was changed.')

step(`Database "${NAME}"`)
let dbId = ''
const list = run(`${W} d1 list --json`)
try { dbId = (JSON.parse(list.out.slice(list.out.indexOf('['), list.out.lastIndexOf(']') + 1)) ?? []).find(d => d.name === NAME)?.uuid ?? '' } catch { /* made below */ }
if (!dbId) {
  const made = run(`${W} d1 create ${NAME} --location eeur`)
  dbId = made.out.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/)?.[0] ?? ''
  if (!dbId) stop(`Could not make the database:\n${made.out}`)
  console.log('made')
} else console.log('already there, kept as it is')

writeFileSync(join(backend, CONFIG), `// made by scripts/publish-platform.mjs: the platform panel (not a restaurant)
{
  "name": "${NAME}",${account ? `\n  "account_id": "${account}",` : ''}
  "main": "platform/index.ts",
  "compatibility_date": "2025-10-01",
  "compatibility_flags": ["nodejs_compat"],
  "d1_databases": [{ "binding": "DB", "database_name": "${NAME}", "database_id": "${dbId}", "migrations_dir": "platform/migrations" }],
  "observability": { "enabled": true }
}
`)

step('Database tables')
const mig = run(`${W} d1 migrations apply ${NAME} --remote -c ${CONFIG}`)
if (!mig.ok) stop(`Could not set up the tables:\n${mig.out}`)

step('Publishing the panel')
let d = run(`${W} deploy -c ${CONFIG}`)
if (!d.ok && /subdomain/i.test(d.out)) { run(`${W} deploy -c ${CONFIG}`, { show: true }); d = run(`${W} deploy -c ${CONFIG}`) }
const url = d.out.match(/https:\/\/[\w.-]+\.workers\.dev/)?.[0] ?? ''
if (!d.ok || !url) stop(`Publishing failed:\n${d.out}`)

// the key: made once and kept; publishing again keeps the same one
const saved = existsSync(SAVED) ? JSON.parse(readFileSync(SAVED, 'utf8')) : null
const key = saved?.key ?? randomBytes(24).toString('base64url')
if (!saved?.key) {
  step('The panel key')
  if (!run(`${W} secret put PLATFORM_KEY -c ${CONFIG}`, { input: key }).ok) stop('Could not save the panel key. Run the command again.')
}
writeFileSync(SAVED, JSON.stringify({ url, key }, null, 2) + '\n')

console.log(`
✔ Your platform panel is online:

  ${url}

  Key to sign in:  ${key}
  (also saved in .salas-platform.json in this folder: keep that file, and keep the key to yourself)

From now on, npm run live:publish -- <name> adds each restaurant here with a 14-day trial.
`)
