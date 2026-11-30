import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildFotara, readFotaraAnswer, type FotaraDocIn } from '../../Shared/fotara/ubl.ts'
import { flushFotara } from '../src/store/fotara.ts'
import { createApp, type App } from './harness.ts'

/*
  The link to Jordan's national e-invoicing system (JoFotara): the documents (Shared/fotara/ubl.ts) and
  the outbox that sends them (src/store/fotara.ts). The national system is stood in for here; it has no
  test environment of its own.
*/

const seller = { taxNumber: '12345678', name: 'مطعم التجربة', sequence: '1234567' }
const doc: FotaraDocIn = {
  track: 'sales', number: 'INV-000001', uuid: '11111111-2222-4333-8444-555555555555', icv: 1, date: '2026-11-16', seller,
  lines: [{ name: 'كابتشينو', qty: 2, price: 2.5 }, { name: 'كرواسون & زبدة', qty: 1, price: 1.75 }, { name: 'ماء', qty: 3, price: 0.35 }],
  discount: 0, rate: 16, pricesIncludeTax: false
}
const GROSS = 2 * 2.5 + 1.75 + 3 * 0.35 // 7.8

const one = (xml: string, tag: string) => { const m = new RegExp(`<cbc:${tag}[^>]*>([^<]*)</cbc:${tag}>`).exec(xml); return m ? m[1] : null }
const every = (xml: string, tag: string) => [...xml.matchAll(new RegExp(`<cbc:${tag}[^>]*>([^<]*)</cbc:${tag}>`, 'g'))].map(m => Number(m[1]))
const near = (a: number, b: number) => Math.abs(a - b) < 0.0000015
/** The rules of the guide every document must keep: each line adds up, and the totals are the sum of the lines. */
function checkSums(xml: string, taxed: boolean) {
  const total = xml.slice(xml.indexOf('<cac:LegalMonetaryTotal>'), xml.indexOf('</cac:LegalMonetaryTotal>'))
  const lines = xml.split('<cac:InvoiceLine>').slice(1)
  let excl = 0, disc = 0, tax = 0
  for (const l of lines) {
    const qty = Number(one(l, 'InvoicedQuantity')), price = Number(one(l, 'PriceAmount')), off = Number(one(l, 'Amount')), ext = Number(one(l, 'LineExtensionAmount'))
    assert.ok(near(ext, qty * price - off), `line amount = price × quantity − discount (${ext} vs ${qty * price - off})`)
    excl += qty * price; disc += off
    if (taxed) {
      const t = Number(one(l, 'TaxAmount'))
      assert.ok(near(Number(one(l, 'RoundingAmount')), ext + t), 'line total = amount + tax')
      tax += t
    } else assert.ok(!l.includes('TaxTotal'), 'an income line carries no tax')
  }
  assert.ok(near(Number(one(total, 'TaxExclusiveAmount')), excl))
  assert.ok(near(Number(one(total, 'AllowanceTotalAmount')), disc))
  assert.ok(near(Number(one(total, 'TaxInclusiveAmount')), excl - disc + tax))
  assert.equal(one(total, 'PayableAmount'), one(total, 'TaxInclusiveAmount'))
  return { excl, disc, tax, payable: Number(one(total, 'PayableAmount')) }
}

test('a sales invoice: tax on top of the prices, the order discount shared over the lines', () => {
  const built = buildFotara({ ...doc, discount: 2.5 })
  const s = checkSums(built.xml, true)
  assert.ok(near(s.excl, GROSS))
  assert.ok(near(s.disc, 2.5), 'the whole discount is on the lines, to the last fraction')
  assert.ok(near(s.tax, (GROSS - 2.5) * 0.16))
  assert.ok(near(built.payable, (GROSS - 2.5) * 1.16))
  assert.match(built.xml, /<cbc:InvoiceTypeCode name="012">388<\/cbc:InvoiceTypeCode>/)
  assert.match(built.xml, /<cbc:ProfileID>reporting:1\.0<\/cbc:ProfileID>/)
  assert.match(built.xml, /<cbc:ID>ICV<\/cbc:ID>\s*<cbc:UUID>1<\/cbc:UUID>/)
  assert.match(built.xml, /<cbc:CompanyID>12345678<\/cbc:CompanyID>/)
  assert.match(built.xml, /<cac:SellerSupplierParty>[^]*<cbc:ID>1234567<\/cbc:ID>/)
  assert.match(built.xml, /كرواسون &amp; زبدة/, 'names are escaped')
  assert.ok(!built.xml.includes('BillingReference'))
})

test('a sales invoice with the tax inside the prices is exactly what the guest paid', () => {
  for (const [discount, rate, lines] of [[0, 16, doc.lines], [1.333, 16, doc.lines], [0, 8, [{ name: 'شاي', qty: 7, price: 0.999 }]], [0.5, 16, [{ name: 'قهوة', qty: 3, price: 1.1 }, { name: 'كعك', qty: 1, price: 0.05 }]]] as const) {
    const built = buildFotara({ ...doc, lines: [...lines], discount, rate, pricesIncludeTax: true })
    const s = checkSums(built.xml, true)
    const paid = lines.reduce((t, l) => t + l.qty * l.price, 0) - discount
    assert.ok(near(s.payable, paid), `payable ${s.payable} is the ${paid} that was paid`)
    assert.ok(Math.abs(s.tax - paid * rate / (100 + rate)) < 0.00001, 'the tax is the part of the price that is tax')
  }
})

test('an income invoice has no tax; a return names its invoice and mirrors it', () => {
  const income = buildFotara({ ...doc, track: 'income', discount: 0.8 })
  const s = checkSums(income.xml, false)
  assert.ok(near(s.payable, GROSS - 0.8))
  assert.match(income.xml, /<cbc:InvoiceTypeCode name="011">388</)
  assert.ok(!income.xml.includes('<cac:TaxTotal>'))

  const invoice = buildFotara({ ...doc, pricesIncludeTax: true })
  const ret = buildFotara({ ...doc, pricesIncludeTax: true, number: 'RET-000002', uuid: '21111111-2222-4333-8444-555555555555', icv: 2, credit: { number: 'INV-000001', uuid: doc.uuid, reason: 'طلب بالغلط' } })
  checkSums(ret.xml, true)
  assert.match(ret.xml, /<cbc:InvoiceTypeCode name="012">381</)
  assert.match(ret.xml, /<cac:InvoiceDocumentReference>\s*<cbc:ID>INV-000001<\/cbc:ID>\s*<cbc:UUID>11111111-2222-4333-8444-555555555555<\/cbc:UUID>\s*<cbc:DocumentDescription>7\.800000</)
  assert.match(ret.xml, /<cbc:PaymentMeansCode listID="UN\/ECE 4461">10<\/cbc:PaymentMeansCode>\s*<cbc:InstructionNote>طلب بالغلط</)
  assert.match(ret.xml, /<cbc:PrepaidAmount currencyID="JO">0\.000000</)
  assert.equal(ret.payable, invoice.payable)
  assert.deepEqual(every(ret.xml, 'LineExtensionAmount'), every(invoice.xml, 'LineExtensionAmount'), 'the same lines, to the last fraction')
})

test("the system's answer: accepted only with a QR, refused only when it says so, anything else is unknown", () => {
  assert.deepEqual(readFotaraAnswer(200, JSON.stringify({ EINV_STATUS: 'SUBMITTED', EINV_RESULTS: { status: 'PASS', ERRORS: [] }, EINV_QR: 'QRDATA', EINV_NUM: 'EINV1' })), { status: 'accepted', qr: 'QRDATA', number: 'EINV1' })
  assert.equal(readFotaraAnswer(200, JSON.stringify({ EINV_STATUS: 'SUBMITTED', EINV_RESULTS: { status: 'PASS' } })).status, 'unknown', 'success without a QR is not trusted')
  const refused = readFotaraAnswer(200, JSON.stringify({ EINV_STATUS: 'NOT_SUBMITTED', EINV_RESULTS: { status: 'ERROR', ERRORS: [{ EINV_CODE: 'x', EINV_MESSAGE: 'الرقم الضريبي غير صحيح' }] } }))
  assert.deepEqual(refused, { status: 'rejected', error: 'الرقم الضريبي غير صحيح' })
  assert.equal(readFotaraAnswer(401, JSON.stringify({ message: 'Unauthorized' })).status, 'rejected')
  assert.equal(readFotaraAnswer(502, '<html>Bad gateway</html>').status, 'unknown')
  assert.equal(readFotaraAnswer(500, JSON.stringify({ message: 'oops' })).status, 'unknown')
})

/* ---------- the whole way: the till, the outbox, the owner ---------- */

interface Sent { clientId: string | null; secret: string | null; xml: string }
/** Stands in for the national system. `answer` decides what it says to each document. */
function standIn(answer: (xml: string, n: number) => Response | Promise<Response>) {
  const sent: Sent[] = []
  const before = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init)
    if (!req.url.startsWith('https://backend.jofotara.gov.jo/')) return before(input, init)
    assert.equal(new URL(req.url).pathname, '/core/invoices/')
    const body = (await req.json()) as { invoice: string }
    const xml = Buffer.from(body.invoice, 'base64').toString('utf8')
    sent.push({ clientId: req.headers.get('Client-Id'), secret: req.headers.get('Secret-Key'), xml })
    return answer(xml, sent.length)
  }) as typeof fetch
  return { sent, restore: () => { globalThis.fetch = before } }
}
const accept = (xml: string) => new Response(JSON.stringify({ EINV_STATUS: 'SUBMITTED', EINV_RESULTS: { status: 'PASS', ERRORS: [] }, EINV_QR: `QR:${one(xml, 'ID')}`, EINV_NUM: 'E1' }), { status: 200 })
const refuse = (msg: string) => new Response(JSON.stringify({ EINV_STATUS: 'NOT_SUBMITTED', EINV_RESULTS: { status: 'ERROR', ERRORS: [{ EINV_MESSAGE: msg }] } }), { status: 200 })

const MANAGER = { staffId: 'st-test-manager', pin: '1234' }
const event = (app: App, token: string, type: string, payload: object) => app.call('POST', '/api/events', { token, body: { type, payload } })
const till = (id: string, pay?: string) => ({ id, table: 'counter', takeaway: true, lines: [{ id: 'cappuccino', qty: 2 }], ...(pay ? { pay } : {}) })
const KEYS = { enabled: true, track: 'sales', taxNumber: '12345678', name: 'مطعم التجربة', sequence: '1234567', clientId: 'client-1', secretKey: 'secret-1' }
const docs = async (app: App, owner: string) => (await app.call('GET', '/api/admin/fotara', { token: owner })).body

test('a paid order gets a tax invoice with its QR on the receipt; a cancelled one gets a return', async () => {
  const app = await createApp()
  const owner = await app.signInOwner()
  const screen = await app.pairScreen()
  const jo = standIn(accept)
  try {
    // off: nothing is queued, nothing is sent
    await event(app, screen, 'order.created', till('order-fo-00', 'cash'))
    assert.equal((await docs(app, owner)).docs.length, 0)

    const saved = await app.call('PUT', '/api/admin/fotara', { token: owner, body: KEYS })
    assert.equal(saved.status, 200)
    assert.equal(saved.body.config.ready, true)
    assert.equal(saved.body.config.hasSecret, true)
    assert.ok(!JSON.stringify(saved.body).includes('secret-1'), 'the secret key never comes back')
    assert.equal(saved.body.config.pricesIncludeTax, true, 'no tax on top: the 16% is inside the prices')
    assert.equal((await app.call('GET', '/api/branch', { token: screen })).body.fotara.taxNumber, '12345678')

    const a = (await event(app, screen, 'order.created', till('order-fo-01', 'cash'))).body.order
    await app.idle() // the invoice goes by itself, right after the till got its answer
    assert.equal(jo.sent.length, 1)
    assert.deepEqual([jo.sent[0].clientId, jo.sent[0].secret], ['client-1', 'secret-1'])
    assert.match(jo.sent[0].xml, /name="012">388</)
    assert.equal(Number(one(jo.sent[0].xml.slice(jo.sent[0].xml.indexOf('<cac:LegalMonetaryTotal>')), 'PayableAmount')), a.total, 'the invoice is what was paid')
    assert.equal(one(jo.sent[0].xml, 'ID'), 'INV-000001')
    const receipt = (await app.call('GET', `/api/fotara?order=${a.id}`, { token: screen })).body.doc
    assert.deepEqual(receipt, { number: 'INV-000001', status: 'accepted', qr: 'QR:INV-000001' })

    // paid later at the table, by card
    const b = (await event(app, screen, 'order.created', till('order-fo-02'))).body.order
    assert.equal((await app.call('GET', `/api/fotara?order=${b.id}`, { token: screen })).body.doc, null, 'not paid: no invoice')
    await event(app, screen, 'order.paid', { id: b.id, pay: 'card' })
    await event(app, screen, 'order.paid', { id: b.id, pay: 'card' }) // a second tap changes nothing
    await app.idle()
    assert.equal(jo.sent.length, 2)
    assert.equal(one(jo.sent[1].xml, 'ID'), 'INV-000002')

    // a paid order is cancelled by a manager: its invoice is given back
    assert.equal((await event(app, screen, 'order.cancelled', { id: a.id, ...MANAGER, reason: 'طلب بالغلط' })).status, 200)
    await app.idle()
    assert.equal(jo.sent.length, 3)
    assert.match(jo.sent[2].xml, /name="012">381</)
    assert.match(jo.sent[2].xml, /<cac:InvoiceDocumentReference>\s*<cbc:ID>INV-000001</)
    assert.match(jo.sent[2].xml, /<cbc:InstructionNote>طلب بالغلط</)

    const list = await docs(app, owner)
    assert.deepEqual(list.docs.map((d: { number: string; status: string; kind: string }) => [d.number, d.kind, d.status]), [['RET-000003', 'credit', 'accepted'], ['INV-000002', 'invoice', 'accepted'], ['INV-000001', 'invoice', 'accepted']])
    assert.equal(list.counts.accepted, 3)
    await flushFotara(app.env)
    assert.equal(jo.sent.length, 3, 'nothing is sent twice')
  } finally { jo.restore() }
})

test('the till never waits for the tax system: what could not be sent goes later, as the same document', async () => {
  const app = await createApp()
  const owner = await app.signInOwner()
  const screen = await app.pairScreen()
  let mode: 'down' | 'unclear' | 'up' = 'down'
  const jo = standIn(xml => { if (mode === 'down') throw new Error('unreachable'); return mode === 'unclear' ? new Response('<html>502</html>', { status: 502 }) : accept(xml) })
  try {
    // the details are not complete yet: the invoice waits for them
    await app.call('PUT', '/api/admin/fotara', { token: owner, body: { ...KEYS, secretKey: '' } })
    const early = (await event(app, screen, 'order.created', till('order-fw-00', 'cash'))).body.order
    // paid and cancelled before its invoice ever went out: nothing will be sent for it at all
    const gone = (await event(app, screen, 'order.created', till('order-fw-0x', 'cash'))).body.order
    await event(app, screen, 'order.cancelled', { id: gone.id, ...MANAGER, reason: 'x' })
    await app.idle()
    await flushFotara(app.env)
    assert.equal(jo.sent.length, 0)
    const waiting = await docs(app, owner)
    assert.deepEqual(waiting.config.problems, ['keys'])
    assert.deepEqual([waiting.counts.pending, waiting.counts.void], [1, 1])
    await app.call('PUT', '/api/admin/fotara', { token: owner, body: { secretKey: 'secret-1' } })
    await app.idle()

    const paid = await event(app, screen, 'order.created', till('order-fw-01', 'cash'))
    assert.equal(paid.status, 200, 'the money is taken although the tax system is down')
    await app.idle()
    assert.equal((await app.call('GET', `/api/fotara?order=${paid.body.order.id}`, { token: screen })).body.doc.status, 'pending')
    const first = jo.sent.find(s => s.xml.includes('<cbc:ID>INV-000002<'))!.xml

    // an answer that is not clear: the sale may be recorded, so only the very same document may go again
    mode = 'unclear'
    app.db.raw.exec('UPDATE fotara_docs SET next_try = 0')
    await flushFotara(app.env)
    assert.equal((await docs(app, owner)).counts.unknown, 2)
    mode = 'up'
    app.db.raw.exec('UPDATE fotara_docs SET next_try = 0')
    await flushFotara(app.env)
    const again = jo.sent.filter(s => s.xml.includes('<cbc:ID>INV-000002<'))
    assert.ok(again.length >= 3)
    assert.ok(again.every(s => s.xml === first), 'every try carried the same document, uuid and all')
    assert.equal((await docs(app, owner)).counts.accepted, 2)
    assert.equal((await app.call('GET', `/api/fotara?order=${early.id}`, { token: screen })).body.doc.status, 'accepted')
    assert.deepEqual([...new Set(jo.sent.map(s => one(s.xml, 'ID')))].sort(), ['INV-000001', 'INV-000002'], 'the dropped invoice left no gap in the numbers and was never sent')
  } finally { jo.restore() }
})

test('a refused invoice is kept with its reason; the owner fixes the details and resends it under the same number', async () => {
  const app = await createApp()
  const owner = await app.signInOwner()
  const screen = await app.pairScreen()
  const jo = standIn(xml => (xml.includes('<cbc:CompanyID>99999999<') ? refuse('الرقم الضريبي غير صحيح') : accept(xml)))
  try {
    await app.call('PUT', '/api/admin/fotara', { token: owner, body: { ...KEYS, taxNumber: '99999999' } })
    // 16% added on top of the prices this time
    await app.call('PUT', '/api/admin/settings', { token: owner, body: { taxRate: 16 } })
    assert.equal((await docs(app, owner)).config.pricesIncludeTax, false)
    const o = (await event(app, screen, 'order.created', till('order-fr-01', 'card'))).body.order
    await app.idle()
    let list = await docs(app, owner)
    assert.equal(list.docs[0].status, 'rejected')
    assert.equal(list.docs[0].error, 'الرقم الضريبي غير صحيح')
    await flushFotara(app.env)
    assert.equal(jo.sent.length, 1, 'a refused document is not sent again by itself')

    await app.call('PUT', '/api/admin/fotara', { token: owner, body: { taxNumber: '12345678' } })
    list = (await app.call('POST', `/api/admin/fotara/${list.docs[0].n}/resend`, { token: owner })).body
    assert.equal(list.docs[0].status, 'accepted')
    assert.equal(list.docs[0].number, 'INV-000001')
    const xml = jo.sent[1].xml
    assert.match(xml, /<cbc:CompanyID>12345678</)
    const total = xml.slice(xml.indexOf('<cac:LegalMonetaryTotal>'))
    assert.ok(Math.abs(Number(one(total, 'PayableAmount')) - o.total) < 0.0006, 'tax on top: within half a fils of the till')
    assert.ok(Math.abs(Number(one(total, 'TaxExclusiveAmount')) - o.subtotal) < 0.0000015)
    const detail = await app.call('GET', `/api/admin/fotara/${list.docs[0].n}`, { token: owner })
    assert.equal(detail.body.xml, xml)

    // an income-only seller cannot add a tax on top: the link says so instead of sending wrong invoices
    assert.deepEqual((await app.call('PUT', '/api/admin/fotara', { token: owner, body: { track: 'income' } })).body.config.problems, ['incomeTax'])
    assert.equal((await app.call('GET', '/api/admin/fotara', { token: screen })).status, 401)
  } finally {
    await app.call('PUT', '/api/admin/settings', { token: owner, body: { taxRate: 0 } })
    jo.restore()
  }
})
