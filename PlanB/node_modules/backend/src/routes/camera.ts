import { LOSABLE, OBJECT_NAMES } from '../../../Shared/cameras/types.ts'
import { timeId } from '../../../Shared/ids.ts'
import type { Env } from '../env.ts'
import { requireDevice } from '../lib/auth.ts'
import { safeEqual } from '../lib/crypto.ts'
import { all, batch, first, stmt } from '../lib/db.ts'
import { fail, json, num, readJson, text, type Router } from '../lib/http.ts'
import { clockOf } from '../lib/settings.ts'
import { sendSms } from '../messaging/sms.ts'
import { texts } from '../messaging/texts.ts'
import { bump, emit, getBranch } from '../store/branch.ts'
import { getCustomer } from '../store/customers.ts'
import { closeTableStmts, unpaidAt } from '../store/presence.ts'

/*
  The cameras and the table call buttons: things in the café that report on their own.

  POST /api/camera/report   a paired camera (Vision) says how many people sit at each table, who
                            crossed the door, and what was left on a table nobody sits at any more
  GET  /api/call            a table's physical button (see Physical/Table Call Button)
*/

/** A table that has had guests and is seen empty this long is closed. */
const EMPTY_CLOSE_MS = 3 * 60_000

export function deviceRoutes(r: Router<Env>) {
  r.post('/api/camera/report', async c => {
    const { branchId, deviceId } = await requireDevice(c, 'camera')
    const body = await readJson(c.req)
    const camera = text(body.camera, 40) || deviceId
    const seq = num(body.seq, 0, Number.MAX_SAFE_INTEGER)
    if (seq === null) fail(400, 'seq required')
    const now = Date.now()
    const cam = await first<{ seq: number }>(c.env, 'SELECT seq FROM cameras WHERE branch_id = ? AND id = ?', branchId, camera)
    const fresh = !cam || seq! > cam.seq
    const tables = new Set((await all<{ id: string }>(c.env, 'SELECT id FROM branch_tables WHERE branch_id = ?', branchId)).map(t => t.id))
    const occ = new Map((await all<{ table_id: string; people: number; since: number | null; empty_since: number | null }>(c.env, 'SELECT table_id, people, since, empty_since FROM occupancy WHERE branch_id = ?', branchId)).map(o => [o.table_id, o]))
    const list: D1PreparedStatement[] = [stmt(c.env, 'INSERT INTO cameras (branch_id, id, last_seen, seq) VALUES (?, ?, ?, ?) ON CONFLICT(branch_id, id) DO UPDATE SET last_seen = excluded.last_seen, seq = MAX(seq, excluded.seq)', branchId, camera, now, seq)]
    let changed = false

    const counts = body.tables && typeof body.tables === 'object' ? (body.tables as Record<string, unknown>) : {}
    for (const [table, raw] of Object.entries(counts)) {
      if (!tables.has(table)) continue
      const people = Math.min(30, Math.max(0, Math.floor(Number(raw)) || 0))
      const before = occ.get(table)
      let since = before?.since ?? null
      let emptySince = before?.empty_since ?? null
      if (people > 0) {
        if (!since) since = now
        emptySince = null
      } else if (since) {
        // empty after a stay. One missed detection must not end it, so the table closes only after a few quiet minutes
        emptySince ??= now
        if (now - emptySince >= EMPTY_CLOSE_MS) {
          list.push(stmt(c.env, 'INSERT INTO table_visits (id, branch_id, table_id, start, end, peak) VALUES (?, ?, ?, ?, ?, ?)', timeId('tv', now), branchId, table, since, emptySince, Math.max(before?.people ?? 1, 1)))
          list.push(...closeTableStmts(c.env, branchId, table, 'empty'))
          // guests who left without paying: the waiter is told, with the table number
          if (await unpaidAt(c.env, branchId, table)) {
            list.push(stmt(c.env, `INSERT OR IGNORE INTO table_calls (branch_id, table_id, kind, ts) VALUES (?, ?, 'unpaid', ?)`, branchId, table, now))
            list.push(emit(c.env, branchId, 'table.call', { table, kind: 'unpaid' }))
          }
          since = null
          emptySince = null
          changed = true
        }
      }
      if ((before?.people ?? 0) !== people) changed = true
      list.push(stmt(c.env, 'INSERT INTO occupancy (branch_id, table_id, people, ts, camera, since, empty_since) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(branch_id, table_id) DO UPDATE SET people = excluded.people, ts = excluded.ts, camera = excluded.camera, since = excluded.since, empty_since = excluded.empty_since',
        branchId, table, people, now, camera, since, emptySince))
    }

    // a report already seen (a retry) must not count the same people at the door twice
    const door = body.entrance && typeof body.entrance === 'object' ? (body.entrance as Record<string, unknown>) : null
    if (door && fresh) {
      const day = (await clockOf(c.env)).dayKey(now)
      const inn = Math.min(200, Math.max(0, Math.floor(Number(door.in)) || 0))
      const out = Math.min(200, Math.max(0, Math.floor(Number(door.out)) || 0))
      if (inn || out) list.push(stmt(c.env, 'INSERT INTO visits (branch_id, day, entered, left_count) VALUES (?, ?, ?, ?) ON CONFLICT(branch_id, day) DO UPDATE SET entered = entered + excluded.entered, left_count = left_count + excluded.left_count', branchId, day, inn, out))
    }

    const left = body.left && typeof body.left === 'object' ? (body.left as Record<string, unknown>) : {}
    const found: { table: string; objects: string[] }[] = []
    for (const [table, raw] of Object.entries(left)) {
      const objects = (Array.isArray(raw) ? raw : []).map(String).filter(o => (LOSABLE as readonly string[]).includes(o))
      if (tables.has(table) && objects.length) found.push({ table, objects: [...new Set(objects)] })
    }
    for (const f of found) {
      // one alert per table at a time; it stays until the waiter marks it returned or dismissed
      if (await first(c.env, `SELECT 1 FROM lost_items WHERE branch_id = ? AND table_id = ? AND status = 'open'`, branchId, f.table)) continue
      const last = await first<{ member_id: string | null }>(c.env, 'SELECT member_id FROM orders WHERE branch_id = ? AND table_id = ? AND cancelled = 0 AND ts > ? ORDER BY ts DESC LIMIT 1', branchId, f.table, now - 4 * 3_600_000)
      const id = timeId('lost', now)
      list.push(stmt(c.env, 'INSERT INTO lost_items (id, branch_id, table_id, ts, objects, member_id, notified) VALUES (?, ?, ?, ?, ?, ?, ?)', id, branchId, f.table, now, JSON.stringify(f.objects), last?.member_id ?? null, last?.member_id ? 1 : 0))
      list.push(emit(c.env, branchId, 'lost.item', { table: f.table, objects: f.objects }))
      changed = true
      // the guest of the table's last order is told, by SMS, that something of theirs was left
      if (last?.member_id) {
        const member = await getCustomer(c.env, last.member_id)
        const branch = await getBranch(c.env, branchId)
        const i = member.lang === 'en' ? 1 : 0
        const things = f.objects.map(o => OBJECT_NAMES[o]?.[i] ?? o).join(member.lang === 'en' ? ', ' : '، ')
        c.exec.waitUntil(sendSms(c.env, member.phone, texts.lostItem(member.lang, things, f.table, i ? branch.name_en : branch.name_ar)).then(res =>
          c.env.DB.prepare('INSERT INTO messages (id, member_id, channel, source, ref, ts, ok, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(timeId('msg'), member.id, 'sms', 'lost', id, Date.now(), res.ok ? 1 : 0, res.error ?? null).run()))
      }
    }
    if (changed) list.push(bump(c.env, branchId))
    await batch(c.env, list)
    return json({ ok: true })
  })

  /** A table's physical call button opens this link. Only the branch's own key is accepted. */
  r.get('/api/call', async c => {
    const branchId = text(c.url.searchParams.get('b'), 40)
    const table = text(c.url.searchParams.get('table'), 16)
    const branch = await getBranch(c.env, branchId)
    if (!safeEqual(text(c.url.searchParams.get('key'), 80), branch.call_key)) fail(403, 'wrong key')
    if (!(await first(c.env, 'SELECT 1 FROM branch_tables WHERE branch_id = ? AND id = ?', branchId, table))) fail(400, 'unknown table')
    const now = Date.now()
    const already = await first(c.env, `SELECT 1 FROM table_calls WHERE branch_id = ? AND table_id = ? AND kind = 'button'`, branchId, table)
    await batch(c.env, [
      stmt(c.env, 'INSERT INTO button_presses (branch_id, table_id, ts) VALUES (?, ?, ?) ON CONFLICT(branch_id, table_id) DO UPDATE SET ts = excluded.ts', branchId, table, now),
      ...(already ? [] : [
        stmt(c.env, `INSERT INTO table_calls (branch_id, table_id, kind, ts) VALUES (?, ?, 'button', ?)`, branchId, table, now),
        emit(c.env, branchId, 'table.call', { table, kind: 'button' }),
        bump(c.env, branchId)
      ])
    ])
    return json({ ok: true, already: !!already })
  })
}
