/*
  Runs all of PlanB on this computer with one command, from the PlanB folder:

    npm run dev            the local database (migrations + test data), the apps, and the Backend
    npm run dev -- --reset  the same, starting from an empty local database

  Then: http://localhost:8787 (Client), /staff/, /admin/, /vision/. The test accounts and codes are
  in Backend/dev/test-accounts.md. Nothing here touches Cloudflare.
*/
import { spawnSync, spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const backend = join(dirname(fileURLToPath(import.meta.url)), '..')
const root = join(backend, '..')
const sh = (cmd, cwd = backend) => {
  const r = spawnSync(cmd, { cwd, shell: true, stdio: 'inherit' })
  if (r.status !== 0) { console.error(`\nfailed: ${cmd}`); process.exit(r.status ?? 1) }
}

if (process.argv.includes('--reset')) {
  rmSync(join(backend, '.wrangler', 'state'), { recursive: true, force: true })
  console.log('local database cleared')
}

// development settings: the fixed test sign-in code, the test owner, SMS to the console
if (!existsSync(join(backend, '.dev.vars'))) {
  copyFileSync(join(backend, 'dev', 'dev.vars'), join(backend, '.dev.vars'))
  console.log('Backend/.dev.vars created from dev/dev.vars')
}

console.log('\n— local database')
sh('npx wrangler d1 migrations apply planb --local')

console.log('\n— test data')
const seed = spawnSync(process.execPath, [join(backend, 'dev', 'seed.mjs')], { encoding: 'utf8' })
if (seed.status !== 0) { console.error(seed.stderr); process.exit(1) }
mkdirSync(join(backend, '.wrangler', 'tmp'), { recursive: true })
const file = join(backend, '.wrangler', 'tmp', 'dev-seed.sql')
writeFileSync(file, seed.stdout)
sh(`npx wrangler d1 execute planb --local --file "${file}"`)

if (!process.argv.includes('--no-build')) {
  console.log('\n— building the apps')
  process.env.VITE_DEMO = '1' // the test build: screens start signed in with the test accounts
  sh('npm run build', root)
}

console.log('\n— PlanB on http://localhost:8787   (accounts: Backend/dev/test-accounts.md)\n')
const child = spawn('npx wrangler dev --port 8787 --test-scheduled', { cwd: backend, shell: true, stdio: 'inherit' })
child.on('exit', code => process.exit(code ?? 0))
process.on('SIGINT', () => child.kill('SIGINT'))
process.on('SIGTERM', () => child.kill('SIGTERM'))

