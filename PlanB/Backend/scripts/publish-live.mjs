/*
  Puts ONE REAL restaurant on the internet, on its own database, with one command:

    npm run live:publish -- <name>        e.g.  npm run live:publish -- marouf

  The first time it asks for the owner's phone number and the SMS account, makes a Worker, a D1 database
  and an R2 bucket all named "salas-<name>", and writes their settings to Backend/wrangler.<name>.jsonc.
  After that the same command publishes the newest version to that restaurant without asking again.

  Unlike the test copy (demo:publish) this one is a real deploy:
    - ENVIRONMENT is production: no test sign-ins, no code 123456, every PIN and table checked;
    - no test data: the restaurant starts empty (the owner adds the branch, the team and the menu);
    - the apps are built without the test accounts, so every screen pairs and every person signs in.
  The Worker refuses to serve if a development setting is left in (see src/env.ts configProblems).

  If your platform panel is online (npm run platform:publish, which leaves .salas-platform.json here),
  a new restaurant is added to it with a 14-day trial, and the restaurant checks its subscription there.
*/
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'

const backend = join(dirname(fileURLToPath(import.meta.url)), '..')
const root = join(backend, '..')
const W = process.env.SALAS_WRANGLER || 'npx wrangler' // a stand-in can be given for testing this script

/** Runs a command. `show` lets it talk to you (logins, questions); otherwise its output is returned. */
function run(cmd, { show = false, cwd = backend, input } = {}) {
  const r = spawnSync(cmd, { cwd, shell: true, encoding: 'utf8', input, stdio: show ? 'inherit' : [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'], env: process.env })
  return { ok: r.status === 0, out: `${r.stdout ?? ''}\n${r.stderr ?? ''}` }
}
function stop(msg) {
  console.error(`\n✖ ${msg}\n`)
  process.exit(1)
}
const step = msg => console.log(`\n— ${msg}`)
// one reader for every question, so answers typed (or pasted) ahead are not lost; closed before wrangler asks its own
let rl = null, lines = null
const ask = async q => {
  if (!rl) { rl = createInterface({ input: process.stdin }); lines = rl[Symbol.asyncIterator]() }
  process.stdout.write(q)
  const { value } = await lines.next()
  return (value ?? '').trim()
}
const doneAsking = () => { rl?.close(); rl = null }

const slug = (process.argv[2] ?? '').toLowerCase()
if (!/^[a-z][a-z0-9-]{1,28}$/.test(slug)) stop('Give the restaurant a short English name, e.g.  npm run live:publish -- marouf')
const NAME = `salas-${slug}`
const DB = NAME
const BUCKET = `${NAME}-media`
const CONFIG = `wrangler.${slug}.jsonc`
const cfgPath = join(backend, CONFIG)
const first = !existsSync(cfgPath)

// your platform panel, if it is online: the restaurant is listed there and checks its subscription there
const platformFile = join(root, '.salas-platform.json')
const platform = existsSync(platformFile) ? JSON.parse(readFileSync(platformFile, 'utf8')) : null
const wasLinked = !first && /"PLATFORM_VENUE":\s*"[a-z]/.test(readFileSync(cfgPath, 'utf8'))
const linked = wasLinked || !!platform
const register = !!platform && !wasLinked // new to the panel (a new restaurant, or one published before the panel existed)
const panel = (path, method, body) => fetch(`${platform.url}${path}`, {
  method, headers: { Authorization: `Bearer ${platform.key}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined
}).then(async r => ({ status: r.status, body: await r.json().catch(() => ({})) }))

// 1. your Cloudflare account
step('Cloudflare account')
let who = run(`${W} whoami`)
if (/not authenticated|wrangler login/i.test(who.out)) {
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
const yes = await ask('\nThis is the account the restaurant will run on. Type yes to go on: ')
if (yes.toLowerCase() !== 'yes') stop('Stopped. Nothing was changed.')

// 2. the restaurant's details, asked once
let owners = '', provider = '', sender = '', title = ''
if (first) {
  step('The restaurant')
  if (platform) title = await ask('The restaurant\'s name as it shows on your panel (e.g. Marouf Coffee): ')
  owners = (await ask('Owner phone numbers, comma separated (e.g. +962791234567): ')).replace(/\s+/g, '')
  if (!/^\+\d{8,15}(,\+\d{8,15})*$/.test(owners)) stop('Write each number with + and the country code, e.g. +962791234567')
  provider = (await ask('SMS provider, unifonic or twilio: ')).toLowerCase()
  if (provider !== 'unifonic' && provider !== 'twilio') stop('unifonic or twilio')
  sender = await ask(provider === 'unifonic' ? 'Unifonic sender ID (the name on the SMS): ' : 'Twilio number or Messaging Service SID: ')
  if (!sender) stop('The sender is needed.')
}

doneAsking()

// 3. the database and the storage
step(`Database "${DB}"`)
let dbId = ''
const list = run(`${W} d1 list --json`)
try { dbId = (JSON.parse(list.out.slice(list.out.indexOf('['), list.out.lastIndexOf(']') + 1)) ?? []).find(d => d.name === DB)?.uuid ?? '' } catch { /* made below */ }
if (!dbId) {
  const made = run(`${W} d1 create ${DB} --location eeur`)
  dbId = made.out.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/)?.[0] ?? ''
  if (!dbId) stop(`Could not make the database:\n${made.out}`)
  console.log('made')
} else console.log('already there, kept as it is')

step(`Storage "${BUCKET}"`)
if (!run(`${W} r2 bucket list`).out.includes(BUCKET)) {
  const made = run(`${W} r2 bucket create ${BUCKET}`)
  if (!made.ok && !/already exists/i.test(made.out)) stop(`Could not make the storage (R2 may need switching on at dash.cloudflare.com):\n${made.out}`)
  console.log('made')
} else console.log('already there')

// 4. the settings: production, this restaurant's owners and SMS
const writeConfig = url => {
  let s = readFileSync(join(backend, 'wrangler.jsonc'), 'utf8')
  const keep = first ? null : readFileSync(cfgPath, 'utf8')
  const old = (key) => keep?.match(new RegExp(`"${key}":\\s*"([^"]*)"`))?.[1] ?? ''
  const swap = (re, to) => { if (!re.test(s)) stop(`wrangler.jsonc has changed shape (${re}); this script needs updating.`); s = s.replace(re, to) }
  swap(/"name":\s*"[^"]*"/, `"name": "${NAME}"${account ? `,\n  "account_id": "${account}"` : ''}`)
  swap(/"database_name":\s*"[^"]*",\s*"database_id":\s*"[^"]*"/, `"database_name": "${DB}", "database_id": "${dbId}"`)
  swap(/"bucket_name":\s*"[^"]*"/, `"bucket_name": "${BUCKET}"`)
  swap(/"PUBLIC_URL":\s*"[^"]*"/, `"PUBLIC_URL": "${url}"`)
  swap(/"ENVIRONMENT":\s*"[^"]*"/, '"ENVIRONMENT": "production"')
  swap(/"SMS_PROVIDER":\s*"[^"]*"/, `"SMS_PROVIDER": "${provider || old('SMS_PROVIDER')}"`)
  swap(/"SMS_SENDER":\s*"[^"]*"/, `"SMS_SENDER": "${sender || old('SMS_SENDER')}"`)
  swap(/"OWNER_PHONES":\s*"[^"]*"/, `"OWNER_PHONES": "${owners || old('OWNER_PHONES')}"`)
  if (linked) swap(/"COUNTRY_CODE":\s*"[^"]*",/, (m => `${m}\n    // your platform panel: this restaurant checks its subscription there\n    "PLATFORM_URL": "${platform?.url ?? old('PLATFORM_URL')}",\n    "PLATFORM_VENUE": "${slug}",`)(s.match(/"COUNTRY_CODE":\s*"[^"]*",/)?.[0] ?? ''))
  writeFileSync(cfgPath, `// made by scripts/publish-live.mjs for the restaurant "${slug}"; keep this file, it holds its Cloudflare ids\n${s}`)
}
const oldUrl = first ? '' : readFileSync(cfgPath, 'utf8').match(/"PUBLIC_URL":\s*"(https:[^"]*)"/)?.[1] ?? ''
writeConfig(oldUrl || 'https://example.invalid')

step('Database tables')
const mig = run(`${W} d1 migrations apply ${DB} --remote -c ${CONFIG}`)
if (!mig.ok) stop(`Could not set up the tables:\n${mig.out}`)
console.log('ready (no test data: the owner adds the branch, the team and the menu)')

// 5. the real build: no test accounts in any screen
step('Building the apps (a minute or two)')
delete process.env.VITE_DEMO
// start from an empty folder, so files of an earlier build (a test build among them) are never published
rmSync(join(backend, 'dist', 'public'), { recursive: true, force: true })
if (!run('npm run build', { show: true, cwd: root }).ok) stop('The build failed (see above).')

step('Publishing')
const deploy = () => {
  const r = run(`${W} deploy -c ${CONFIG}`)
  return { ...r, url: r.out.match(/https:\/\/[\w.-]+\.workers\.dev/)?.[0] ?? '' }
}
let d = deploy()
if (!d.ok && /subdomain/i.test(d.out)) {
  run(`${W} deploy -c ${CONFIG}`, { show: true })
  d = deploy()
}
if (!d.ok || !d.url) stop(`Publishing failed:\n${d.out}`)
if (d.url !== oldUrl) { writeConfig(d.url); d = deploy(); if (!d.ok) stop(`Publishing failed:\n${d.out}`) }

// 6. the SMS keys are secrets: typed here, kept by Cloudflare, never written to a file
if (first) {
  step('SMS account keys (paste each one when asked)')
  const keys = provider === 'unifonic' ? ['UNIFONIC_APP_SID'] : ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN']
  for (const k of keys) if (!run(`${W} secret put ${k} -c ${CONFIG}`, { show: true }).ok) stop(`Could not save ${k}. Run the command again.`)
}

// 7. your panel: a new restaurant gets its 14-day trial and its own key; later runs keep the address up to date
if (linked && platform) {
  step('Your platform panel')
  const ownerPhone = (owners || readFileSync(cfgPath, 'utf8').match(/"OWNER_PHONES":\s*"([^",]*)/)?.[1]) || undefined
  let key = ''
  if (register) {
    let r = await panel('/api/venues', 'POST', { slug, name: title || slug, ownerPhone, url: d.url }).catch(() => null)
    if (r?.status === 409) r = await panel(`/api/venues/${slug}/key`, 'POST').catch(() => null)
    key = r?.body?.key ?? ''
    if (!key) console.log(`Could not add it to your panel (${r ? r.status : 'no answer'}). Add it there by hand later; the restaurant works meanwhile.`)
  } else await panel(`/api/venues/${slug}`, 'PUT', { url: d.url }).catch(() => null)
  if (key) {
    if (!run(`${W} secret put PLATFORM_VENUE_KEY -c ${CONFIG}`, { input: key }).ok) stop('Could not save the panel key for this restaurant. Run the command again.')
    console.log('added, with a 14-day trial')
  } else if (!register) console.log('kept up to date')
}

// 8. is it answering?
step('Checking the restaurant answers')
let health = null
try { health = await (await fetch(`${d.url}/api/health`)).json() } catch { /* shown below */ }
console.log(health?.ok ? `healthy (database ${health.db ? 'ok' : 'NOT ok'}, SMS ${health.sms ? 'ready' : 'NOT ready'})` : 'no answer yet: open the link below in a minute')

console.log(`
✔ ${slug} is live:

  Owner console:   ${d.url}/admin/        (sign in with an owner phone and the SMS code)
  Staff screens:   ${d.url}/staff/        (pair each screen with a code from the owner console)
  Guests:          ${d.url}/?b=<branch>&t=<table>   (the QR stickers come from the owner console)
  Health check:    ${d.url}/api/health    (give this to a free uptime monitor, e.g. UptimeRobot)

Next: add the branch, the team and the menu in the owner console.
`)
