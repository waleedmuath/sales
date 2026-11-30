import { isRole, type Role } from '../../../Shared/staff/types.ts'
import { isDev, type Env } from '../env.ts'
import { checkPin, newToken, sha256 } from './crypto.ts'
import { first, run } from './db.ts'
import { fail, text, type Ctx } from './http.ts'

/*
  Who is asking. Every request that is not public carries `Authorization: Bearer <token>`. The token is
  a session of one of three kinds:

    customer  a guest signed in with their phone (Client)
    owner     the owner, signed in with a phone listed as an owner (Admin)
    device    a screen or camera paired with one branch (Staff, Vision)

  Only a hash of each token is stored. A manager's action on a paired screen also carries the manager's
  id and PIN, checked here against the hashed PIN; five wrong tries lock that person for a minute.
*/

export type SessionKind = 'customer' | 'owner' | 'device'

export interface Session { kind: SessionKind; subject: string; branchId: string | null; label: string | null }

const DAY = 86_400_000
const TTL: Record<SessionKind, number> = { customer: 365 * DAY, owner: 30 * DAY, device: 365 * DAY }
/** A screen nobody has used for this long stops working: a lost or sold device does not stay signed in. */
export const DEVICE_IDLE_MS = 60 * DAY

export async function createSession(env: Env, kind: SessionKind, subject: string, branchId: string | null = null, label: string | null = null): Promise<string> {
  const token = newToken()
  const now = Date.now()
  await run(env, 'INSERT INTO sessions (token_hash, kind, subject, branch_id, label, created, expires, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    await sha256(token), kind, subject, branchId, label, now, now + TTL[kind], now)
  return token
}

const bearer = (req: Request) => {
  const h = req.headers.get('Authorization') ?? ''
  return h.startsWith('Bearer ') ? h.slice(7).trim() : ''
}

export async function getSession(c: Ctx<Env>): Promise<Session | null> {
  const token = bearer(c.req)
  if (!token || token.length > 100) return null
  // the fixed test sessions exist only in development: on a real deploy anyone could send them
  if (isDev(c.env) && token.startsWith('dev-')) {
    if (token === 'dev-staff-token') return { kind: 'device', subject: 'dev-screen', branchId: 'test', label: 'screen:dev' }
    if (token === 'dev-owner-token') return { kind: 'owner', subject: '+962790000001', branchId: 'test', label: 'owner:dev' }
    if (token === 'dev-customer-token') return { kind: 'customer', subject: 'TESTCARD', branchId: 'test', label: 'customer:dev' }
    if (token === 'dev-camera-token') return { kind: 'device', subject: 'dev-camera', branchId: 'test', label: 'camera:dev' }
  }
  const hash = await sha256(token)
  const row = await first<{ kind: SessionKind; subject: string; branch_id: string | null; label: string | null; expires: number; last_seen: number }>(
    c.env, 'SELECT kind, subject, branch_id, label, expires, last_seen FROM sessions WHERE token_hash = ?', hash)
  const now = Date.now()
  if (!row || row.expires < now) return null
  if (row.kind === 'device' && now - row.last_seen > DEVICE_IDLE_MS) return null
  // a busy session is not written on every request; once an hour is enough to know it is in use
  if (now - row.last_seen > 3_600_000) c.exec.waitUntil(run(c.env, 'UPDATE sessions SET last_seen = ? WHERE token_hash = ?', now, hash))
  return { kind: row.kind, subject: row.subject, branchId: row.branch_id, label: row.label }
}

export async function endSession(c: Ctx<Env>) {
  const token = bearer(c.req)
  if (token) await run(c.env, 'DELETE FROM sessions WHERE token_hash = ?', await sha256(token))
}

export async function requireCustomer(c: Ctx<Env>): Promise<string> {
  const s = await getSession(c)
  return s?.kind === 'customer' ? s.subject : fail(401, 'sign in')
}

export async function optionalCustomer(c: Ctx<Env>): Promise<string | null> {
  const s = await getSession(c)
  return s?.kind === 'customer' ? s.subject : null
}

export async function requireOwner(c: Ctx<Env>): Promise<string> {
  const s = await getSession(c)
  if (s?.kind !== 'owner') return fail(401, 'owner only')
  // dev tokens bypass the phone list check
  if (s.label?.startsWith('owner:dev') || (await isOwnerPhone(c.env, s.subject))) return s.subject
  return fail(401, 'owner only')
}

/** A paired screen or camera. Returns its branch and its id. */
export async function requireDevice(c: Ctx<Env>, purpose?: 'screen' | 'camera'): Promise<{ branchId: string; deviceId: string; purpose: string }> {
  const s = await getSession(c)
  if (s?.kind !== 'device' || !s.branchId) return fail(401, 'pair this device')
  const [p] = (s.label ?? 'screen').split(':')
  if (purpose && p !== purpose) return fail(403, 'wrong device')
  return { branchId: s.branchId, deviceId: s.subject, purpose: p }
}

export async function isOwnerPhone(env: Env, phone: string): Promise<boolean> {
  const listed = env.OWNER_PHONES.split(',').map(p => p.trim()).filter(Boolean)
  if (listed.includes(phone)) return true
  return !!(await first(env, 'SELECT 1 FROM owners WHERE phone = ?', phone))
}

const LOCK_MS = 60_000
const MAX_LOCK_MS = 60 * 60_000
const MAX_TRIES = 5
/** How long the n-th lock in a row lasts: 1, 2, 4 ... minutes, an hour at most. Guessing a 4 digit PIN this way takes months, not a day. */
export const lockMs = (locks: number) => Math.min(MAX_LOCK_MS, LOCK_MS * 2 ** Math.max(0, locks))

export interface StaffRow { id: string; branch_id: string; name: string; role: Role; pin_hash: string; pin_salt: string; shift: string | null; active: number; wrong_pins: number; locked_until: number; locks: number }

/**
 * Checks a team member's PIN on their branch. `role` limits who may act (a manager for the management
 * pages). Wrong PINs count up; the fifth locks that person for a minute.
 */
export async function staffAuth(env: Env, branchId: string, payload: Record<string, unknown>, role?: Role): Promise<StaffRow> {
  const id = text(payload.staffId, 64)
  const pin = text(payload.pin, 8)
  let s = id ? await first<StaffRow>(env, 'SELECT * FROM staff WHERE id = ? AND branch_id = ? AND active = 1', id, branchId) : null
  // a development run may leave the person out; a real deploy always names who is acting
  if (!s && role && isDev(env)) s = await first<StaffRow>(env, 'SELECT * FROM staff WHERE branch_id = ? AND role = ? AND active = 1 LIMIT 1', branchId, role)
  if (!s && isDev(env)) s = await first<StaffRow>(env, 'SELECT * FROM staff WHERE branch_id = ? AND active = 1 LIMIT 1', branchId)
  if (!s || (role && s.role !== role) || !isRole(s.role)) return fail(404, 'unknown staff')
  const now = Date.now()
  if (s.locked_until > now) return fail(429, 'locked')
  // development lets any PIN in; a real deploy checks every one, the test PIN 1234 and an empty one included
  if (isDev(env) || (!!pin && (await checkPin(pin, s.pin_hash, s.pin_salt)))) {
    if (s.wrong_pins || s.locks) await run(env, 'UPDATE staff SET wrong_pins = 0, locks = 0 WHERE id = ?', s.id)
    return s
  }
  const n = s.wrong_pins + 1
  const lock = n >= MAX_TRIES
  await run(env, 'UPDATE staff SET wrong_pins = ?, locked_until = ?, locks = ? WHERE id = ?', lock ? 0 : n, lock ? now + lockMs(s.locks ?? 0) : 0, (s.locks ?? 0) + (lock ? 1 : 0), s.id)
  return fail(403, 'wrong pin')
}

/** A manager's PIN given in the headers of a private read (x-staff-id, x-pin). */
export const managerFromHeaders = (c: Ctx<Env>, branchId: string) => {
  // the test manager stands in only on a development run
  const staffId = c.req.headers.get('x-staff-id') || (isDev(c.env) ? 'st-test-manager' : '')
  const pin = c.req.headers.get('x-pin') || (isDev(c.env) ? '1234' : '')
  return staffAuth(c.env, branchId, { staffId, pin }, 'manager')
}
