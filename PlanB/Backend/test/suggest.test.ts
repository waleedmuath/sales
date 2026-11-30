import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildPairModel, dayPart, suggest, topPairs } from '../../Shared/menu/suggest.ts'
import { createApp } from './harness.ts'

/* A small café: three drinks, two bakes, one dessert. */
const item = (id: string) => ({ id }) as never
const MENU = [
  { id: 'coffee', kind: 'drink' as const, items: [item('latte'), item('americano'), item('tea')] },
  { id: 'bakery', kind: 'food' as const, items: [item('croissant'), item('cookie')] },
  { id: 'dessert', kind: 'food' as const, items: [item('cake')] }
]

/** `n` visits of the same items at the same hour */
const visits = (n: number, hour: number, ...items: string[]) => Array.from({ length: n }, () => ({ hour, items }))

/* 100 visits: the latte goes with the croissant, the americano with the cookie, and tea is simply popular. */
const HISTORY = buildPairModel([
  ...visits(25, 9, 'latte', 'croissant'),
  ...visits(20, 15, 'americano', 'cookie'),
  ...visits(25, 15, 'latte'),
  ...visits(10, 15, 'americano'),
  ...visits(5, 9, 'croissant'),
  ...visits(5, 15, 'cookie', 'tea'),
  ...visits(10, 19, 'cake', 'tea')
])

test('visits are counted once per item and per pair, by part of the day', () => {
  const m = buildPairModel([
    { hour: 9, items: ['latte', 'croissant', 'latte'] },
    { hour: 9, items: ['croissant', 'latte'] },
    { hour: 20, items: ['cake'] },
    { hour: 20, items: [] }
  ])
  assert.equal(m.n, 3, 'an empty visit is not a visit')
  assert.equal(m.items.latte, 2)
  assert.equal(m.pairs['croissant|latte'], 2)
  assert.deepEqual(m.parts, [2, 0, 1, 0])
  assert.deepEqual(m.byPart.cake, [0, 0, 1, 0])
  assert.deepEqual([dayPart(5), dayPart(11), dayPart(16), dayPart(21), dayPart(2)], [0, 1, 2, 3, 3])
})

test('with no history the offer is what the cart lacks, in the menu’s own order', () => {
  const s = suggest(null, MENU, ['latte'], { hour: 10 })
  assert.deepEqual(s.map(x => x.id), ['croissant', 'cookie', 'cake'], 'food with a drink')
  assert.ok(s.every(x => x.reason === 'usual'))
  // nothing chosen yet: the menu's first items
  assert.deepEqual(suggest(null, MENU, [], { hour: 10, limit: 2 }).map(x => x.id), ['latte', 'americano'])
})

test('what really goes with the cart comes first, and says why', () => {
  const [first, ...rest] = suggest(HISTORY, MENU, ['latte'], { hour: 9 })
  assert.equal(first.id, 'croissant')
  assert.deepEqual([first.reason, first.with, first.together], ['pair', 'latte', 25])
  assert.ok(!rest.some(x => x.id === 'latte'), 'what is in the cart is not offered')
  // the same history answers differently for another drink
  const other = suggest(HISTORY, MENU, ['americano'], { hour: 15 })[0]
  assert.deepEqual([other.id, other.with], ['cookie', 'americano'])
  // tea is in more visits than the cookie, but nothing ties it to the americano
  const tea = suggest(HISTORY, MENU, ['americano'], { hour: 15, limit: 6 }).find(x => x.id === 'tea')!
  assert.equal(tea.reason, 'usual')
  assert.ok(tea.score < other.score)
})

test('one odd table teaches nothing', () => {
  const few = buildPairModel([...visits(8, 9, 'latte'), ...visits(1, 9, 'latte', 'cake'), ...visits(1, 9, 'croissant')])
  const s = suggest(few, MENU, ['latte'], { hour: 9, limit: 6 })
  const cake = s.find(x => x.id === 'cake')!
  assert.equal(cake.reason, 'usual', 'seen together once is not a pair')
  assert.ok(cake.score < 0.5)
})

test('the caller rules items out, and a guest’s own habit counts', () => {
  const noCroissant = suggest(HISTORY, MENU, ['latte'], { hour: 9, allow: id => id !== 'croissant' })
  assert.ok(!noCroissant.some(x => x.id === 'croissant'))
  // a guest who took the cake on three visits sees it before the cookie
  const plain = suggest(HISTORY, MENU, ['latte'], { hour: 15, limit: 6 }).map(x => x.id)
  const mine = suggest(HISTORY, MENU, ['latte'], { hour: 15, limit: 6, mine: { cake: 3 } })
  const cake = mine.find(x => x.id === 'cake')!
  assert.equal(cake.reason, 'again')
  assert.ok(mine.findIndex(x => x.id === 'cake') <= plain.indexOf('cake'))
  // an item no longer on the menu is neither a reason nor an offer
  assert.deepEqual(suggest(HISTORY, MENU, ['gone'], { hour: 9, limit: 1 }).map(x => x.reason), ['usual'])
})

test('the time of day moves what is usual', () => {
  const evening = suggest(HISTORY, MENU, [], { hour: 19, limit: 6 }).map(x => x.id)
  const morning = suggest(HISTORY, MENU, [], { hour: 9, limit: 6 }).map(x => x.id)
  assert.ok(evening.indexOf('cake') < morning.indexOf('cake'), 'the cake sells in the evening')
  assert.ok(morning.indexOf('croissant') < evening.indexOf('croissant'), 'the croissant in the morning')
})

test('the owner’s list holds the pairs that beat chance, strongest first', () => {
  const pairs = topPairs(HISTORY)
  // the cookie is in 25 visits and 20 of them have the americano: stronger than 25 croissants among 50 lattes
  assert.deepEqual(pairs.slice(0, 2).map(p => `${p.a}|${p.b}`), ['americano|cookie', 'croissant|latte'])
  assert.ok(pairs.every(p => p.together >= 3 && p.lift >= 1.25))
  assert.ok(!pairs.some(p => p.a === 'latte' && p.b === 'tea'))
})

/* ---------- on the Backend ---------- */

const HOUR = 3_600_000

test('the branch’s counts come from its orders, without anything about the guests', async () => {
  const app = await createApp()
  const now = Date.now()
  const add = (i: number, ago: number, table: string, member: string | null, cancelled: number, ...ids: string[]) =>
    app.db.raw.prepare(`INSERT INTO orders (id, branch_id, no, ts, table_id, status, stations, cancelled, source, lines, paid, member_id, subtotal, total)
      VALUES (?, 'test', ?, ?, ?, 'done', '{}', ?, 'cashier', ?, 1, ?, 1, 1)`)
      .run(`h-${i}`, i, now - ago, table, cancelled, JSON.stringify(ids.map(id => ({ id, qty: 1, price: 1, size: 'M' }))), member)

  let i = 0
  // four tables took a cappuccino and a cheesecake, in two orders half an hour apart: one visit each
  for (const day of [2, 3, 4, 5]) {
    add(++i, day * 24 * HOUR, '03', null, 0, 'cappuccino')
    add(++i, day * 24 * HOUR - HOUR / 2, '03', null, 0, 'ny_cheesecake')
  }
  // the same table five hours later is another visit; a counter order stands alone; a cancelled one does not count
  add(++i, 2 * 24 * HOUR - 5 * HOUR, '03', null, 0, 'iced_americano')
  add(++i, 26 * HOUR, 'counter', null, 0, 'batch_brew')
  add(++i, 26 * HOUR - 60_000, 'counter', null, 0, 'galaxy_donut')
  add(++i, 30 * HOUR, '04', null, 1, 'cappuccino', 'galaxy_donut')
  // too old to count
  add(++i, 90 * 24 * HOUR, '03', null, 0, 'cappuccino', 'galaxy_donut')

  const r = await app.call('GET', '/api/suggest?b=test')
  assert.equal(r.status, 200)
  assert.equal(r.body.n, 7)
  assert.equal(r.body.items.cappuccino, 4)
  assert.equal(r.body.pairs['cappuccino|ny_cheesecake'], 4)
  assert.equal(r.body.pairs['batch_brew|galaxy_donut'], undefined, 'two strangers at the counter are not a visit')
  assert.ok(!JSON.stringify(r.body).includes('h-1'), 'counts only')

  // kept for six hours: an order placed now does not recount on every guest's request
  add(++i, 1000, '07', null, 0, 'cappuccino', 'ny_cheesecake')
  assert.equal((await app.call('GET', '/api/suggest?b=test')).body.n, 7)
  app.db.raw.prepare('UPDATE pair_models SET ts = ts - ?').run(7 * HOUR)
  assert.equal((await app.call('GET', '/api/suggest?b=test')).body.n, 8)
  assert.equal((await app.call('GET', '/api/suggest?b=nowhere')).status, 404)
})

test('an item taken from an offer is marked, and the owner sees what the offers brought in', async () => {
  const app = await createApp()
  const guest = await app.signIn()
  assert.equal((await app.join(guest)).status, 200)
  const o = await app.call('POST', '/api/me/orders', {
    token: guest,
    body: { id: 'order-sug-1', b: 'test', table: '05', lines: [{ id: 'cappuccino', qty: 1 }, { id: 'ny_cheesecake', qty: 2, sug: true }, { id: 'galaxy_donut', qty: 1, sug: 'yes' }] }
  })
  assert.equal(o.status, 200)
  const lines = o.body.order.lines as { id: string; sug?: boolean; price: number }[]
  assert.equal(lines.find(l => l.id === 'ny_cheesecake')!.sug, true)
  assert.equal(lines.find(l => l.id === 'cappuccino')!.sug, undefined)
  assert.equal(lines.find(l => l.id === 'galaxy_donut')!.sug, undefined, 'only a real true is kept')

  assert.equal((await app.call('GET', '/api/admin/suggest?branch=test')).status, 401)
  const owner = await app.signInOwner()
  const rep = await app.call('GET', '/api/admin/suggest?branch=test', { token: owner })
  assert.equal(rep.status, 200)
  assert.deepEqual(rep.body.taken, { orders: 1, items: 2, revenue: Math.round(lines.find(l => l.id === 'ny_cheesecake')!.price * 2 * 1000) / 1000 })
  assert.equal(rep.body.visits, 1)
  assert.deepEqual(rep.body.pairs, [], 'one visit is not a pattern yet')
})
