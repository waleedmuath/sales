import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { addMonths, subStatus } from '../../Shared/platform/status.ts'
import platform, { type PlatformEnv } from '../platform/index.ts'
import { forgetSubscription } from '../src/lib/subscription.ts'
import { createD1 } from './d1.ts'
import { createApp, newOrder } from './harness.ts'

const DAY = 86_400_000
const KEY = 'platform-key-for-tests-0123456789'

function platformApp() {
  const db = createD1([readFileSync(new URL('../platform/migrations/0001_platform.sql', import.meta.url), 'utf8')])
  const env: PlatformEnv = { DB: db.d1, PLATFORM_KEY: KEY }
  const call = async (method: string, path: string, body?: unknown, auth = KEY) => {
    const res = await platform.fetch(new Request(`https://platform.test${path}`, { method, headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }), env)
    const text = await res.text()
    let json: any = null
    try { json = JSON.parse(text) } catch { json = text }
    return { status: res.status, body: json }
  }
  return { db, env, call }
}

test('subscription states: trial, paid, grace, suspended', () => {
  const now = Date.UTC(2026, 10, 16)
  assert.equal(subStatus({ trialEnds: now + 5 * DAY, paidUntil: null, suspended: false }, now).state, 'trial')
  assert.equal(subStatus({ trialEnds: now + 5 * DAY, paidUntil: null, suspended: false }, now).daysLeft, 5)
  assert.equal(subStatus({ trialEnds: now - 40 * DAY, paidUntil: now + DAY, suspended: false }, now).state, 'active')
  assert.equal(subStatus({ trialEnds: now - 3 * DAY, paidUntil: null, suspended: false }, now).state, 'due')
  assert.equal(subStatus({ trialEnds: now - 8 * DAY, paidUntil: null, suspended: false }, now).state, 'suspended')
  assert.equal(subStatus({ trialEnds: now + 5 * DAY, paidUntil: null, suspended: true }, now).state, 'suspended')
  assert.equal(new Date(addMonths(Date.UTC(2026, 0, 31), 1)).toISOString().slice(0, 10), '2026-02-28')
})

test('the panel needs the platform key; a restaurant is added, paid and stopped', async () => {
  const p = platformApp()
  assert.equal((await p.call('GET', '/api/venues', undefined, 'wrong')).status, 401)
  const page = await p.call('GET', '/')
  assert.equal(page.status, 200)
  assert.match(String(page.body), /منصة سلس/)

  const made = await p.call('POST', '/api/venues', { slug: 'olive-house', name: 'بيت الزيتون', monthlyPrice: 30 })
  assert.equal(made.status, 201)
  assert.equal(made.body.venue.status.state, 'trial')
  assert.equal(made.body.venue.status.daysLeft, 14)
  assert.equal((await p.call('POST', '/api/venues', { slug: 'olive-house' })).status, 409)
  assert.equal((await p.call('POST', '/api/venues', { slug: 'Bad Slug!' })).status, 400)

  // the restaurant asks with its own key; a wrong key gets nothing
  const venueKey = made.body.key as string
  assert.equal((await p.call('GET', '/api/status', undefined, `olive-house:${venueKey}`)).body.state, 'trial')
  assert.equal((await p.call('GET', '/api/status', undefined, 'olive-house:nope')).status, 401)
  assert.equal((await p.call('GET', '/api/status', undefined, KEY)).status, 401, 'the platform key is not a venue key')

  // two months paid: the paid time starts after the trial
  const paid = await p.call('POST', '/api/venues/olive-house/payments', { amount: 60, months: 2, method: 'cliq' })
  assert.equal(paid.status, 200)
  assert.equal(paid.body.venue.status.state, 'active', 'paid shows as paid even inside the trial')
  assert.ok(paid.body.venue.paidUntil > made.body.venue.trialEnds + 55 * DAY)

  const list = await p.call('GET', '/api/venues')
  assert.equal(list.body.venues[0].lastSeen > 0, true)
  assert.equal(list.body.payments.length, 1)

  assert.equal((await p.call('PUT', '/api/venues/olive-house', { suspended: true })).body.venue.status.state, 'suspended')
  // a new key: the old one stops
  const rotated = await p.call('POST', '/api/venues/olive-house/key')
  assert.equal((await p.call('GET', '/api/status', undefined, `olive-house:${venueKey}`)).status, 401)
  assert.equal((await p.call('GET', '/api/status', undefined, `olive-house:${rotated.body.key}`)).body.state, 'suspended')
})

test('a suspended restaurant stops phone orders but its till works; an unreachable platform stops nothing', async () => {
  const p = platformApp()
  const made = await p.call('POST', '/api/venues', { slug: 'cafe', name: 'Cafe' })
  await p.call('PUT', '/api/venues/cafe', { suspended: true })

  forgetSubscription()
  const app = await createApp({ PLATFORM_URL: 'https://platform.test', PLATFORM_VENUE: 'cafe', PLATFORM_VENUE_KEY: made.body.key })
  // the harness stands in for fetch; send the platform's address to the platform Worker
  const harnessFetch = globalThis.fetch
  let platformUp = true
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init)
    if (req.url.startsWith('https://platform.test/')) {
      if (!platformUp) throw new Error('down')
      return platform.fetch(req, p.env)
    }
    return harnessFetch(input, init)
  }) as typeof fetch
  try {
    const guest = await app.signIn()
    await app.join(guest)
    const r = await app.call('POST', '/api/me/orders', { token: guest, body: newOrder('order-sub-01') })
    assert.equal(r.status, 402)
    assert.equal(r.body.error, 'subscription')

    const screen = await app.pairScreen()
    const till = await app.call('POST', '/api/events', { token: screen, body: { type: 'order.created', payload: { id: 'order-sub-02', table: 'counter', takeaway: true, lines: [{ id: 'cappuccino', qty: 1 }], pay: 'cash' } } })
    assert.equal(till.status, 200, 'the till keeps working')

    const owner = await app.signInOwner()
    assert.equal((await app.call('GET', '/api/admin/subscription', { token: owner })).body.subscription.state, 'suspended')

    // paid again: the next fresh check lets orders through
    await p.call('POST', '/api/venues/cafe/payments', { amount: 30, months: 1 })
    assert.equal((await app.call('GET', '/api/admin/subscription', { token: owner })).body.subscription.state, 'active')
    assert.equal((await app.call('POST', '/api/me/orders', { token: guest, body: newOrder('order-sub-03') })).status, 200)

    // the platform goes down: the last answer stands, nothing is stopped
    platformUp = false
    forgetSubscription()
    assert.equal((await app.call('POST', '/api/me/orders', { token: guest, body: newOrder('order-sub-04') })).status, 200)
  } finally {
    globalThis.fetch = harnessFetch
    forgetSubscription()
  }
})
