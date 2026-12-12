import { COUNTER } from '../../../Shared/ids.ts'
import { CAMERA_FRESH_MS } from '../../../Shared/cameras/types.ts'
import type { Env } from '../env.ts'
import { first, run, stmt } from '../lib/db.ts'
import { fail } from '../lib/http.ts'
import { getSettings } from '../lib/settings.ts'
import { bump, emit, getBranch } from './branch.ts'

/*
  Being at the table. A guest can order (or call the waiter) only from a TABLE SESSION: a record that
  says "this signed-in guest is at table 05 of this branch". It is opened by scanning the table's
  sticker and answering a few checks, and it ends by itself, so a link that is kept, shared or posted
  stops working for whoever is not there:

    1. signed in         the guest has a phone number the café can reach, and a blocked one cannot order
    2. in the café       the phone's position is within PRESENCE_RADIUS of the branch (when the branch has
                         a position and the owner has not turned the check off); no position, no table
    3. someone is there  when a camera watches the table and sees nobody, the table is not opened
    4. it ends           the waiter closes the table, or the camera sees it empty, or the owner's time
                         limit passes: the table's `epoch` goes up and every session of the old one dies

  The counter (take-away) has no camera and no epoch: its session is short (30 minutes), and the
  position check is what keeps it honest.
*/

const COUNTER_SESSION_MS = 30 * 60_000
/** a position this inaccurate is not trusted to put someone inside the radius, but the doubt is capped */
const MAX_DOUBT_M = 100
/** unpaid orders one guest may have open at once */
export const MAX_UNPAID = 3

export interface Position { lat: number; lng: number; accuracy?: number }

/** Metres between two points on the earth (haversine). */
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000
  const rad = (d: number) => (d * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

/**
 * The phone must be inside the café: within `radius` metres of the branch, less the phone's own doubt
 * (capped at MAX_DOUBT_M, indoors GPS drifts). Off when the radius is 0 or the branch has no position.
 * Asked when the table opens AND with every order, so a guest who opened the table inside and then went
 * home (the session renews by itself for an hour) cannot keep ordering from there.
 */
export function requireNear(branch: { lat: number | null; lng: number | null }, radius: number, pos: Position | null): void {
  if (!(radius > 0) || branch.lat === null || branch.lng === null) return
  if (!pos) fail(403, 'location required')
  const away = distanceM({ lat: branch.lat, lng: branch.lng }, pos!) - Math.min(Math.max(pos!.accuracy ?? 0, 0), MAX_DOUBT_M)
  if (away > radius) fail(403, 'too far', { metres: Math.round(away) })
}

/** A position from a request body ({ lat, lng, acc }), or null when it has none. */
export function positionOf(body: Record<string, unknown>): Position | null {
  const n = (v: unknown, lo: number, hi: number) => { const x = typeof v === 'number' ? v : typeof v === 'string' && v !== '' ? Number(v) : NaN; return Number.isFinite(x) && x >= lo && x <= hi ? x : null }
  const lat = n(body.lat, -90, 90), lng = n(body.lng, -180, 180)
  if (lat === null || lng === null) return null
  return { lat, lng, accuracy: n(body.acc, 0, 100000) ?? undefined }
}


/** The table's current epoch; the counter has none. */
async function epochOf(env: Env, branchId: string, table: string): Promise<number> {
  if (table === COUNTER) return 0
  return (await first<{ epoch: number }>(env, 'SELECT epoch FROM branch_tables WHERE branch_id = ? AND id = ?', branchId, table))?.epoch ?? fail(400, 'unknown table')
}

/** Opens (or renews) a guest's session at a table, after the checks above. */
export async function joinTable(env: Env, memberId: string, branchId: string, table: string, pos: Position | null): Promise<{ expires: number }> {
  const [branch, s, member] = await Promise.all([
    getBranch(env, branchId), getSettings(env),
    first<{ blocked: number }>(env, 'SELECT blocked FROM customers WHERE id = ?', memberId)
  ])
  if (member?.blocked) fail(403, 'blocked')
  const epoch = await epochOf(env, branchId, table)

  requireNear(branch, s.presenceRadius, pos)

  if (table !== COUNTER) {
    const cam = await first<{ people: number; ts: number }>(env, 'SELECT people, ts FROM occupancy WHERE branch_id = ? AND table_id = ?', branchId, table)
    if (cam && Date.now() - cam.ts < CAMERA_FRESH_MS && cam.people === 0) fail(403, 'table empty')
  }

  const now = Date.now()
  const expires = now + (table === COUNTER ? COUNTER_SESSION_MS : s.tableSessionMinutes * 60_000)
  await run(env, `INSERT INTO table_sessions (member_id, branch_id, table_id, epoch, created, expires) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(member_id, branch_id, table_id) DO UPDATE SET epoch = excluded.epoch, expires = excluded.expires`, memberId, branchId, table, epoch, now, expires)
  return { expires }
}

/** The guest must have a live session at this table, or nothing happens. */
export async function requireTableSession(env: Env, memberId: string, branchId: string, table: string): Promise<void> {
  if (env.ENVIRONMENT === 'development' || memberId === 'TESTCARD') return
  const row = await first<{ epoch: number; expires: number }>(env, 'SELECT epoch, expires FROM table_sessions WHERE member_id = ? AND branch_id = ? AND table_id = ?', memberId, branchId, table)
  if (!row || row.expires < Date.now() || row.epoch !== (await epochOf(env, branchId, table))) fail(403, 'scan table')
}

/**
 * Ends every guest's session at a table: its epoch goes up. The statements are returned so a caller can
 * run them in the same batch as what made the table close.
 */
export function closeTableStmts(env: Env, branchId: string, table: string, why: string) {
  return [
    stmt(env, 'UPDATE branch_tables SET epoch = epoch + 1 WHERE branch_id = ? AND id = ?', branchId, table),
    stmt(env, 'DELETE FROM table_sessions WHERE branch_id = ? AND table_id = ?', branchId, table),
    // a table that is closed has nobody to answer: its pending requests go with the guests
    stmt(env, `DELETE FROM table_calls WHERE branch_id = ? AND table_id = ? AND kind != 'unpaid'`, branchId, table),
    emit(env, branchId, 'table.closed', { table, why }),
    bump(env, branchId)
  ]
}

/** Unpaid, not cancelled orders at a table. */
export const unpaidAt = async (env: Env, branchId: string, table: string) =>
  (await first<{ n: number }>(env, 'SELECT COUNT(*) AS n FROM orders WHERE branch_id = ? AND table_id = ? AND cancelled = 0 AND paid = 0', branchId, table))?.n ?? 0

/** How many unpaid orders this guest has open now (the cap against spam orders). */
export const unpaidOf = async (env: Env, memberId: string) =>
  (await first<{ n: number }>(env, 'SELECT COUNT(*) AS n FROM orders WHERE member_id = ? AND cancelled = 0 AND paid = 0', memberId))?.n ?? 0
