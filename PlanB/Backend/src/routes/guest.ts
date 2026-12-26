import { subscription } from '../lib/subscription.ts'
import { COUNTER, isTableId, timeId } from '../../../Shared/ids.ts'
import { audit } from '../store/audit.ts'
import { FEEDBACK_TAG_IDS } from '../../../Shared/feedback.ts'
import { loyaltyOf } from '../../../Shared/customers/logic.ts'
import { isOpen } from '../../../Shared/orders/types.ts'
import { GUEST_CALL_KINDS, type CallKind } from '../../../Shared/tables/types.ts'
import type { Env } from '../env.ts'
import { optionalCustomer, requireCustomer } from '../lib/auth.ts'
import { all, batch, first, stmt } from '../lib/db.ts'
import { fail, json, list, num, readJson, text, versioned, type Router } from '../lib/http.ts'
import { ipOf, limit } from '../lib/rate.ts'
import { getSettings, payAllowed } from '../lib/settings.ts'
import { smsReady } from '../messaging/sms.ts'
import { bump, emit, getBranch, listBranches, publicBranch, tablesOf } from '../store/branch.ts'
import { getCustomer, parseProfile, updateCustomer } from '../store/customers.ts'
import { menuFor } from '../store/menu.ts'
import { cancelOrder, createOrder, etaMinutes, memberOrders, orderRow, toOrder, VOUCH_MS } from '../store/orders.ts'
import { joinTable, MAX_UNPAID, positionOf, requireNear, requireTableSession, unpaidOf } from '../store/presence.ts'
import { pairModel } from '../store/suggest.ts'
import { walletLinks, walletReady } from '../wallet/index.ts'
import { claimUnit, getBill, requestBill, setSplit } from '../store/bills.ts'

/* What the guest's app (Client) asks for: the menu, their account, their orders, the table, the table session. */


export function guestRoutes(r: Router<Env>) {
  /**
   * For an uptime monitor (UptimeRobot and the like): 200 when the Worker and the database answer, 503
   * when the database does not. `sms` says whether sign-in codes can go out.
   */
  r.get('/api/health', async c => {
    let db = false
    try { db = !!(await first(c.env, 'SELECT 1 AS ok')) } catch (e) { console.error('health: database', e) }
    return json({ ok: db, db, sms: smsReady(c.env), ts: Date.now() }, db ? 200 : 503)
  })

  /** Everything the guest's app needs to start: the branch it was opened at, the others, and the chain's settings. */
  r.get('/api/public/config', async c => {
    const branches = await listBranches(c.env)
    const want = c.url.searchParams.get('b')
    const branch = branches.find(b => b.id === want) ?? branches[0] ?? null
    const s = await getSettings(c.env)
    return json({
      branch: branch ? publicBranch(branch) : null,
      branches: branches.map(publicBranch),
      tables: branch ? await tablesOf(c.env, branch.id) : [],
      settings: { currency: s.currency, taxRate: s.taxRate, openHour: s.openHour, closeHour: s.closeHour, tz: s.tz, cliqAlias: s.cliqAlias },
      brand: s.brand,
      // the guest's phone is asked for its position only when the branch has one and the owner wants the check
      presence: { locate: !!branch && branch.lat !== null && branch.lng !== null && s.presenceRadius > 0, radius: s.presenceRadius, minutes: s.tableSessionMinutes },
      sms: smsReady(c.env),
      wallet: walletReady(c.env)
    })
  })

  r.get('/api/menu', async c => {
    const b = c.url.searchParams.get('b')
    const menu = await menuFor(c.env, b)
    return versioned(c.req, `${menu.rev}-${hash(menu.soldOut.join(','))}`, () => menu)
  })

  /** What this branch's guests order together, as counts: the guest's app offers "goes well with your order" from it. */
  r.get('/api/suggest', async c => {
    const branch = await getBranch(c.env, text(c.url.searchParams.get('b'), 40))
    const { ts, model } = await pairModel(c.env, branch.id)
    return versioned(c.req, `s${ts}`, () => model)
  })

  /** A guest opened the app from a table's sticker. Counted for the owner (visits per table). */
  r.post('/api/scan', async c => {
    const body = await readJson(c.req)
    const branch = await getBranch(c.env, text(body.b, 40))
    const table = isTableId(body.t) ? (body.t as string) : null
    await limit(c.env, `scan:${ipOf(c.env, c.req)}`, 30, 60 * 60_000)
    const member = await optionalCustomer(c)
    await batch(c.env, [
      stmt(c.env, 'INSERT INTO scans (id, branch_id, table_id, member_id, ts) VALUES (?, ?, ?, ?, ?)', timeId('sc'), branch.id, table, member, Date.now()),
      emit(c.env, branch.id, 'scan', { table })
    ])
    return json({ ok: true })
  })

  /** An anonymous note from the table: no name, no account. */
  r.post('/api/feedback', async c => {
    const body = await readJson(c.req)
    const branch = await getBranch(c.env, text(body.b, 40))
    const rating = num(body.rating, 1, 5)
    if (rating === null) fail(400, 'rating 1 to 5')
    await limit(c.env, `fb:${ipOf(c.env, c.req)}`, 5, 60 * 60_000)
    const table = isTableId(body.t) ? (body.t as string) : null
    await batch(c.env, [
      stmt(c.env, 'INSERT INTO feedback (id, branch_id, table_id, ts, rating, tags, text) VALUES (?, ?, ?, ?, ?, ?, ?)',
        timeId('fb'), branch.id, table, Date.now(), Math.round(rating!), JSON.stringify(list(body.tags, FEEDBACK_TAG_IDS)), text(body.text, 600) || null),
      emit(c.env, branch.id, 'feedback', { table, rating })
    ])
    return json({ ok: true })
  })

  /**
   * The guest is at a table (they scanned its sticker): this opens their table session, after the
   * checks in store/presence.ts. Without a session they can neither order nor call the waiter.
   */
  r.post('/api/table/join', async c => {
    const member = await requireCustomer(c)
    const body = await readJson(c.req)
    const branch = await getBranch(c.env, text(body.b, 40))
    const table = text(body.t, 16) || COUNTER
    if (table !== COUNTER && !isTableId(table)) fail(400, 'unknown table')
    await limit(c.env, `join:${member}`, 30, 10 * 60_000)
    const lat = num(body.lat, -90, 90)
    const lng = num(body.lng, -180, 180)
    const pos = lat !== null && lng !== null ? { lat, lng, accuracy: num(body.acc, 0, 100000) ?? undefined } : null
    const { expires, state } = await joinTable(c.env, member, branch.id, table, pos, text(body.k, 32))
    return json({ ok: true, expires, state })
  })

  /**
   * What the phones seated at a table are asked: orders from a phone that joined after them, waiting for
   * "yes, ours" or "not ours". A phone that is itself new sees only its own orders that wait.
   */
  r.get('/api/table/asks', async c => {
    const member = await requireCustomer(c)
    const branch = await getBranch(c.env, text(c.url.searchParams.get('b'), 40))
    const table = text(c.url.searchParams.get('t'), 16)
    if (!isTableId(table)) fail(400, 'unknown table')
    const state = await requireTableSession(c.env, member, branch.id, table)
    const rows = await all<{ id: string; no: number; ts: number; lines: string; total: number; guest: string | null; member_id: string | null }>(c.env,
      `SELECT id, no, ts, lines, total, guest, member_id FROM orders WHERE branch_id = ? AND table_id = ? AND vouch = 'ask' AND cancelled = 0 AND held = 1 ORDER BY ts`, branch.id, table)
    const view = (r: typeof rows[number]) => ({
      id: r.id, no: r.no, ts: r.ts, total: r.total,
      // the guest's app names each line from its menu
      lines: (JSON.parse(r.lines || '[]') as { id: string; qty: number; size?: string }[]).map(l => ({ id: l.id, qty: l.qty, ...(l.size ? { size: l.size } : {}) })),
      // a first name helps the table know their friend; no phone number is shown
      name: (() => { try { return String((JSON.parse(r.guest || '{}') as { name?: string }).name ?? '').split(' ')[0].slice(0, 20) } catch { return '' } })()
    })
    return json({
      state, waitMs: VOUCH_MS,
      asks: state === 'ok' ? rows.filter(r => r.member_id !== member).map(view) : [],
      mine: rows.filter(r => r.member_id === member).map(r => r.id)
    })
  })

  /** A phone seated at the table answers for a new phone's order: "yes, ours" seats that phone too, "not ours" cancels it. */
  r.post('/api/table/vouch', async c => {
    const member = await requireCustomer(c)
    const body = await readJson(c.req)
    const branch = await getBranch(c.env, text(body.b, 40))
    const table = text(body.t, 16)
    if (!isTableId(table)) fail(400, 'unknown table')
    if ((await requireTableSession(c.env, member, branch.id, table)) !== 'ok') fail(403, 'not seated')
    await limit(c.env, `vouch:${branch.id}:${table}:${member}`, 60, 10 * 60_000)
    const row = await orderRow(c.env, text(body.order, 64))
    if (!row || row.branch_id !== branch.id || row.table_id !== table || row.member_id === member) fail(404, 'unknown order')
    if (row!.vouch !== 'ask' || row!.cancelled) return json({ ok: true, already: true, order: toOrder(row!) })
    const yes = body.yes === true
    if (yes) {
      await batch(c.env, [
        stmt(c.env, `UPDATE orders SET vouch = 'yes' WHERE id = ?`, row!.id),
        // one "yes" seats the new phone: its next orders go straight to the cashier
        stmt(c.env, `UPDATE table_sessions SET state = 'ok' WHERE member_id = ? AND branch_id = ? AND table_id = ? AND state = 'new'`, row!.member_id, branch.id, table),
        emit(c.env, branch.id, 'order.vouch', { id: row!.id, no: row!.no, table, yes: true }),
        bump(c.env, branch.id)
      ])
    } else {
      await batch(c.env, [
        stmt(c.env, `UPDATE orders SET vouch = 'no' WHERE id = ?`, row!.id),
        // "not ours": this phone orders nothing more at this visit, and its other waiting orders go too
        stmt(c.env, `UPDATE table_sessions SET state = 'out' WHERE member_id = ? AND branch_id = ? AND table_id = ?`, row!.member_id, branch.id, table),
        emit(c.env, branch.id, 'order.vouch', { id: row!.id, no: row!.no, table, yes: false })
      ])
      const others = await all<{ id: string }>(c.env, `SELECT id FROM orders WHERE branch_id = ? AND table_id = ? AND member_id = ? AND vouch = 'ask' AND cancelled = 0`, branch.id, table, row!.member_id)
      for (const o of [row!, ...others.filter(o => o.id !== row!.id)]) {
        await cancelOrder(c.env, branch.id, o.id, { actor: `guest:${member}`, name: null, reason: 'not ours (table)' })
      }
    }
    return json({ ok: true, order: toOrder((await orderRow(c.env, row!.id))!) })
  })

  /** The table's quick buttons: the waiter, the bill, water, cutlery. The waiter's screen shows them with the table number. */
  r.post('/api/table/request', async c => {
    const member = await requireCustomer(c)
    const body = await readJson(c.req)
    const branch = await getBranch(c.env, text(body.b, 40))
    const table = text(body.t, 16)
    const kind = (GUEST_CALL_KINDS as readonly string[]).includes(String(body.kind)) ? (body.kind as CallKind) : fail(400, 'bad request kind')
    if (!(await first(c.env, 'SELECT 1 FROM branch_tables WHERE branch_id = ? AND id = ?', branch.id, table))) fail(400, 'unknown table')
    await requireTableSession(c.env, member, branch.id, table)
    await limit(c.env, `call:${branch.id}:${table}:${member}`, 8, 10 * 60_000)
    const now = Date.now()
    const already = await first(c.env, 'SELECT 1 FROM table_calls WHERE branch_id = ? AND table_id = ? AND kind = ?', branch.id, table, kind)
    if (!already) {
      await batch(c.env, [
        stmt(c.env, 'INSERT INTO table_calls (branch_id, table_id, kind, ts, member_id) VALUES (?, ?, ?, ?, ?)', branch.id, table, kind, now, member),
        emit(c.env, branch.id, 'table.call', { table, kind }),
        bump(c.env, branch.id)
      ])
    }
    return json({ ok: true, already: !!already })
  })

  /**
   * The table's shared bill: every guest who scanned this table sees its unpaid orders, how it is split
   * and what their own share is. Only from a live table session, so a stranger with the link sees nothing.
   */
  r.get('/api/table/bill', async c => {
    const member = await requireCustomer(c)
    const branch = await getBranch(c.env, text(c.url.searchParams.get('b'), 40))
    const table = text(c.url.searchParams.get('t'), 16)
    if (!isTableId(table)) fail(400, 'unknown table')
    await requireTableSession(c.env, member, branch.id, table)
    return json({ me: member, bill: await getBill(c.env, branch.id, table) })
  })

  /** A guest changes the split, claims an item they had, or asks for the bill (cash or card). */
  r.post('/api/table/bill', async c => {
    const member = await requireCustomer(c)
    const body = await readJson(c.req)
    const branch = await getBranch(c.env, text(body.b, 40))
    const table = text(body.t, 16)
    if (!isTableId(table)) fail(400, 'unknown table')
    await requireTableSession(c.env, member, branch.id, table)
    await limit(c.env, `bill:${branch.id}:${table}:${member}`, 120, 10 * 60_000)
    let bill
    if (body.claim && typeof body.claim === 'object') {
      const cl = body.claim as Record<string, unknown>
      bill = await claimUnit(c.env, branch.id, table, member, text(cl.unit, 120), cl.on !== false)
    } else if (body.request === 'cash' || body.request === 'card' || (body.request === 'room' && await payAllowed(c.env, 'room'))) {
      const me = await getCustomer(c.env, member)
      bill = await requestBill(c.env, branch.id, table, member, me.name, body.request)
    } else {
      bill = await setSplit(c.env, branch.id, table, body.mode, body.people)
    }
    return json({ ok: true, me: member, bill })
  })

  /* ---------- the signed-in guest ---------- */

  r.get('/api/me', async c => {
    const id = await requireCustomer(c)
    const customer = await getCustomer(c.env, id)
    return json({ customer, card: loyaltyOf(customer), wallet: await walletLinks(c.env, id) })
  })

  r.put('/api/me', async c => {
    const id = await requireCustomer(c)
    const customer = await updateCustomer(c.env, id, parseProfile(await readJson(c.req)))
    return json({ customer, card: loyaltyOf(customer) })
  })

  /**
   * The guest deletes their account. Their name, phone, birthday, allergies and preferences are wiped
   * at once and every session ends. Orders stay for the café's accounts, with no name on them.
   */
  r.del('/api/me', async c => {
    const id = await requireCustomer(c)
    const body = await readJson(c.req)
    if (body.confirm !== 'delete') fail(400, 'confirm')
    await batch(c.env, [
      stmt(c.env, `UPDATE customers SET phone = ?, name = '', birthday = NULL, allergies = '[]', severe = '[]', diets = '[]', dislikes = '[]', note = NULL,
        milk = NULL, sweet = NULL, marketing = 0, last_branch = NULL WHERE id = ?`, `deleted:${id}`, id),
      stmt(c.env, 'UPDATE orders SET guest = NULL WHERE member_id = ?', id),
      stmt(c.env, `DELETE FROM sessions WHERE kind = 'customer' AND subject = ?`, id),
      stmt(c.env, 'DELETE FROM table_sessions WHERE member_id = ?', id),
      stmt(c.env, 'DELETE FROM passes WHERE member_id = ?', id),
      stmt(c.env, 'DELETE FROM apple_registrations WHERE serial = ?', id),
      audit(c.env, null, `guest:${id}`, null, 'guest.deleted', {})
    ])
    return json({ ok: true })
  })

  r.get('/api/me/orders', async c => {
    const id = await requireCustomer(c)
    return json({ orders: await memberOrders(c.env, id, 40) })
  })

  /** The guest's open orders with how long they will take, and a finished one still waiting for a rating. */
  r.get('/api/me/orders/active', async c => {
    const id = await requireCustomer(c)
    const recent = (await memberOrders(c.env, id, 10)).filter(o => o.ts > Date.now() - 12 * 3_600_000)
    const open = recent.filter(isOpen)
    const withEta = await Promise.all(open.map(async o => ({ ...o, eta: await etaMinutes(c.env, o) })))
    const doneIds = recent.filter(o => !o.cancelled && o.status === 'done').map(o => o.id)
    const reviewed = doneIds.length ? new Set((await all<{ order_id: string }>(c.env, `SELECT order_id FROM reviews WHERE order_id IN (SELECT value FROM json_each(?))`, JSON.stringify(doneIds))).map(r => r.order_id)) : new Set()
    const toRate = recent.find(o => doneIds.includes(o.id) && !reviewed.has(o.id) && (o.doneTs ?? o.ts) > Date.now() - 3 * 3_600_000) ?? null
    return json({ orders: withEta, toRate })
  })

  /**
   * The guest orders from their table, or from the counter to take away. It needs a live table session
   * (they are there), and an account that is not blocked and has not left orders unpaid. The order goes
   * to the kitchen at once and to the waiter as "collect payment"; the guest pays the waiter at the table.
   */
  r.post('/api/me/orders', async c => {
    const id = await requireCustomer(c)
    const body = await readJson(c.req)
    const branch = await getBranch(c.env, text(body.b, 40))
    const member = await getCustomer(c.env, id)
    if (member.blocked) fail(403, 'blocked')
    // the restaurant's subscription ran out (past its grace days): ordering from the phone stops, the till still works
    if ((await subscription(c.env))?.state === 'suspended') fail(402, 'subscription')
    const table = text(body.table, 16) || COUNTER
    const seat = await requireTableSession(c.env, id, branch.id, table)
    // still inside the café now, not only when the table was opened
    requireNear(branch, (await getSettings(c.env)).presenceRadius, positionOf(body))
    await limit(c.env, `order:${id}`, 10, 10 * 60_000)
    if ((await unpaidOf(c.env, id)) >= MAX_UNPAID) fail(429, 'unpaid orders', { max: MAX_UNPAID })
    // a phone that joined an open table: the phones already seated there are asked whether this order is theirs
    const res = await createOrder(c.env, branch.id, { ...body, table, takeaway: table === COUNTER, pay: undefined }, 'guest', member, seat === 'new' ? { vouch: 'ask' } : {})
    return json({ ok: true, ...res })
  })

  /** Only the waiter marks an order handed over (the waiter's screen, with their PIN); the guest's phone cannot. */
  r.post('/api/me/orders/:id/collected', async c => {
    await requireCustomer(c)
    return fail(403, 'waiter only')
  })

  /** The guest changes their mind: only while nothing has been started and nothing paid. */
  r.post('/api/me/orders/:id/cancel', async c => {
    const member = await requireCustomer(c)
    const row = await orderRow(c.env, c.params.id)
    if (!row || row.member_id !== member) fail(404, 'unknown order')
    if (row!.cancelled) return json({ ok: true, order: toOrder(row!) })
    if (row!.status !== 'received' || row!.paid) fail(409, 'too late')
    const order = await cancelOrder(c.env, row!.branch_id, row!.id, { actor: `guest:${member}`, name: null })
    return json({ ok: true, order })
  })

  /** A rating of one finished order, by its guest. */
  r.post('/api/me/orders/:id/review', async c => {
    const member = await requireCustomer(c)
    const row = await orderRow(c.env, c.params.id)
    if (!row || row.member_id !== member) fail(404, 'unknown order')
    const body = await readJson(c.req)
    const rating = num(body.rating, 1, 5)
    if (rating === null) fail(400, 'rating 1 to 5')
    if (row!.cancelled || row!.status !== 'done') fail(409, 'not finished')
    const o = toOrder(row!)
    await batch(c.env, [
      stmt(c.env, 'INSERT INTO reviews (id, branch_id, order_id, member_id, table_id, ts, rating, tags, text) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(order_id) DO UPDATE SET rating = excluded.rating, tags = excluded.tags, text = excluded.text, ts = excluded.ts',
        timeId('rv'), o.branchId, o.id, member, o.table, Date.now(), Math.round(rating!), JSON.stringify(list(body.tags, FEEDBACK_TAG_IDS)), text(body.text, 600) || null),
      emit(c.env, o.branchId, 'review', { table: o.table, rating, no: o.no })
    ])
    return json({ ok: true })
  })
}

/** A short, stable fingerprint of a string, for version tags. */
function hash(s: string): string {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}

