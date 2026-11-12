import assert from 'node:assert/strict'
import { test } from 'node:test'
import { computeBill, splitEvenly, EMPTY_STATE } from '../../Shared/bills/logic.ts'
import type { SystemOrder } from '../../Shared/orders/types.ts'
import { createApp } from './harness.ts'
import { saveSettings } from '../src/lib/settings.ts'

/* The shared table bill: several guests at one table, one bill, split three ways. */

async function guest(app: Awaited<ReturnType<typeof createApp>>, phone: string, name: string) {
  await app.call('POST', '/api/auth/code', { body: { phone } })
  const v = await app.call('POST', '/api/auth/verify', { body: { phone, code: app.sms.at(-1)!.code } })
  const reg = await app.call('POST', '/api/auth/register', { body: { phone, ticket: v.body.ticket, name, birthday: '1995-01-01' } })
  const token = reg.body.token as string
  assert.equal((await app.join(token, '07')).status, 200)
  return token
}

const order = (app: Awaited<ReturnType<typeof createApp>>, token: string, id: string, lines: { id: string; qty: number }[]) =>
  app.call('POST', '/api/me/orders', { token, body: { id, b: 'test', table: '07', lines } })

test('split evenly always adds up to the fils', () => {
  const parts = splitEvenly(10, 3)
  assert.equal(parts.length, 3)
  assert.equal(Math.round(parts.reduce((a, b) => a + b, 0) * 1000), 10_000)
})

test('a dish two guests claimed is halved between them', () => {
  const o = { id: 'o1', table: '07', no: 1, ts: 1, cancelled: false, paid: false, member: 'A', subtotal: 6, total: 6, lines: [{ id: 'x', qty: 1, price: 4, station: 'bar' }, { id: 'y', qty: 1, price: 2, station: 'bar' }] } as unknown as SystemOrder
  const bill = computeBill({ table: '07', orders: [o], state: { ...EMPTY_STATE, mode: 'items', claims: { 'o1:0:0': ['A', 'B'] } }, payments: [], guests: [{ member: 'A', name: 'A' }, { member: 'B', name: 'B' }] })
  // the cheesecake (4) is halved; the item nobody touched stays on A, who ordered it
  assert.equal(bill.shares.find(s => s.member === 'A')!.due, 4)
  assert.equal(bill.shares.find(s => s.member === 'B')!.due, 2)
  assert.equal(bill.shares.find(s => s.key === 'rest'), undefined)
  // an item everyone let go of is "not claimed yet"
  const freed = computeBill({ table: '07', orders: [o], state: { ...EMPTY_STATE, mode: 'items', claims: { 'o1:1:0': [] } }, payments: [], guests: [] })
  assert.equal(freed.shares.find(s => s.key === 'rest')!.due, 2)
})

test('four guests at one table share one bill, split it, and pay it share by share', async () => {
  const app = await createApp()
  const names = ['Sara', 'Omar', 'Lina', 'Yazan']
  const tokens = await Promise.all(names.map((n, i) => guest(app, `+96279000010${i}`, n)))
  for (const [i, tk] of tokens.entries()) assert.equal((await order(app, tk, `bill-o-${i}`, [{ id: 'cappuccino', qty: 1 + (i % 2) }])).status, 200)

  // every guest sees the same bill, with a share each
  const seen = await app.call('GET', '/api/table/bill?b=test&t=07', { token: tokens[0] })
  assert.equal(seen.status, 200)
  assert.equal(seen.body.bill.orders, 4)
  assert.equal(seen.body.bill.shares.length, 4)
  const total = seen.body.bill.total

  // they agree to split it equally between four
  const eq = await app.call('POST', '/api/table/bill', { token: tokens[1], body: { b: 'test', t: '07', mode: 'equal', people: 4 } })
  assert.equal(eq.body.bill.mode, 'equal')
  assert.equal(eq.body.bill.shares.length, 4)

  // one of them asks for the bill by card: the waiter's screen has a bill call
  await app.call('POST', '/api/table/bill', { token: tokens[2], body: { b: 'test', t: '07', request: 'card' } })
  const screen = await app.pairScreen()
  const ops = await app.call('GET', '/api/ops', { token: screen })
  assert.ok(ops.body.calls.some((c: { table: string; kind: string }) => c.table === '07' && c.kind === 'bill'))

  // the waiter takes three shares, then the table is still open; the fourth closes it
  for (const k of ['p1', 'p2', 'p3']) assert.equal((await app.call('POST', '/api/events', { token: screen, body: { type: 'bill.pay', payload: { table: '07', share: k, pay: 'cash' } } })).status, 200)
  const mid = await app.call('GET', '/api/bill?table=07', { token: screen })
  assert.ok(mid.body.bill.left > 0 && mid.body.bill.left < total)
  await app.call('POST', '/api/events', { token: screen, body: { type: 'bill.pay', payload: { table: '07', share: 'p4', pay: 'card' } } })
  const after = await app.call('GET', '/api/bill?table=07', { token: screen })
  assert.equal(after.body.bill.orders, 0, 'every order of the table is paid')
  const board = await app.call('GET', '/api/orders', { token: screen })
  assert.ok(board.body.orders.filter((o: SystemOrder) => o.table === '07').every((o: SystemOrder) => o.paid))
})

test('paying your own share pays your orders and leaves the others', async () => {
  const app = await createApp()
  const a = await guest(app, '+962790000201', 'Rami')
  const b = await guest(app, '+962790000202', 'Dana')
  await order(app, a, 'own-aaa', [{ id: 'cappuccino', qty: 1 }])
  await order(app, b, 'own-bbb', [{ id: 'cappuccino', qty: 2 }])
  const screen = await app.pairScreen()
  const bill = (await app.call('GET', '/api/bill?table=07', { token: screen })).body.bill
  const rami = bill.shares.find((s: { label: string }) => s.label === 'Rami')
  await app.call('POST', '/api/events', { token: screen, body: { type: 'bill.pay', payload: { table: '07', share: rami.key, pay: 'card' } } })
  const left = (await app.call('GET', '/api/bill?table=07', { token: screen })).body.bill
  assert.equal(left.orders, 1)
  assert.equal(left.shares.length, 1)
  assert.equal(left.shares[0].label, 'Dana')
})

test('allergy severity, dislikes and a standing note reach the kitchen', async () => {
  const app = await createApp()
  const g = await guest(app, '+962790000401', 'Nour')
  const saved = await app.call('PUT', '/api/me', { token: g, body: { allergies: ['dairy'], severe: ['dairy'], dislikes: ['caramel'], note: 'extra hot' } })
  assert.deepEqual(saved.body.customer.severe, ['dairy'])
  assert.deepEqual(saved.body.customer.dislikes, ['caramel'])
  const o = await order(app, g, 'allergy-1', [{ id: 'cappuccino', qty: 1 }])
  assert.deepEqual(o.body.order.allergy.severe, ['dairy'])
  assert.match(o.body.order.note, /extra hot/)
})

test('with "cashier first" a guest order waits for the cashier before the kitchen sees it', async () => {
  const app = await createApp()
  await saveSettings(app.env, { cashierFirst: true })
  const g = await guest(app, '+962790000301', 'Hala')
  const o = await order(app, g, 'held-001', [{ id: 'cappuccino', qty: 1 }])
  assert.equal(o.body.order.held, true)
  const screen = await app.pairScreen()
  const r = await app.call('POST', '/api/events', { token: screen, body: { type: 'order.release', payload: { id: 'held-001' } } })
  assert.equal(r.status, 200)
  assert.equal(r.body.order.held, undefined)
  await saveSettings(app.env, { cashierFirst: false })
})
