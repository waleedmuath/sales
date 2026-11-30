import assert from 'node:assert/strict'
import { test } from 'node:test'
import { alertMessage, needOf, orderMessage, qtyWords, roundUp } from '../../Shared/inventory/restock.ts'
import { createApp, OWNER, type App } from './harness.ts'

/* ---------- what is short, and how much to buy ---------- */

test('low, out and soon, and how much to order', () => {
  const base = { id: 'milk', unit: 'ml' as const, min: 1000, par: 5000, daily: 0 }
  assert.equal(needOf({ ...base, qty: 3000 }), null, 'above the minimum and nobody uses it fast: fine')
  const low = needOf({ ...base, qty: 600 })!
  assert.deepEqual([low.level, low.order], ['low', 4400], 'back up to par')
  assert.equal(needOf({ ...base, qty: 0 })!.level, 'out')
  assert.equal(needOf({ ...base, qty: -40 })!.order, 5000, 'a negative count (sold more than counted) orders from zero')
  // above the minimum, but at 2.5 litres a day it lasts a day: soon, and a week of the real pace beats par
  const soon = needOf({ ...base, qty: 2500, daily: 2500 })!
  assert.deepEqual([soon.level, soon.days, soon.order], ['soon', 1, 15000])
  // no minimum set and not used: not followed at all
  assert.equal(needOf({ ...base, min: 0, par: 0, qty: 0 }), null)
})

test('quantities a person would say', () => {
  assert.equal(roundUp(4401, 'ml'), 4500)
  assert.equal(roundUp(120, 'g'), 150)
  assert.equal(roundUp(7200, 'g'), 7500)
  assert.equal(roundUp(2.2, 'pcs'), 3)
  assert.equal(qtyWords(4500, 'ml', true), '4.5 لتر')
  assert.equal(qtyWords(250, 'g', false), '250 g')
  assert.equal(qtyWords(12, 'pcs', true), '12 حبة')
})

test('the messages say what, how much, and where', () => {
  const sms = alertMessage('مقهى', 'الفرع', [
    { id: 'a', level: 'low', qty: 600, days: null, order: 4400, name: 'حليب لوز', unit: 'ml' },
    { id: 'b', level: 'out', qty: 0, days: null, order: 16, name: 'تشيز كيك', unit: 'pcs' }
  ], 'https://x.test/admin/#/restock/test', true)
  assert.ok(sms.indexOf('تشيز كيك خلص') < sms.indexOf('حليب لوز'), 'what ran out comes first')
  assert.ok(sms.includes('اطلب 4.4 لتر') && sms.includes('https://x.test/admin/#/restock/test'))
  const order = orderMessage('مقهى', 'الفرع', [{ name: 'حليب لوز', qty: 4400, unit: 'ml' }], true, 'التوصيل الصبح')
  assert.match(order, /طلبية من مقهى \(الفرع\):\n- حليب لوز: 4\.4 لتر\nالتوصيل الصبح/)
})

/* ---------- on the Backend ---------- */

async function setUp(): Promise<{ app: App; owner: string }> {
  const app = await createApp({ SMS_PROVIDER: 'twilio' })
  const owner = await app.signInOwner()
  // open all day, so the test's hour does not matter
  assert.equal((await app.call('PUT', '/api/admin/settings', { token: owner, body: { openHour: 0, closeHour: 24 } })).status, 200)
  app.texts.length = 0
  return { app, owner }
}
const check = (app: App, owner: string) => app.call('POST', '/api/admin/restock/check', { token: owner, body: { branch: 'test' } })
const setStock = (app: App, ing: string, qty: number) => app.db.raw.prepare(`UPDATE stock SET qty = ? WHERE branch_id = 'test' AND ingredient_id = ?`).run(qty, ing)

test('the owner is told once, and again only when it gets worse', async () => {
  const { app, owner } = await setUp()
  const first = await check(app, owner)
  assert.equal(first.status, 200)
  assert.deepEqual(first.body.told, ['milk_almond'], 'the seed has almond milk below its minimum')
  const almond = first.body.needs.find((n: { id: string }) => n.id === 'milk_almond')
  assert.deepEqual([almond.level, almond.qty, almond.order], ['low', 600, 4400])
  const toOwner = app.texts.filter(t => t.to === OWNER)
  assert.equal(toOwner.length, 1)
  assert.match(toOwner[0].body, /حليب لوز باقي 600 مل \(اطلب 4\.4 لتر\)/)
  assert.match(toOwner[0].body, /https:\/\/cafe\.test\/admin\/#\/restock\/test/)

  // nothing new: no second message
  assert.deepEqual((await check(app, owner)).body.told, [])
  assert.equal(app.texts.length, 1)

  // it ran out: told at once, even inside the quiet period
  setStock(app, 'milk_almond', 0)
  assert.deepEqual((await check(app, owner)).body.told, ['milk_almond'])
  assert.match(app.texts.at(-1)!.body, /حليب لوز خلص/)

  // closed hours: written down and shown on the screens, but no phone rings
  await app.call('PUT', '/api/admin/settings', { token: owner, body: { openHour: 3, closeHour: 4 } })
  setStock(app, 'cheesecake', 0)
  const night = await check(app, owner)
  const sent = app.texts.length
  assert.deepEqual(night.body.told, [], 'not told while closed')
  assert.equal(app.texts.length, sent)
  const feed = app.db.raw.prepare(`SELECT payload FROM events WHERE branch_id = 'test' AND type = 'stock.low' ORDER BY seq DESC LIMIT 1`).get() as { payload: string }
  assert.match(feed.payload, /cheesecake/)
})

test('an order to the supplier: WhatsApp ready, no warning while it is on its way, stock in when it arrives', async () => {
  const { app, owner } = await setUp()
  const sup = await app.call('PUT', '/api/admin/suppliers', { token: owner, body: { suppliers: [{ name: 'ألبان الشمال', phone: '0791112223' }, { name: 'حلويات', phone: '' }] } })
  assert.equal(sup.status, 200)
  const dairy = sup.body.suppliers.find((s: { name: string }) => s.name === 'ألبان الشمال')
  assert.equal(dairy.phone, '+962791112223')
  await app.call('PUT', '/api/admin/suppliers', { token: owner, body: { suppliers: sup.body.suppliers, assign: { milk_almond: dairy.id } } })

  const state = await app.call('GET', '/api/admin/restock?branch=test', { token: owner })
  const draft = state.body.drafts.find((d: { supplierId: string | null }) => d.supplierId === dairy.id)
  assert.deepEqual(draft.lines.map((l: { id: string; qty: number }) => [l.id, l.qty]), [['milk_almond', 4400]])
  assert.match(draft.whatsapp, /^https:\/\/wa\.me\/962791112223\?text=/)
  assert.match(decodeURIComponent(draft.whatsapp.split('text=')[1]), /حليب لوز: 4\.4 لتر/)

  // the owner sends it (with a different quantity)
  const po = await app.call('POST', '/api/admin/purchases', { token: owner, body: { branch: 'test', supplierId: dairy.id, lines: [{ id: 'milk_almond', qty: 6000 }, { id: 'nothing', qty: 3 }] } })
  assert.equal(po.status, 200)
  assert.equal(po.body.order.no, 1)
  assert.deepEqual(po.body.order.lines.map((l: { id: string; qty: number }) => [l.id, l.qty]), [['milk_almond', 6000]])
  assert.equal(po.body.sms, false, 'sent by the owner, not by SMS')

  // on its way: no warning about it, and it is not in the next draft
  const after = await check(app, owner)
  assert.deepEqual(after.body.told, [])
  assert.equal(after.body.needs.find((n: { id: string }) => n.id === 'milk_almond').onOrder, 6000)
  assert.ok(!after.body.drafts.some((d: { lines: { id: string }[] }) => d.lines.some(l => l.id === 'milk_almond')))

  // 5.5 litres arrived, not 6
  const got = await app.call('POST', `/api/admin/purchases/${po.body.order.id}/receive`, { token: owner, body: { lines: [{ id: 'milk_almond', qty: 5500 }] } })
  assert.equal(got.status, 200)
  assert.equal(got.body.order.status, 'received')
  const stock = app.db.raw.prepare(`SELECT qty FROM stock WHERE branch_id = 'test' AND ingredient_id = 'milk_almond'`).get() as { qty: number }
  assert.equal(stock.qty, 6100)
  const move = app.db.raw.prepare(`SELECT kind, qty, unit_cost FROM stock_moves WHERE ref = ?`).get(po.body.order.id) as { kind: string; qty: number; unit_cost: number }
  assert.deepEqual([move.kind, move.qty, move.unit_cost], ['receive', 5500, 0.0022])
  assert.equal((await app.call('POST', `/api/admin/purchases/${po.body.order.id}/receive`, { token: owner, body: {} })).status, 409, 'not twice')
  assert.ok(!(await check(app, owner)).body.needs.some((n: { id: string }) => n.id === 'milk_almond'))

  // an order nobody wants any more
  const two = await app.call('POST', '/api/admin/purchases', { token: owner, body: { branch: 'test', lines: [{ id: 'cup', qty: 100 }] } })
  assert.equal((await app.call('POST', `/api/admin/purchases/${two.body.order.id}/cancel`, { token: owner, body: {} })).body.order.status, 'cancelled')
  assert.equal((await app.call('GET', '/api/admin/restock?branch=test')).status, 401)
})

test('with the automatic order on, the supplier gets it by SMS', async () => {
  const { app, owner } = await setUp()
  const sup = await app.call('PUT', '/api/admin/suppliers', { token: owner, body: { suppliers: [{ name: 'مخبز', phone: '+962795554443' }] } })
  await app.call('PUT', '/api/admin/suppliers', { token: owner, body: { suppliers: sup.body.suppliers, assign: { cheesecake: sup.body.suppliers[0].id } } })
  assert.equal((await app.call('PUT', '/api/admin/restock/config', { token: owner, body: { auto: true, sms: false } })).body.config.auto, true)
  setStock(app, 'cheesecake', 1)
  const r = await check(app, owner)
  assert.ok(r.body.told.includes('cheesecake'))
  assert.equal(app.texts.filter(t => t.to === OWNER).length, 0, 'the owner turned their SMS off')
  const toBakery = app.texts.filter(t => t.to === '+962795554443')
  assert.equal(toBakery.length, 1)
  assert.match(toBakery[0].body, /قطعة تشيز كيك: 15 حبة/)
  assert.equal(r.body.open.length, 1)
  assert.equal(r.body.open[0].by, 'auto')
  // a supplier without a phone, or an ingredient without a supplier, waits for the owner
  assert.ok(r.body.drafts.some((d: { supplierId: string | null; lines: { id: string }[] }) => d.supplierId === null && d.lines.some(l => l.id === 'milk_almond')))
})
