import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp, newOrder } from './harness.ts'

test('a guest cannot order or call the waiter without a table session', async () => {
  const app = await createApp()
  const guest = await app.signIn()
  const o = await app.call('POST', '/api/me/orders', { token: guest, body: newOrder('order-0001') })
  assert.equal(o.status, 403)
  assert.equal(o.body.error, 'scan table')
  const call = await app.call('POST', '/api/table/request', { token: guest, body: { b: 'test', t: '05', kind: 'waiter' } })
  assert.equal(call.status, 403)
  // not signed in at all
  assert.equal((await app.call('POST', '/api/table/join', { body: { b: 'test', t: '05' } })).status, 401)
})

test('with a table session the order reaches the kitchen, priced by the Backend', async () => {
  const app = await createApp()
  const guest = await app.signIn()
  assert.equal((await app.join(guest)).status, 200)

  const o = await app.call('POST', '/api/me/orders', { token: guest, body: { ...newOrder('order-0002'), lines: [{ id: 'cappuccino', qty: 2 }], total: 0.01 } })
  assert.equal(o.status, 200)
  assert.equal(o.body.order.table, '05')
  assert.ok(o.body.order.total > 0.01, 'a price sent by the app is ignored')

  const screen = await app.pairScreen()
  const board = await app.call('GET', '/api/orders', { token: screen })
  assert.ok(board.body.orders.some((x: { id: string }) => x.id === 'order-0002'))

  // a session is for one table
  const other = await app.call('POST', '/api/me/orders', { token: guest, body: newOrder('order-0003', '06') })
  assert.equal(other.status, 403)
})

test('an order id cannot be used to read or replace another guest’s order', async () => {
  const app = await createApp()
  const a = await app.signIn()
  await app.join(a)
  await app.call('POST', '/api/me/orders', { token: a, body: newOrder('order-0004') })

  await app.call('POST', '/api/auth/code', { body: { phone: '+962790000077' } })
  const v = await app.call('POST', '/api/auth/verify', { body: { phone: '+962790000077', code: app.sms.at(-1)!.code } })
  const reg = await app.call('POST', '/api/auth/register', { body: { phone: '+962790000077', ticket: v.body.ticket, name: 'Dana', birthday: '1992-02-02' } })
  await app.join(reg.body.token)
  const clash = await app.call('POST', '/api/me/orders', { token: reg.body.token, body: newOrder('order-0004') })
  assert.equal(clash.status, 409)
  assert.equal((await app.call('POST', '/api/me/orders/order-0004/cancel', { token: reg.body.token })).status, 404)
})

test('a guest may have only three unpaid orders open', async () => {
  const app = await createApp()
  const guest = await app.signIn()
  await app.join(guest)
  for (let i = 1; i <= 3; i++) assert.equal((await app.call('POST', '/api/me/orders', { token: guest, body: newOrder(`order-100${i}`) })).status, 200)
  assert.equal((await app.call('POST', '/api/me/orders', { token: guest, body: newOrder('order-1004') })).status, 429)
})

test('a blocked guest cannot join a table', async () => {
  const app = await createApp()
  const guest = await app.signIn()
  app.db.raw.prepare(`UPDATE customers SET blocked = 1 WHERE id = 'TESTCARD'`).run()
  assert.equal((await app.join(guest)).status, 403)
})

test('closing the table ends every session at it', async () => {
  const app = await createApp()
  const guest = await app.signIn()
  await app.join(guest)
  assert.equal((await app.call('POST', '/api/table/request', { token: guest, body: { b: 'test', t: '05', kind: 'waiter' } })).status, 200)

  // what the waiter's "close table" does: the table's epoch goes up
  app.db.raw.prepare(`UPDATE branch_tables SET epoch = epoch + 1 WHERE branch_id = 'test' AND id = '05'`).run()
  assert.equal((await app.call('POST', '/api/table/request', { token: guest, body: { b: 'test', t: '05', kind: 'water' } })).status, 403)
})

test('a table session that has run out stops working', async () => {
  const app = await createApp()
  const guest = await app.signIn()
  await app.join(guest)
  app.db.raw.prepare(`UPDATE table_sessions SET expires = ?`).run(Date.now() - 1)
  assert.equal((await app.call('POST', '/api/me/orders', { token: guest, body: newOrder('order-0005') })).status, 403)
})

test('the camera: a table seen empty is not opened; one with people is', async () => {
  const app = await createApp()
  const guest = await app.signIn()
  const seen = (people: number) => app.db.raw.prepare(`INSERT OR REPLACE INTO occupancy (branch_id, table_id, people, ts, camera) VALUES ('test', '05', ?, ?, 'cam')`).run(people, Date.now())
  seen(0)
  const closed = await app.join(guest)
  assert.equal(closed.status, 403)
  assert.equal(closed.body.error, 'table empty')
  seen(2)
  assert.equal((await app.join(guest)).status, 200)
})

test('the position check: no position, too far, and inside the café', async () => {
  const app = await createApp()
  const guest = await app.signIn()
  // the branch is at the origin of this test; the default radius is 150 m
  app.db.raw.prepare(`UPDATE branches SET lat = 31.95, lng = 35.91 WHERE id = 'test'`).run()

  const none = await app.join(guest)
  assert.equal(none.status, 403)
  assert.equal(none.body.error, 'location required')

  const far = await app.join(guest, '05', { lat: 31.96, lng: 35.91, acc: 10 })
  assert.equal(far.status, 403)
  assert.equal(far.body.error, 'too far')
  assert.ok(far.body.metres > 900)

  // a huge claimed accuracy radius does not buy a way in from far away (its doubt is capped at 100 m)
  assert.equal((await app.join(guest, '05', { lat: 31.96, lng: 35.91, acc: 100000 })).status, 403)

  assert.equal((await app.join(guest, '05', { lat: 31.9501, lng: 35.9101, acc: 15 })).status, 200)
})

test('the position is asked again with every order: opened inside, then gone home', async () => {
  const app = await createApp()
  const guest = await app.signIn()
  app.db.raw.prepare(`UPDATE branches SET lat = 31.95, lng = 35.91 WHERE id = 'test'`).run()
  const inside = { lat: 31.9501, lng: 35.9101, acc: 15 }
  assert.equal((await app.join(guest, '05', inside)).status, 200)

  // the table session is open, but an order with no position is refused
  const none = await app.call('POST', '/api/me/orders', { token: guest, body: newOrder('order-geo1') })
  assert.equal(none.status, 403)
  assert.equal(none.body.error, 'location required')

  // the same guest, now 2 km away, on the same live session: refused
  const home = await app.call('POST', '/api/me/orders', { token: guest, body: { ...newOrder('order-geo2'), lat: 31.968, lng: 35.91, acc: 20 } })
  assert.equal(home.status, 403)
  assert.equal(home.body.error, 'too far')

  // inside the café: the order goes
  const ok = await app.call('POST', '/api/me/orders', { token: guest, body: { ...newOrder('order-geo3'), ...inside } })
  assert.equal(ok.status, 200)

  // a branch with no position has no check
  app.db.raw.prepare(`UPDATE branches SET lat = NULL, lng = NULL WHERE id = 'test'`).run()
  assert.equal((await app.call('POST', '/api/me/orders', { token: guest, body: newOrder('order-geo4') })).status, 200)
})

test('a table that does not exist cannot be joined', async () => {
  const app = await createApp()
  const guest = await app.signIn()
  assert.equal((await app.join(guest, '99')).status, 400)
  assert.equal((await app.join(guest, '../etc')).status, 400)
})
