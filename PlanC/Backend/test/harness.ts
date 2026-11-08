import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mock } from 'node:test'
import type { Env } from '../src/env.ts'
import worker from '../src/index.ts'
import { createD1, type TestDb } from './d1.ts'

/*
  Runs the real Worker (src/index.ts) against an in-memory copy of the real database, with the same
  test data `npm run dev` uses (dev/seed.mjs): branch `test` with tables 01 to 10, the team (PINs
  1234 manager, 2345 cashier, 3456 waiter, 4567 kitchen), the guest +962790000002, pairing codes
  111111 (screen) and 222222 (camera).
*/

const here = dirname(fileURLToPath(import.meta.url))
const backend = join(here, '..')

export const OWNER = '+962790000001'
export const GUEST = '+962790000002'
export const NEW_GUEST = '+962790000003'

export interface Reply { status: number; body: any }

export interface App {
  env: Env
  db: TestDb
  /** a request to the Worker; `ip` is what Cloudflare would say the caller's address is (null: no header) */
  call(method: string, path: string, opts?: { token?: string; body?: unknown; ip?: string | null; headers?: Record<string, string> }): Promise<Reply>
  /** the SMS codes the Worker "sent", newest last */
  sms: { to: string; code: string }[]
  /** signs a guest in by SMS code and returns the session token */
  signIn(phone?: string): Promise<string>
  signInOwner(): Promise<string>
  /** pairs a screen with the seeded code and returns the device token */
  pairScreen(code?: string): Promise<string>
  /** the guest opens a table session */
  join(token: string, table?: string, extra?: Record<string, unknown>): Promise<Reply>
}

export async function createApp(overrides: Partial<Env> = {}): Promise<App> {
  const migrations = readdirSync(join(backend, 'migrations')).filter(f => f.endsWith('.sql')).sort().map(f => readFileSync(join(backend, 'migrations', f), 'utf8'))
  const db = createD1(migrations)
  db.raw.exec(execFileSync(process.execPath, [join(backend, 'dev', 'seed.mjs')], { encoding: 'utf8' }))

  const env = {
    DB: db.d1,
    MEDIA: {} as R2Bucket,
    ASSETS: { fetch: async () => new Response('asset') } as unknown as Fetcher,
    PUBLIC_URL: 'https://cafe.test',
    ENVIRONMENT: 'development',
    SMS_PROVIDER: 'console',
    SMS_SENDER: '',
    COUNTRY_CODE: '962',
    OWNER_PHONES: OWNER,
    APPLE_PASS_TYPE_ID: '',
    APPLE_TEAM_ID: '',
    GOOGLE_WALLET_ISSUER_ID: '',
    ...overrides
  } as Env

  const sms: { to: string; code: string }[] = []
  mock.method(console, 'log', (...a: unknown[]) => {
    const m = /^\[SMS to (\S+)\][^]*?(\d{6})/.exec(String(a[0]))
    if (m) sms.push({ to: m[1], code: m[2] })
  })

  const exec = { waitUntil: (p: Promise<unknown>) => { void p.catch(() => {}) }, passThroughOnException() {} } as unknown as ExecutionContext

  let counter = 0
  const call: App['call'] = async (method, path, opts = {}) => {
    const headers: Record<string, string> = { ...opts.headers }
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
    if (opts.ip !== null) headers['CF-Connecting-IP'] = opts.ip ?? `10.0.${Math.floor(counter / 250)}.${++counter % 250}`
    const res = await worker.fetch(new Request(`https://cafe.test${path}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env, exec)
    const text = await res.text()
    let body: any = text
    try { body = text ? JSON.parse(text) : null } catch { /* not JSON */ }
    return { status: res.status, body }
  }

  async function signInAs(phone: string, purpose: 'customer' | 'owner') {
    const sent = await call('POST', '/api/auth/code', { body: { phone, purpose } })
    if (sent.status !== 200) throw new Error(`code request failed: ${sent.status} ${JSON.stringify(sent.body)}`)
    const code = sms.filter(s => s.to === phone).at(-1)!.code
    const v = await call('POST', '/api/auth/verify', { body: { phone, code, purpose } })
    if (!v.body?.token) throw new Error(`verify failed: ${v.status} ${JSON.stringify(v.body)}`)
    return v.body.token as string
  }

  return {
    env, db, call, sms,
    signIn: (phone = GUEST) => signInAs(phone, 'customer'),
    signInOwner: () => signInAs(OWNER, 'owner'),
    async pairScreen(code = '111111') {
      const r = await call('POST', '/api/devices/pair', { body: { code, label: 'test' } })
      if (!r.body?.token) throw new Error(`pair failed: ${r.status} ${JSON.stringify(r.body)}`)
      return r.body.token as string
    },
    join: (token, table = '05', extra = {}) => call('POST', '/api/table/join', { token, body: { b: 'test', t: table, ...extra } })
  }
}

export const newOrder = (id: string, table = '05') => ({ id, b: 'test', table, lines: [{ id: 'cappuccino', qty: 1 }] })
