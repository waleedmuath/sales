/*
  ALMARSAM: the same as publish-demo.mjs, for Almarsam Art & Coffee (Madaba): its own Worker, database
  and storage named "almarsam", Almarsam's menu, brand, team and tables, and the table-link check on.
    npm run almarsam:publish -- --yes      (--yes: no question about the account; --reseed: data again)

  Puts a TEST copy of Salas on the internet, on your own Cloudflare account, with one command
  (from the folder that holds package.json):

    npm run demo:publish              first time, and after each change
    npm run demo:publish -- --reseed  the same, and puts the test data back (menu, branch, staff)

  It makes (or reuses) a Worker, a D1 database and an R2 bucket all named "salas-demo", writes their
  settings to Backend/wrangler.demo.jsonc (Backend/wrangler.jsonc is not touched), fills the new
  database with the test data, builds the apps and publishes them. At the end it prints the links.

  This copy runs in DEVELOPMENT mode, the same as `npm run dev`: the owner console, the staff screens
  and the test sign-in code 123456 open without a real SMS. Anyone who has the link can do the same,
  so it is for trying things only: keep the link to yourself and put no real customers in it.
*/
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'

const backend = join(dirname(fileURLToPath(import.meta.url)), '..')
const root = join(backend, '..')
const NAME = 'almarsam'
const DB = NAME
const BUCKET = `${NAME}-media`
const CONFIG = 'wrangler.almarsam.jsonc'
const W = process.env.SALAS_WRANGLER || 'npx wrangler' // a stand-in can be given for testing this script
const reseed = process.argv.includes('--reseed')

/** Runs a command. `show` lets it talk to you (logins, questions); otherwise its output is returned. */
function run(cmd, { show = false, cwd = backend } = {}) {
  const r = spawnSync(cmd, { cwd, shell: true, encoding: 'utf8', stdio: show ? 'inherit' : ['ignore', 'pipe', 'pipe'], env: process.env })
  return { ok: r.status === 0, out: `${r.stdout ?? ''}\n${r.stderr ?? ''}` }
}
function stop(msg) {
  console.error(`\n✖ ${msg}\n`)
  process.exit(1)
}
const step = msg => console.log(`\n— ${msg}`)
const ask = async q => {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const a = (await rl.question(q)).trim()
  rl.close()
  return a
}

// 1. your Cloudflare account
step('Cloudflare account')
let who = run(`${W} whoami`)
if (!who.ok || /not authenticated|You are not logged in/i.test(who.out)) {
  console.log('A browser window opens: sign in to Cloudflare and press "Allow".')
  if (!run(`${W} login`, { show: true }).ok) stop('Cloudflare sign-in did not finish. Run the command again.')
  who = run(`${W} whoami`)
}
if (!who.ok) stop(`Could not read the Cloudflare account:\n${who.out}`)
const email = (who.out.match(/[\w.+-]+@[\w-]+\.[\w.-]+/)?.[0] ?? '(unknown)').replace(/\.$/, '')
const accounts = [...new Set(who.out.match(/\b[0-9a-f]{32}\b/g) ?? [])]
console.log(`Signed in as: ${email}`)
let account = process.env.CLOUDFLARE_ACCOUNT_ID ?? ''
if (!account && accounts.length > 1) {
  accounts.forEach((a, i) => console.log(`  ${i + 1}. ${a}`))
  const n = Number(await ask('More than one account. Which number is YOURS? '))
  account = accounts[n - 1] ?? stop('No such account.')
} else if (!account) account = accounts[0] ?? ''
if (account) process.env.CLOUDFLARE_ACCOUNT_ID = account
const yes = process.argv.includes('--yes') ? 'yes' : await ask('\nThis must be YOUR account, not Waleed\'s. Type yes to go on: ')
if (yes.toLowerCase() !== 'yes') stop('Stopped. Nothing was changed.')

// 2. the database
step(`Database "${DB}"`)
let dbId = ''
let fresh = false
const list = run(`${W} d1 list --json`)
try { dbId = (JSON.parse(list.out.slice(list.out.indexOf('['), list.out.lastIndexOf(']') + 1)) ?? []).find(d => d.name === DB)?.uuid ?? '' } catch { /* not JSON: make it */ }
if (!dbId) {
  const made = run(`${W} d1 create ${DB} --location eeur`)
  dbId = made.out.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/)?.[0] ?? ''
  if (!dbId) stop(`Could not make the database:\n${made.out}`)
  fresh = true
  console.log('made')
} else console.log('already there, kept as it is')

// 3. the storage for pictures, videos and 3D models
step(`Storage "${BUCKET}"`)
const buckets = run(`${W} r2 bucket list`)
if (!buckets.out.includes(BUCKET)) {
  const made = run(`${W} r2 bucket create ${BUCKET}`)
  if (!made.ok && !/already exists/i.test(made.out)) {
    if (/enable R2|10042|R2 is not enabled|purchase/i.test(made.out)) {
      stop('R2 storage is not switched on for this account yet.\n' +
        '  Open https://dash.cloudflare.com, choose "R2 Object Storage" on the left and press the button to start (free plan).\n' +
        '  Cloudflare may ask for a card; the free plan does not charge it.\n' +
        '  Then run this command again.')
    }
    stop(`Could not make the storage:\n${made.out}`)
  }
  console.log('made')
} else console.log('already there')

// 4. the settings for this copy, beside the real ones (which stay as they are)
const writeConfig = url => {
  let s = readFileSync(join(backend, 'wrangler.jsonc'), 'utf8')
  const swap = (re, to) => { if (!re.test(s)) stop(`wrangler.jsonc has changed shape (${re}); this script needs updating.`); s = s.replace(re, to) }
  swap(/"name":\s*"[^"]*"/, `"name": "${NAME}"${account ? `,\n  "account_id": "${account}"` : ''}`)
  swap(/"database_name":\s*"[^"]*",\s*"database_id":\s*"[^"]*"/, `"database_name": "${DB}", "database_id": "${dbId}"`)
  swap(/"bucket_name":\s*"[^"]*"/, `"bucket_name": "${BUCKET}"`)
  swap(/"PUBLIC_URL":\s*"[^"]*"/, `"PUBLIC_URL": "${url}"`)
  swap(/"ENVIRONMENT":\s*"[^"]*"/, '"ENVIRONMENT": "development"')
  swap(/"SMS_PROVIDER":\s*"[^"]*"/, '"SMS_PROVIDER": "console"')
  swap(/"OWNER_PHONES":\s*"[^"]*"/, '"OWNER_PHONES": "+962790000001", "DEV_OTP": "123456", "TABLE_CHECK": "on"')
  writeFileSync(join(backend, CONFIG), `// made by scripts/publish-demo.mjs for the TEST copy "${NAME}"; the real settings are in wrangler.jsonc\n${s}`)
}
const cfgPath = join(backend, CONFIG)
const oldUrl = existsSync(cfgPath) ? readFileSync(cfgPath, 'utf8').match(/"PUBLIC_URL":\s*"(https:[^"]*)"/)?.[1] ?? '' : ''
writeConfig(oldUrl || 'https://example.invalid')

// 5. the tables, then the test data (only into a new database, or when asked)
step('Database tables')
const mig = run(`${W} d1 migrations apply ${DB} --remote -c ${CONFIG}`)
if (!mig.ok) stop(`Could not set up the tables:\n${mig.out}`)
console.log('ready')
if (fresh || reseed) {
  step('Almarsam data (menu, branch, team, tables)')
  const file = join(backend, 'dev', 'almarsam-seed.sql')
  const put = run(`${W} d1 execute ${DB} --remote -c ${CONFIG} --file "${file}"`)
  if (!put.ok) stop(`Could not add the test data:\n${put.out}`)
  console.log('added')
}

// 5a. pairings by section (coffee → sweets, food → cold drinks) into the menu already there, keeping the owner's edits:
// a section the owner has not paired yet gets Almarsam's pairing, and the old item-by-item pairings are dropped.
// The same for descriptions by kind (dev/almarsam-desc.json): only sections and items the owner has not described yet.
if (!fresh && !reseed) {
  step('Menu pairings and descriptions by section')
  const PAIRS = { signature: ['sweets'], hot: ['sweets'], cold: ['sweets'], food: ['cold'] }
  const cur = run(`${W} d1 execute ${DB} --remote -c ${CONFIG} --json --command "SELECT data, rev FROM menu WHERE id = 1"`)
  let row = null
  try { const j = JSON.parse(cur.out.slice(cur.out.indexOf('['))); row = j[0]?.results?.[0] ?? null } catch { /* read below */ }
  if (!cur.ok || !row) console.log('could not read the menu; pairings left as they are')
  else {
    const menu = JSON.parse(row.data)
    const ids = new Set(menu.categories.map(c => c.id))
    let changed = false
    const DESC = JSON.parse(readFileSync(join(backend, 'dev', 'almarsam-desc.json'), 'utf8'))
    for (const c of menu.categories) {
      for (const it of c.items) if (it.goesWith) { delete it.goesWith; changed = true }
      for (const it of c.items) if (it.model3d) { delete it.model3d; changed = true }
      const want = (PAIRS[c.id] ?? []).filter(g => ids.has(g))
      if (!c.goesWith && want.length) { c.goesWith = want; changed = true }
      const d = DESC[c.id]
      if (d && !c.descGroups) {
        c.descGroups = d.descGroups
        for (const it of c.items) if (!it.parts && d.parts[it.id]) it.parts = d.parts[it.id]
        changed = true
      }
    }
    if (!changed) console.log('already set')
    else {
      const file = join(backend, 'dev', 'almarsam-pairs.sql')
      writeFileSync(file, `UPDATE menu SET data = '${JSON.stringify(menu).replace(/'/g, "''")}', rev = ${Date.now()} WHERE id = 1;\n`)
      const put = run(`${W} d1 execute ${DB} --remote -c ${CONFIG} --file "${file}"`)
      if (!put.ok) stop(`Could not save the pairings:\n${put.out}`)
      console.log('saved')
    }
  }
}

// 5b. Almarsam's logo and cover picture, in the storage the brand points at
step('Logo and cover picture')
for (const [f, type] of [['almarsam-emblem.png', 'image/png'], ['almarsam-hero.jpg', 'image/jpeg']]) {
  const r = run(`${W} r2 object put ${BUCKET}/${f} --file "${join(backend, 'dev', 'almarsam-media', f)}" --content-type ${type} --remote -c ${CONFIG}`)
  if (!r.ok) stop(`Could not upload ${f}:\n${r.out}`)
}
console.log('uploaded')

// 6. the apps
step('Building the apps (a minute or two)')
process.env.VITE_DEMO = '1' // the test build: screens start signed in with the test accounts
// Almarsam's own colours from the first frame, before the brand arrives from the server
process.env.VITE_BOOT_BRAND = readFileSync(join(backend, 'dev', 'almarsam-brand.json'), 'utf8')
// start from an empty folder, so files of an earlier build (a test build among them) are never published
rmSync(join(backend, 'dist', 'public'), { recursive: true, force: true })
if (!run('npm run build', { show: true, cwd: root }).ok) stop('The build failed (see above).')

// 7. publish; the first time Cloudflare may ask you to pick your workers.dev name
step('Publishing')
const deploy = () => {
  const r = run(`${W} deploy -c ${CONFIG}`)
  return { ...r, url: r.out.match(/https:\/\/[\w.-]+\.workers\.dev/)?.[0] ?? '' }
}
let d = deploy()
if (!d.ok && /subdomain/i.test(d.out)) {
  console.log('Cloudflare needs a name for your workers.dev address. Answer its question:')
  run(`${W} deploy -c ${CONFIG}`, { show: true })
  d = deploy()
}
if (!d.ok || !d.url) stop(`Publishing failed:\n${d.out}`)
if (d.url !== oldUrl) {
  writeConfig(d.url)
  d = deploy()
  if (!d.ok) stop(`Publishing failed:\n${d.out}`)
}

const keys = run(`${W} d1 execute ${DB} --remote -c ${CONFIG} --json --command "SELECT id, link_key FROM branch_tables WHERE branch_id = 'test' AND id = '05'"`)
const k5 = keys.out.match(/"link_key":\s*"([0-9a-f]+)"/)?.[1] ?? ''
console.log(`
✔ Almarsam Salas (test copy) is online:

  Guest, table 05:   ${d.url}/?b=test&t=05${k5 ? `&k=${k5}` : ''}
  Owner console:     ${d.url}/admin/
  Staff screens:     ${d.url}/staff/
  Cashier:           ${d.url}/staff/#/cashier
  Kitchen:           ${d.url}/staff/#/kitchen
  Waiter:            ${d.url}/staff/#/waiter

Open them on your phone; this computer can now be switched off.
Test copy: anyone with the link can open the owner console. Keep it to yourself.
`)
