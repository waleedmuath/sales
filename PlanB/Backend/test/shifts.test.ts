import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp, type App } from './harness.ts'

const MANAGER = { staffId: 'st-test-manager', pin: '1234' }
const CASHIER = { staffId: 'st-test-cashier', pin: '2345' }
const event = (app: App, token: string, type: string, payload: object) => app.call('POST', '/api/events', { token, body: { type, payload } })
const till = (id: string, pay?: string) => ({ id, table: 'counter', takeaway: true, lines: [{ id: 'cappuccino', qty: 2 }], ...(pay ? { pay } : {}) })

test('a shift adds up the cash and card taken, refunds included, and the manager counts the drawer', async () => {
  const app = await createApp()
  const screen = await app.pairScreen()
  assert.equal((await app.call('GET', '/api/shift', { token: screen })).body.open, null)
  assert.equal((await event(app, screen, 'shift.open', { ...CASHIER, pin: '0000', float: 50 })).status, 403)
  const opened = await event(app, screen, 'shift.open', { ...CASHIER, float: 50 })
  assert.equal(opened.status, 200)
  assert.equal(opened.body.shift.float, 50)
  assert.equal((await event(app, screen, 'shift.open', { ...CASHIER, float: 10 })).status, 409, 'one open shift at a time')

  const a = (await event(app, screen, 'order.created', till('order-sh-01', 'cash'))).body.order
  const b = (await event(app, screen, 'order.created', till('order-sh-02', 'card'))).body.order
  const c = (await event(app, screen, 'order.created', till('order-sh-03'))).body.order // unpaid: not money yet
  assert.equal((await event(app, screen, 'order.paid', { id: c.id, pay: 'cash' })).status, 200)
  const d = (await event(app, screen, 'order.created', till('order-sh-04', 'cash'))).body.order
  assert.equal((await event(app, screen, 'order.cancelled', { id: d.id, ...MANAGER, reason: 'mistake' })).status, 200)

  const now = (await app.call('GET', '/api/shift', { token: screen })).body.open
  const cash = Math.round((a.total + c.total) * 1000) / 1000
  assert.equal(now.cash, cash, 'the refund of the cancelled cash order is taken off')
  assert.equal(now.card, b.total)
  assert.equal(now.refunds, -d.total)
  assert.equal(now.expected, Math.round((50 + cash) * 1000) / 1000)

  assert.equal((await event(app, screen, 'shift.close', { ...CASHIER, counted: 10 })).status, 404, 'a cashier does not close the shift')
  const closed = await event(app, screen, 'shift.close', { ...MANAGER, counted: now.expected - 1, note: 'one short' })
  assert.equal(closed.status, 200)
  assert.equal(closed.body.shift.difference, -1)
  const state = (await app.call('GET', '/api/shift', { token: screen })).body
  assert.equal(state.open, null)
  assert.equal(state.recent[0].difference, -1)

  const owner = await app.signInOwner()
  const line = (await app.call('GET', '/api/admin/audit', { token: owner })).body.lines.find((l: { action: string }) => l.action === 'shift.closed')
  assert.equal(line.actor, 'st-test-manager')
  assert.equal(line.detail.difference, -1)
  assert.equal(line.detail.note, 'one short')
})
