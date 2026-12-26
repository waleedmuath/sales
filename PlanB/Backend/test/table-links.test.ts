import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp, newOrder } from './harness.ts'
import { IDLE_MS } from '../src/store/presence.ts'

const order = (app: Awaited<ReturnType<typeof createApp>>, token: string, id: string) =>
  app.call('POST', '/api/me/orders', { token, body: newOrder(id) })
const event = (app: Awaited<ReturnType<typeof createApp>>, token: string, type: string, payload: Record<string, unknown>) =>
  app.call('POST', '/api/events', { token, body: { type, payload } })

test('the printed link (no key) or a wrong key waits for the waiter; the staff link seats at once', async () => {
  const app = await createApp()
  const guest = await app.signIn()
  const plain = await app.call('POST', '/api/table/join', { token: guest, body: { b: 'test', t: '05' } })
  assert.equal(plain.status, 200)
  assert.equal(plain.body.state, 'seat')
  assert.equal((await order(app, guest, 'order-l000')).body.error, 'wait waiter')
  assert.equal((await app.join(guest, '05', { k: 'deadbeef' })).body.state, 'seat')
  assert.equal((await app.join(guest)).body.state, 'ok')
})

test('within one visit the guest leaves, comes back on the same link and orders onto the same check', async () => {
  const app = await createApp()
  const guest = await app.signIn()
  const k = app.linkKey('05')!
  assert.equal((await app.join(guest, '05', { k })).status, 200)
  assert.equal((await order(app, guest, 'order-l001')).status, 200)
  // the page is closed and opened again on the same link
  assert.equal((await app.join(guest, '05', { k })).status, 200)
  assert.equal((await order(app, guest, 'order-l002')).status, 200)
  const bill = await app.call('GET', '/api/table/bill?b=test&t=05', { token: guest })
  assert.equal(bill.status, 200)
})

test('paying the whole check ends the visit: the old link is refused until the staff open the table again', async () => {
  const app = await createApp()
  const guest = await app.signIn()
  const screen = await app.pairScreen()
  const k = app.linkKey('05')!
  await app.join(guest, '05', { k })
  assert.equal((await order(app, guest, 'order-l010')).status, 200)
  assert.equal((await event(app, screen, 'order.release', { id: 'order-l010' })).status, 200)
  assert.equal((await event(app, screen, 'bill.pay', { table: '05', share: 'all', pay: 'cash' })).status, 200)

  assert.equal(app.linkKey('05'), undefined, 'the table is closed')
  assert.equal((await order(app, guest, 'order-l011')).body.error, 'scan table')
  assert.equal((await app.join(guest, '05', { k })).body.state, 'seat', 'a closed table waits for the waiter')
  assert.equal((await order(app, guest, 'order-l011')).body.error, 'wait waiter')

  const opened = await event(app, screen, 'table.open', { table: '05' })
  assert.equal(opened.status, 200)
  assert.notEqual(opened.body.key, k)
  // opening the table let in the phone that was waiting
  assert.equal((await app.join(guest, '05', { k })).body.state, 'ok')
  assert.equal((await app.join(guest, '05', { k: opened.body.key })).status, 200)
  assert.equal((await order(app, guest, 'order-l012')).status, 200)

  const links = await app.call('GET', '/api/staff/table-links', { token: screen })
  assert.equal(links.body.tables.find((t: { table: string }) => t.table === '05').key, opened.body.key)
})

test('a part payment keeps the table open', async () => {
  const app = await createApp()
  const a = await app.signIn()
  const screen = await app.pairScreen()
  await app.join(a)
  await order(app, a, 'order-l020')
  await event(app, screen, 'order.release', { id: 'order-l020' })
  await event(app, screen, 'bill.split', { table: '05', mode: 'equal', people: 2 })
  assert.equal((await event(app, screen, 'bill.pay', { table: '05', share: 'p1', pay: 'cash' })).status, 200)
  assert.ok(app.linkKey('05'), 'still open')
})

test('six hours with nothing at the table close it by itself', async () => {
  const app = await createApp()
  const guest = await app.signIn()
  const k = app.linkKey('05')!
  await app.join(guest, '05', { k })
  const past = Date.now() - IDLE_MS - 60_000
  app.db.raw.prepare(`UPDATE table_sessions SET expires = ? WHERE table_id = '05'`).run(past)
  app.db.raw.prepare(`UPDATE branch_tables SET last_seen = ? WHERE id = '05'`).run(past)
  assert.equal((await order(app, guest, 'order-l030')).body.error, 'scan table')
  assert.equal((await app.join(guest, '05', { k })).body.state, 'seat', 'closed: a new visit, the waiter lets the phone in')
})

test('after an hour away the guest\'s session renews by itself on the same link while the table is open', async () => {
  const app = await createApp()
  const guest = await app.signIn()
  const k = app.linkKey('05')!
  await app.join(guest, '05', { k })
  assert.equal((await order(app, guest, 'order-l040')).status, 200)
  // an hour and a bit later: the session ran out, the table did not
  app.db.raw.prepare(`UPDATE table_sessions SET expires = ? WHERE table_id = '05'`).run(Date.now() - 60_000)
  app.db.raw.prepare(`UPDATE branch_tables SET last_seen = ? WHERE id = '05'`).run(Date.now() - 70 * 60_000)
  assert.equal((await order(app, guest, 'order-l041')).body.error, 'scan table')
  assert.equal((await app.join(guest, '05', { k })).status, 200)
  assert.equal((await order(app, guest, 'order-l042')).status, 200)
})
