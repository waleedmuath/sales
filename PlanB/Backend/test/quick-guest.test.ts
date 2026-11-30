import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp, newOrder } from './harness.ts'

test('a guest can order with only a name; the order waits for the cashier', async () => {
  const app = await createApp()
  const r = await app.call('POST', '/api/auth/quick', { body: { name: 'Sara' } })
  assert.equal(r.status, 200)
  assert.equal(r.body.customer.quick, true)
  assert.equal(r.body.customer.phone, '')
  const token = r.body.token as string

  // the table session is checked the same as for any guest
  assert.equal((await app.call('POST', '/api/me/orders', { token, body: newOrder('order-q-01') })).status, 403)
  assert.equal((await app.join(token)).status, 200)
  const made = await app.call('POST', '/api/me/orders', { token, body: newOrder('order-q-01') })
  assert.equal(made.status, 200)
  assert.equal(made.body.order.held, true, 'held for the cashier even though cashier-first is off')
  assert.equal(made.body.order.guest.name, 'Sara')

  // the cashier lets it through to the kitchen
  const screen = await app.pairScreen()
  const released = await app.call('POST', '/api/events', { token: screen, body: { type: 'order.release', payload: { id: 'order-q-01' } } })
  assert.equal(released.status, 200)
  assert.notEqual(released.body.order.held, true)
})

test('quick sign-ups from one place are limited', async () => {
  const app = await createApp()
  let last = 0
  for (let i = 0; i < 11; i++) last = (await app.call('POST', '/api/auth/quick', { body: { name: `g${i}` }, ip: '203.0.113.9' })).status
  assert.equal(last, 429)
})

test('the owner sets a CliQ alias and the guest page gets it', async () => {
  const app = await createApp()
  const owner = await app.signInOwner()
  const r = await app.call('PUT', '/api/admin/settings', { token: owner, body: { cliqAlias: ' MAROUF<script> ' } })
  assert.equal(r.status, 200)
  const cfg = await app.call('GET', '/api/public/config?b=test')
  assert.equal(cfg.body.settings.cliqAlias, 'MAROUFscript')
})
