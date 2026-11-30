import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moveRefusal } from '../../Shared/orders/lifecycle.ts'
import { createApp, newOrder, type App } from './harness.ts'

/*
  Who moves an order, in this order only:
    guest orders → the cashier accepts (and takes the money) → kitchen: preparing → ready → the waiter hands it over.
  Only a waiter, with their own PIN, marks an order handed over. Not the cashier, the kitchen, a manager or the guest.
*/

const WAITER = { staffId: 'st-test-waiter', pin: '3456' }
const CASHIER = { staffId: 'st-test-cashier', pin: '2345' }
const MANAGER = { staffId: 'st-test-manager', pin: '1234' }
const KITCHEN = { staffId: 'st-test-kitchen', pin: '4567' }
const event = (app: App, token: string, type: string, payload: object) => app.call('POST', '/api/events', { token, body: { type, payload } })
const till = (id: string, extra: object = {}) => ({ id, table: '05', takeaway: false, lines: [{ id: 'cappuccino', qty: 1 }], ...extra })
const statusOf = (app: App, id: string) => (app.db.raw.prepare('SELECT status, held FROM orders WHERE id = ?').get(id) as { status: string; held: number })

async function readyOrder(app: App, screen: string, id: string) {
  assert.equal((await event(app, screen, 'order.created', till(id))).status, 200)
  assert.equal((await event(app, screen, 'order.status', { id, status: 'preparing' })).status, 200)
  assert.equal((await event(app, screen, 'order.status', { id, status: 'ready' })).status, 200)
}

test('the rules: kitchen up to ready, the waiter alone hands over a whole ready order, nothing moves it after', () => {
  const o = (status: 'received' | 'preparing' | 'ready' | 'done', extra = {}) => ({ status, ...extra })
  assert.equal(moveRefusal(o('received'), 'preparing', undefined, false), null)
  assert.equal(moveRefusal(o('preparing'), 'ready', undefined, false), null)
  assert.equal(moveRefusal(o('ready'), 'preparing', undefined, false), null, 'the kitchen can undo a mistaken ready')
  assert.equal(moveRefusal(o('ready'), 'done', undefined, false), 'waiter only')
  assert.equal(moveRefusal(o('ready'), 'done', undefined, true), null)
  assert.equal(moveRefusal(o('ready'), 'done', 'bar', true), 'whole order')
  assert.equal(moveRefusal(o('preparing'), 'done', undefined, true), 'not ready')
  assert.equal(moveRefusal(o('received', { held: true }), 'preparing', undefined, false), 'cashier first')
  assert.equal(moveRefusal(o('done'), 'ready', undefined, false), 'already delivered')
  assert.equal(moveRefusal(o('ready', { cancelled: true }), 'done', undefined, true), 'cancelled')
})

test('a guest order waits for the cashier: the kitchen cannot start it until the cashier sends it', async () => {
  const app = await createApp()
  const guest = await app.signIn()
  await app.join(guest)
  const placed = await app.call('POST', '/api/me/orders', { token: guest, body: newOrder('order-rl-01') })
  assert.equal(placed.status, 200)
  assert.equal(placed.body.order.held, true, 'every guest order goes to the cashier first')

  const screen = await app.pairScreen()
  const early = await event(app, screen, 'order.status', { id: 'order-rl-01', status: 'preparing' })
  assert.equal(early.status, 409)
  assert.equal(early.body.error, 'cashier first')

  // the cashier accepts it and takes the money, then the kitchen can work
  assert.equal((await event(app, screen, 'order.release', { id: 'order-rl-01' })).status, 200)
  assert.equal((await event(app, screen, 'order.paid', { id: 'order-rl-01', pay: 'card' })).status, 200)
  assert.equal((await event(app, screen, 'order.status', { id: 'order-rl-01', status: 'preparing' })).status, 200)
  assert.equal((await event(app, screen, 'order.status', { id: 'order-rl-01', status: 'ready' })).status, 200)
  assert.equal(statusOf(app, 'order-rl-01').status, 'ready')
})

test('only a waiter with their PIN marks an order handed over', async () => {
  const app = await createApp()
  const screen = await app.pairScreen()
  await readyOrder(app, screen, 'order-rl-02')

  const bare = await event(app, screen, 'order.status', { id: 'order-rl-02', status: 'done' })
  assert.equal(bare.status, 403, 'the cashier or kitchen screen, with nobody named')
  assert.equal(bare.body.error, 'waiter pin')
  for (const who of [CASHIER, MANAGER, KITCHEN]) {
    assert.equal((await event(app, screen, 'order.status', { id: 'order-rl-02', status: 'done', ...who })).status, 404, `${who.staffId} is not a waiter`)
  }
  assert.equal((await event(app, screen, 'order.status', { id: 'order-rl-02', status: 'done', ...WAITER, pin: '0000' })).status, 403, 'wrong PIN')
  assert.equal(statusOf(app, 'order-rl-02').status, 'ready', 'still waiting for the waiter')

  const ok = await event(app, screen, 'order.status', { id: 'order-rl-02', status: 'done', ...WAITER })
  assert.equal(ok.status, 200)
  assert.equal(ok.body.order.status, 'done')
  // a repeated tap changes nothing and is not an error
  assert.equal((await event(app, screen, 'order.status', { id: 'order-rl-02', status: 'done', ...WAITER })).status, 200)

  // the owner's record says which waiter handed it over
  const owner = await app.signInOwner()
  const log = await app.call('GET', '/api/admin/audit', { token: owner })
  const line = log.body.lines.find((l: { action: string }) => l.action === 'order.delivered')
  assert.equal(line.actor, 'st-test-waiter')
})

test('the waiter hands over only a ready order, and only the whole of it', async () => {
  const app = await createApp()
  const screen = await app.pairScreen()
  const made = await event(app, screen, 'order.created', till('order-rl-03'))
  const station = Object.keys(made.body.order.stations)[0]
  assert.equal((await event(app, screen, 'order.status', { id: 'order-rl-03', status: 'done', ...WAITER })).body.error, 'not ready')
  assert.equal((await event(app, screen, 'order.status', { id: 'order-rl-03', status: 'preparing' })).status, 200)
  assert.equal((await event(app, screen, 'order.status', { id: 'order-rl-03', status: 'done', ...WAITER })).status, 409)
  // the kitchen cannot hand over a station's part either
  assert.equal((await event(app, screen, 'order.status', { id: 'order-rl-03', status: 'done', station })).status, 403)
  assert.equal((await event(app, screen, 'order.status', { id: 'order-rl-03', status: 'ready', station })).status, 200)
  assert.equal((await event(app, screen, 'order.status', { id: 'order-rl-03', status: 'done', station, ...WAITER })).body.error, 'whole order')
  assert.equal(statusOf(app, 'order-rl-03').status, 'ready')
})

test('a handed over order stays handed over', async () => {
  const app = await createApp()
  const screen = await app.pairScreen()
  await readyOrder(app, screen, 'order-rl-04')
  assert.equal((await event(app, screen, 'order.status', { id: 'order-rl-04', status: 'done', ...WAITER })).status, 200)
  for (const status of ['ready', 'preparing', 'received']) {
    const r = await event(app, screen, 'order.status', { id: 'order-rl-04', status })
    assert.equal(r.status, 409, status)
    assert.equal(r.body.error, 'already delivered')
  }
  assert.equal(statusOf(app, 'order-rl-04').status, 'done')
})

test('the guest’s phone cannot mark an order collected', async () => {
  const app = await createApp()
  const guest = await app.signIn()
  await app.join(guest)
  await app.call('POST', '/api/me/orders', { token: guest, body: newOrder('order-rl-05') })
  const screen = await app.pairScreen()
  await event(app, screen, 'order.release', { id: 'order-rl-05' })
  await event(app, screen, 'order.status', { id: 'order-rl-05', status: 'ready' })
  assert.equal((await app.call('POST', '/api/me/orders/order-rl-05/collected', { token: guest, body: {} })).status, 403)
  assert.equal(statusOf(app, 'order-rl-05').status, 'ready')
})

test('the waiter screen checks its waiter once; other people are not waiters', async () => {
  const app = await createApp()
  const screen = await app.pairScreen()
  const ok = await event(app, screen, 'auth.check', { ...WAITER, role: 'waiter' })
  assert.equal(ok.status, 200)
  assert.equal(ok.body.staff.id, 'st-test-waiter')
  assert.equal((await event(app, screen, 'auth.check', { ...CASHIER, role: 'waiter' })).status, 404)
  assert.equal((await event(app, screen, 'auth.check', { ...WAITER, role: 'waiter', pin: '9999' })).status, 403)
  // without a role it is still the manager's check it always was
  assert.equal((await event(app, screen, 'auth.check', WAITER)).status, 404)
})
