import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp, newOrder } from './harness.ts'
import { VOUCH_MS } from '../src/store/orders.ts'

type App = Awaited<ReturnType<typeof createApp>>
const order = (app: App, token: string, id: string) => app.call('POST', '/api/me/orders', { token, body: newOrder(id) })
const event = (app: App, token: string, type: string, payload: Record<string, unknown>) => app.call('POST', '/api/events', { token, body: { type, payload } })
/** joining from the printed QR / NFC sticker: branch and table, no key */
const scan = (app: App, token: string, table = '05') => app.call('POST', '/api/table/join', { token, body: { b: 'test', t: table } })
const asks = (app: App, token: string) => app.call('GET', '/api/table/asks?b=test&t=05', { token })
const vouch = (app: App, token: string, id: string, yes: boolean) => app.call('POST', '/api/table/vouch', { token, body: { b: 'test', t: '05', order: id, yes } })

/** a new guest, signed up with their phone */
async function guest(app: App, phone: string, name = 'Sami') {
  await app.call('POST', '/api/auth/code', { body: { phone } })
  const v = await app.call('POST', '/api/auth/verify', { body: { phone, code: app.sms.at(-1)!.code } })
  const reg = await app.call('POST', '/api/auth/register', { body: { phone, ticket: v.body.ticket, name, birthday: '1995-01-01' } })
  return reg.body.token as string
}

/** a closed table 05, a seated first guest (let in by the waiter), and the staff screen */
async function seated() {
  const app = await createApp()
  const screen = await app.pairScreen()
  await event(app, screen, 'table.close', { table: '05' })
  const first = await guest(app, '+962790000011')
  assert.equal((await scan(app, first)).body.state, 'seat')
  // the waiter's screen shows the phone waiting at table 05
  const calls = await app.call('GET', '/api/ops', { token: screen })
  assert.ok(calls.body.calls.some((c: { table: string; kind: string }) => c.table === '05' && c.kind === 'seat'))
  assert.equal((await event(app, screen, 'table.seat', { table: '05', yes: true })).status, 200)
  assert.equal((await scan(app, first)).body.state, 'ok')
  return { app, screen, first }
}

test('the first phone at a closed table waits for the waiter, who lets it in', async () => {
  const { app, first } = await seated()
  const o = await order(app, first, 'order-t001')
  assert.equal(o.status, 200)
  assert.equal(o.body.order.vouch, undefined, 'a seated phone is not asked about')
})

test('the waiter can refuse the first phone', async () => {
  const app = await createApp()
  const screen = await app.pairScreen()
  await event(app, screen, 'table.close', { table: '05' })
  const g = await guest(app, '+962790000019')
  await scan(app, g)
  assert.equal((await event(app, screen, 'table.seat', { table: '05', yes: false })).status, 200)
  assert.equal((await order(app, g, 'order-t005')).body.error, 'scan table')
})

test('a new phone at an open table: the table says "yes, ours", the phone is seated, the cashier can send it', async () => {
  const { app, screen, first } = await seated()
  const friend = await guest(app, '+962790000012')
  assert.equal((await scan(app, friend)).body.state, 'new')
  const o = await order(app, friend, 'order-t010')
  assert.equal(o.status, 200)
  assert.equal(o.body.order.vouch, 'ask')
  assert.equal(o.body.order.held, true)

  // the cashier waits for the table
  assert.equal((await event(app, screen, 'order.release', { id: 'order-t010' })).body.error, 'table asked')

  const a = await asks(app, first)
  assert.equal(a.status, 200)
  assert.deepEqual(a.body.asks.map((x: { id: string }) => x.id), ['order-t010'])
  assert.equal(a.body.asks[0].lines[0].id, 'cappuccino')
  // the new phone sees its own order waiting, and is asked nothing
  const f = await asks(app, friend)
  assert.deepEqual(f.body.asks, [])
  assert.deepEqual(f.body.mine, ['order-t010'])
  // a new phone cannot answer for anyone
  assert.equal((await vouch(app, friend, 'order-t010', true)).body.error, 'not seated')

  const v = await vouch(app, first, 'order-t010', true)
  assert.equal(v.status, 200)
  assert.equal(v.body.order.vouch, 'yes')
  assert.equal((await event(app, screen, 'order.release', { id: 'order-t010' })).status, 200)
  // seated now: the next order is not asked about
  const next = await order(app, friend, 'order-t011')
  assert.equal(next.body.order.vouch, undefined)
})

test('"not ours": the order is cancelled and that phone orders nothing more at this visit', async () => {
  const { app, first } = await seated()
  const stranger = await guest(app, '+962790000013')
  assert.equal((await scan(app, stranger)).body.state, 'new')
  await order(app, stranger, 'order-t020')
  const v = await vouch(app, first, 'order-t020', false)
  assert.equal(v.status, 200)
  assert.equal(v.body.order.cancelled, true)
  assert.equal((await order(app, stranger, 'order-t021')).body.error, 'refused by table')
  assert.equal((await scan(app, stranger)).body.error, 'refused by table')
})

test('nobody at the table answers: after the wait the cashier decides alone', async () => {
  const { app, screen } = await seated()
  const late = await guest(app, '+962790000014')
  await scan(app, late)
  await order(app, late, 'order-t030')
  app.db.raw.prepare(`UPDATE orders SET ts = ? WHERE id = 'order-t030'`).run(Date.now() - VOUCH_MS - 1000)
  assert.equal((await event(app, screen, 'order.release', { id: 'order-t030' })).status, 200)
})

test('a closed check ends the visit: the next phone on the same printed QR waits for the waiter again', async () => {
  const { app, screen, first } = await seated()
  await order(app, first, 'order-t040')
  await event(app, screen, 'order.release', { id: 'order-t040' })
  await event(app, screen, 'bill.pay', { table: '05', share: 'all', pay: 'cash' })
  const next = await guest(app, '+962790000015')
  assert.equal((await scan(app, next)).body.state, 'seat')
  assert.equal((await scan(app, first)).body.state, 'seat', 'the old guests too: their visit is over')
})
