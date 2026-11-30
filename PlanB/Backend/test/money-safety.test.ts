import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lockMs } from '../src/lib/auth.ts'
import { createApp, newOrder, type App } from './harness.ts'

const MANAGER = { staffId: 'st-test-manager', pin: '1234' }
const CASHIER = { staffId: 'st-test-cashier', pin: '2345' }
const event = (app: App, token: string, type: string, payload: object) => app.call('POST', '/api/events', { token, body: { type, payload } })
const till = (id: string, extra: object = {}) => ({ id, table: 'counter', takeaway: true, lines: [{ id: 'cappuccino', qty: 1 }], ...extra })

test('a real deploy refuses every fixed test login', async () => {
  const app = await createApp()
  for (const token of ['dev-owner-token', 'dev-staff-token', 'dev-customer-token', 'dev-camera-token']) {
    assert.equal((await app.call('GET', '/api/admin/me', { token })).status, 401, token)
    assert.equal((await app.call('GET', '/api/orders', { token })).status, 401, token)
    assert.equal((await app.call('GET', '/api/me', { token })).status, 401, token)
  }
  // the seeded pairing code works once like any other, and gives a real session, not the test one
  const first = await app.call('POST', '/api/devices/pair', { body: { code: '111111' } })
  assert.equal(first.status, 200)
  assert.notEqual(first.body.token, 'dev-staff-token')
  assert.equal((await app.call('POST', '/api/devices/pair', { body: { code: '' } })).status, 403)
})

test('the test guest gets no way round the table session', async () => {
  const app = await createApp()
  const guest = await app.signIn() // the seeded guest, whose id is TESTCARD
  assert.equal((await app.call('GET', '/api/me', { token: guest })).body.customer.id, 'TESTCARD')
  assert.equal((await app.call('POST', '/api/me/orders', { token: guest, body: newOrder('order-tc-01') })).status, 403)
  assert.equal((await app.call('GET', '/api/table/bill?b=test&t=05', { token: guest })).status, 403)
})

test('an unpaid order nobody has started can be taken back at the till, and the record says which screen did it', async () => {
  const app = await createApp()
  const guest = await app.signIn()
  await app.join(guest)
  await app.call('POST', '/api/me/orders', { token: guest, body: newOrder('order-ms-01') })
  const screen = await app.pairScreen()
  const r = await event(app, screen, 'order.cancelled', { id: 'order-ms-01' })
  assert.equal(r.status, 200)
  const row = app.db.raw.prepare(`SELECT cancelled_by FROM orders WHERE id = 'order-ms-01'`).get() as { cancelled_by: string }
  assert.match(row.cancelled_by, /^device:/)
})

test('a paid order is cancelled only with a manager PIN, and the owner sees who did it', async () => {
  const app = await createApp()
  const screen = await app.pairScreen()
  const made = await event(app, screen, 'order.created', till('order-ms-02', { pay: 'cash' }))
  assert.equal(made.status, 200)
  assert.equal(made.body.order.paid, true)

  const bare = await event(app, screen, 'order.cancelled', { id: 'order-ms-02' })
  assert.equal(bare.status, 403)
  assert.equal(bare.body.error, 'manager pin')
  assert.equal((await event(app, screen, 'order.cancelled', { id: 'order-ms-02', ...CASHIER })).status, 404, 'a cashier is not a manager')
  assert.equal((await event(app, screen, 'order.cancelled', { id: 'order-ms-02', ...MANAGER, pin: '0000' })).status, 403)
  const still = app.db.raw.prepare(`SELECT cancelled FROM orders WHERE id = 'order-ms-02'`).get() as { cancelled: number }
  assert.equal(still.cancelled, 0)

  const done = await event(app, screen, 'order.cancelled', { id: 'order-ms-02', ...MANAGER, reason: 'wrong drink' })
  assert.equal(done.status, 200)
  assert.equal(done.body.order.cancelled, true)

  const owner = await app.signInOwner()
  const log = await app.call('GET', '/api/admin/audit', { token: owner })
  assert.equal(log.status, 200)
  const line = log.body.lines.find((l: { action: string }) => l.action === 'order.cancelled')
  assert.equal(line.actor, 'st-test-manager')
  assert.equal(line.detail.paid, true)
  assert.equal(line.detail.reason, 'wrong drink')
  assert.ok(line.detail.total > 0)
})

test('an order the kitchen has started needs the manager too', async () => {
  const app = await createApp()
  const screen = await app.pairScreen()
  await event(app, screen, 'order.created', till('order-ms-03'))
  assert.equal((await event(app, screen, 'order.status', { id: 'order-ms-03', status: 'preparing' })).status, 200)
  assert.equal((await event(app, screen, 'order.cancelled', { id: 'order-ms-03' })).status, 403)
  assert.equal((await event(app, screen, 'order.cancelled', { id: 'order-ms-03', ...MANAGER })).status, 200)
})

test('a PIN that keeps being guessed locks for longer each time', async () => {
  assert.deepEqual([0, 1, 2, 3, 10].map(lockMs), [60_000, 120_000, 240_000, 480_000, 3_600_000])
  const app = await createApp()
  const screen = await app.pairScreen()
  const wrong = () => event(app, screen, 'auth.check', { ...MANAGER, pin: '0000' })
  for (let i = 0; i < 5; i++) assert.equal((await wrong()).status, 403)
  assert.equal((await event(app, screen, 'auth.check', MANAGER)).status, 429, 'locked, even with the right PIN')
  const one = app.db.raw.prepare(`SELECT locks, locked_until FROM staff WHERE id = 'st-test-manager'`).get() as { locks: number; locked_until: number }
  assert.equal(one.locks, 1)
  // the first lock runs out; five more wrong tries lock for twice as long
  app.db.raw.prepare(`UPDATE staff SET locked_until = 0 WHERE id = 'st-test-manager'`).run()
  const before = Date.now()
  for (let i = 0; i < 5; i++) await wrong()
  const two = app.db.raw.prepare(`SELECT locks, locked_until FROM staff WHERE id = 'st-test-manager'`).get() as { locks: number; locked_until: number }
  assert.equal(two.locks, 2)
  assert.ok(two.locked_until - before >= 119_000)
  // the right PIN after the lock clears the count
  app.db.raw.prepare(`UPDATE staff SET locked_until = 0 WHERE id = 'st-test-manager'`).run()
  assert.equal((await event(app, screen, 'auth.check', MANAGER)).status, 200)
  assert.equal((app.db.raw.prepare(`SELECT locks FROM staff WHERE id = 'st-test-manager'`).get() as { locks: number }).locks, 0)
})

test('a change of price is written down with the owner who made it', async () => {
  const app = await createApp()
  const owner = await app.signInOwner()
  const menu = (await app.call('GET', '/api/admin/menu', { token: owner })).body.menu ?? (await app.call('GET', '/api/admin/menu', { token: owner })).body
  const data = menu.data ?? menu
  const item = data.categories[0].items[0]
  const old = item.price
  item.price = old + 1
  const saved = await app.call('PUT', '/api/admin/menu', { token: owner, body: data })
  assert.equal(saved.status, 200)
  const log = await app.call('GET', '/api/admin/audit', { token: owner })
  const line = log.body.lines.find((l: { action: string }) => l.action === 'menu.saved')
  assert.deepEqual(line.detail.prices, [{ id: item.id, from: old, to: old + 1 }])
  assert.equal((await app.call('GET', '/api/admin/audit')).status, 401)
})

test('a guest can delete their account: the personal details go, the orders stay without a name', async () => {
  const app = await createApp()
  const guest = await app.signIn()
  await app.join(guest)
  await app.call('POST', '/api/me/orders', { token: guest, body: newOrder('order-del-01') })
  assert.equal((await app.call('DELETE', '/api/me', { token: guest, body: {} })).status, 400, 'asks to confirm')
  assert.equal((await app.call('DELETE', '/api/me', { token: guest, body: { confirm: 'delete' } })).status, 200)
  assert.equal((await app.call('GET', '/api/me', { token: guest })).status, 401, 'the session ended')
  const row = app.db.raw.prepare(`SELECT phone, name, birthday, allergies FROM customers WHERE id = 'TESTCARD'`).get() as Record<string, unknown>
  assert.deepEqual({ ...row }, { phone: 'deleted:TESTCARD', name: '', birthday: null, allergies: '[]' })
  const order = app.db.raw.prepare(`SELECT guest, total FROM orders WHERE id = 'order-del-01'`).get() as { guest: string | null; total: number }
  assert.equal(order.guest, null)
  assert.ok(order.total > 0)
  // the same phone can sign up again as a new guest
  const again = await app.call('POST', '/api/auth/code', { body: { phone: '+962790000002' } })
  assert.equal(again.status, 200)
})

test('the health check answers for an uptime monitor', async () => {
  const app = await createApp()
  const r = await app.call('GET', '/api/health')
  assert.equal(r.status, 200)
  assert.equal(r.body.db, true)
  assert.equal(r.body.sms, true)
})
