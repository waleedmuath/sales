import { COUNTER } from '../../../Shared/ids.ts'
import { CAMERA_FRESH_MS } from '../../../Shared/cameras/types.ts'
import type { Env } from '../env.ts'
import { batch, first, run, stmt } from '../lib/db.ts'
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
    4. it ends           the waiter closes the table, or the check is paid in full, or the camera sees it
                         empty, or nothing happened at the table for IDLE_MS (6 hours): the table's `epoch` goes
                         up and every session of the old one dies. A guest's own session lasts SESSION_MS (an
                         hour) from their last action and renews by itself on the same link while the table is open
    5. who sits there    the printed QR / NFC sticker is the same for every visit (branch and table only), so a
                         photo of it opens the page from anywhere. What lets a phone order is the table itself:
                         - the FIRST phone at a closed table waits ('seat') until the waiter lets it in from the
                           waiter screen, which opens the table for this visit
                         - a phone that joins an open table ('new') may order, but each of its orders waits until
                           a phone already seated at the table says "yes, ours" (then the new phone is seated too)
                           or VOUCH_MS passes with no answer (then the cashier decides alone). "Not ours" cancels
                           the order and this phone orders nothing more at this visit ('out')
                         - a link the staff showed for this visit (with its key `k`) seats the phone at once
                         Within one visit the guest can leave the page and come back and keep ordering onto the
                         same check. A plain sticker's link can be copied like a QR; only an encrypted NFC tag
                         (a new link per tap) would stop that, and the checks above hold without one.

  The counter (take-away) has no camera and no epoch: its session is short (30 minutes), and the
  position check is what keeps it honest.
*/

const COUNTER_SESSION_MS = 30 * 60_000
/** a guest's session lasts an hour from their last order, call or look at the bill, and renews by itself while the table is open */
export const SESSION_MS = 60 * 60_000
/** a table where nothing at all happened for this long (a link kept overnight) is closed by itself */
export const IDLE_MS = 6 * 60 * 60_000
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

interface TableRow { epoch: number; link_key: string | null; last_seen: number | null }
const tableRow = (env: Env, branchId: string, table: string) =>
  first<TableRow>(env, 'SELECT epoch, link_key, last_seen FROM branch_tables WHERE branch_id = ? AND id = ?', branchId, table)

/** The table's current epoch; the counter has none. */
async function epochOf(env: Env, branchId: string, table: string): Promise<number> {
  if (table === COUNTER) return 0
  return (await tableRow(env, branchId, table))?.epoch ?? fail(400, 'unknown table')
}

/** A table left alone for IDLE_MS is closed now (its link dies), and says so. */
async function closedIfIdle(env: Env, branchId: string, table: string, row: TableRow): Promise<boolean> {
  if (!row.link_key || !row.last_seen || Date.now() - row.last_seen < IDLE_MS) return false
  await batch(env, closeTableStmts(env, branchId, table, 'idle'))
  return true
}

/** Something happened at the table: its two hours start again. */
const touch = (env: Env, branchId: string, table: string) =>
  run(env, 'UPDATE branch_tables SET last_seen = ? WHERE branch_id = ? AND id = ?', Date.now(), branchId, table)

/** The staff open a closed table for new guests: a new key, so a new link. Returns the key. */
export async function openTable(env: Env, branchId: string, table: string): Promise<string> {
  const key = Array.from(crypto.getRandomValues(new Uint8Array(4)), b => b.toString(16).padStart(2, '0')).join('')
  await batch(env, [
    stmt(env, 'UPDATE branch_tables SET link_key = ?, last_seen = NULL WHERE branch_id = ? AND id = ?', key, branchId, table),
    emit(env, branchId, 'table.opened', { table }),
    bump(env, branchId)
  ])
  return key
}

/** Where a guest stands at a table: seated, new (their orders are asked), waiting for the waiter, or refused by the table. */
export type SeatState = 'ok' | 'new' | 'seat' | 'out'
const asState = (v: unknown): SeatState => v === 'new' || v === 'seat' || v === 'out' ? v : 'ok'

/** Opens (or renews) a guest's session at a table, after the checks above. */
export async function joinTable(env: Env, memberId: string, branchId: string, table: string, pos: Position | null, key = ''): Promise<{ expires: number; state: SeatState }> {
  const [branch, s, member] = await Promise.all([
    getBranch(env, branchId), getSettings(env),
    first<{ blocked: number }>(env, 'SELECT blocked FROM customers WHERE id = ?', memberId)
  ])
  if (member?.blocked) fail(403, 'blocked')
  let epoch = 0
  let state: SeatState = 'ok'
  if (table !== COUNTER) {
    let row = (await tableRow(env, branchId, table)) ?? fail(400, 'unknown table')
    // a table left alone for hours closes now, and this phone is the first of a new visit
    if (await closedIfIdle(env, branchId, table, row!)) row = (await tableRow(env, branchId, table))!
    epoch = row!.epoch
    const open = !!row!.link_key
    // this guest is already at this visit: coming back on the same page keeps where they stood
    const mine = await first<{ epoch: number; state: string }>(env, 'SELECT epoch, state FROM table_sessions WHERE member_id = ? AND branch_id = ? AND table_id = ?', memberId, branchId, table)
    const was = mine && mine.epoch === epoch ? asState(mine.state) : null
    if (was === 'out') fail(403, 'refused by table')
    if (open && key && key === row!.link_key) state = 'ok'            // the link the staff showed for this visit
    else if (was) state = was
    else if (!open) state = 'seat'                                      // first phone: the waiter lets it in
    else {
      // an open table: someone seated there answers for a new phone; with nobody to ask, the waiter does
      const seated = await first<{ n: number }>(env, `SELECT COUNT(*) AS n FROM table_sessions WHERE branch_id = ? AND table_id = ? AND epoch = ? AND state = 'ok' AND expires > ?`, branchId, table, epoch, Date.now() - IDLE_MS)
      state = seated?.n ? 'new' : 'seat'
    }
  }

  requireNear(branch, s.presenceRadius, pos)

  if (table !== COUNTER) {
    const cam = await first<{ people: number; ts: number }>(env, 'SELECT people, ts FROM occupancy WHERE branch_id = ? AND table_id = ?', branchId, table)
    if (cam && Date.now() - cam.ts < CAMERA_FRESH_MS && cam.people === 0) fail(403, 'table empty')
  }

  const now = Date.now()
  const expires = now + (table === COUNTER ? COUNTER_SESSION_MS : Math.min(SESSION_MS, s.tableSessionMinutes * 60_000))
  if (table !== COUNTER && state !== 'seat') await touch(env, branchId, table)
  await run(env, `INSERT INTO table_sessions (member_id, branch_id, table_id, epoch, created, expires, state) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(member_id, branch_id, table_id) DO UPDATE SET epoch = excluded.epoch, expires = excluded.expires, state = excluded.state`, memberId, branchId, table, epoch, now, expires, state)
  if (state === 'seat') {
    // the waiter's screen shows "someone wants to sit at table 05", with let in / refuse
    const already = await first(env, `SELECT 1 FROM table_calls WHERE branch_id = ? AND table_id = ? AND kind = 'seat'`, branchId, table)
    if (!already) await batch(env, [
      stmt(env, `INSERT INTO table_calls (branch_id, table_id, kind, ts, member_id) VALUES (?, ?, 'seat', ?, ?)`, branchId, table, now, memberId),
      emit(env, branchId, 'table.call', { table, kind: 'seat' }),
      bump(env, branchId)
    ])
  }
  return { expires, state }
}

/**
 * The waiter answers the first phone(s) at a table. Letting them in opens the table for this visit (if
 * it was closed) and seats every phone that waited; refusing sends them away. Returns the table's key.
 */
export async function seatTable(env: Env, branchId: string, table: string, yes: boolean): Promise<string | null> {
  const row = (await tableRow(env, branchId, table)) ?? fail(404, 'unknown table')
  let key = row!.link_key
  if (yes && !key) key = await openTable(env, branchId, table)
  await batch(env, [
    yes
      ? stmt(env, `UPDATE table_sessions SET state = 'ok' WHERE branch_id = ? AND table_id = ? AND epoch = ? AND state = 'seat'`, branchId, table, row!.epoch)
      : stmt(env, `DELETE FROM table_sessions WHERE branch_id = ? AND table_id = ? AND state = 'seat'`, branchId, table),
    stmt(env, `DELETE FROM table_calls WHERE branch_id = ? AND table_id = ? AND kind = 'seat'`, branchId, table),
    ...(yes ? [stmt(env, 'UPDATE branch_tables SET last_seen = ? WHERE branch_id = ? AND id = ?', Date.now(), branchId, table)] : []),
    emit(env, branchId, 'table.call.clear', { table, kind: 'seat' }),
    bump(env, branchId)
  ])
  return key
}

/** The guest must have a live session at this table, or nothing happens. */
export async function requireTableSession(env: Env, memberId: string, branchId: string, table: string): Promise<SeatState> {
  // only a development run skips the check: no account, the test one included, is let through on a real deploy
  if (env.ENVIRONMENT === 'development' && env.TABLE_CHECK !== 'on') return 'ok'
  const row = await first<{ epoch: number; expires: number; state: string }>(env, 'SELECT epoch, expires, state FROM table_sessions WHERE member_id = ? AND branch_id = ? AND table_id = ?', memberId, branchId, table)
  if (!row || row.epoch !== (await epochOf(env, branchId, table))) fail(403, 'scan table')
  const state = asState(row!.state)
  if (state === 'seat') fail(403, 'wait waiter')
  if (state === 'out') fail(403, 'refused by table')
  const now = Date.now()
  if (row!.expires < now) {
    // two hours with nothing from this guest; and when the whole table was quiet that long, it closes
    if (table !== COUNTER) { const t = await tableRow(env, branchId, table); if (t) await closedIfIdle(env, branchId, table, t) }
    fail(403, 'scan table')
  }
  // still here: the guest's (and the table's) two hours start again
  const ttl = table === COUNTER ? COUNTER_SESSION_MS : SESSION_MS
  await run(env, 'UPDATE table_sessions SET expires = ? WHERE member_id = ? AND branch_id = ? AND table_id = ?', now + ttl, memberId, branchId, table)
  if (table !== COUNTER) await touch(env, branchId, table)
  return state
}

/**
 * Ends every guest's session at a table: its epoch goes up. The statements are returned so a caller can
 * run them in the same batch as what made the table close.
 */
export function closeTableStmts(env: Env, branchId: string, table: string, why: string) {
  return [
    // the key goes too: every link of this visit is dead, until the staff open the table again
    stmt(env, 'UPDATE branch_tables SET epoch = epoch + 1, link_key = NULL, last_seen = NULL WHERE branch_id = ? AND id = ?', branchId, table),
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
