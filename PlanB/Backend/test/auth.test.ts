import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp, GUEST, NEW_GUEST, OWNER } from './harness.ts'

test('a known guest signs in with the SMS code and the session works', async () => {
  const app = await createApp()
  const sent = await app.call('POST', '/api/auth/code', { body: { phone: '0790000002' } })
  assert.equal(sent.status, 200)
  assert.equal(sent.body.phone, GUEST)
  const code = app.sms.at(-1)!.code

  const bad = await app.call('POST', '/api/auth/verify', { body: { phone: GUEST, code: code === '000000' ? '000001' : '000000' } })
  assert.equal(bad.status, 403)
  assert.equal(bad.body.left, 4)

  const ok = await app.call('POST', '/api/auth/verify', { body: { phone: GUEST, code } })
  assert.equal(ok.status, 200)
  assert.ok(ok.body.token)

  const me = await app.call('GET', '/api/me', { token: ok.body.token })
  assert.equal(me.status, 200)
  assert.equal(me.body.customer.id, 'TESTCARD')

  // a code works once
  const again = await app.call('POST', '/api/auth/verify', { body: { phone: GUEST, code } })
  assert.equal(again.status, 410)
})

test('five wrong codes lock the code, even the right one afterwards', async () => {
  const app = await createApp()
  await app.call('POST', '/api/auth/code', { body: { phone: GUEST } })
  const code = app.sms.at(-1)!.code
  const wrong = code === '111111' ? '222222' : '111111'
  for (let i = 0; i < 5; i++) assert.equal((await app.call('POST', '/api/auth/verify', { body: { phone: GUEST, code: wrong } })).status, 403)
  assert.equal((await app.call('POST', '/api/auth/verify', { body: { phone: GUEST, code } })).status, 429)
})

test('a new guest proves the phone, then registers with a name and birthday', async () => {
  const app = await createApp()
  await app.call('POST', '/api/auth/code', { body: { phone: NEW_GUEST } })
  const code = app.sms.at(-1)!.code
  const v = await app.call('POST', '/api/auth/verify', { body: { phone: NEW_GUEST, code } })
  assert.equal(v.body.registered, false)
  assert.ok(v.body.ticket)
  assert.equal(v.body.token, undefined)

  const noName = await app.call('POST', '/api/auth/register', { body: { phone: NEW_GUEST, ticket: v.body.ticket, birthday: '1990-01-01' } })
  assert.equal(noName.status, 400)
  const wrongTicket = await app.call('POST', '/api/auth/register', { body: { phone: NEW_GUEST, ticket: 'nope', name: 'Sami', birthday: '1990-01-01' } })
  assert.equal(wrongTicket.status, 410)

  const reg = await app.call('POST', '/api/auth/register', { body: { phone: NEW_GUEST, ticket: v.body.ticket, name: 'Sami', birthday: '1990-01-01' } })
  assert.equal(reg.status, 200)
  assert.ok(reg.body.token)
  assert.equal(reg.body.customer.name, 'Sami')
})

test('SMS codes are limited per number and per address', async () => {
  const app = await createApp()
  for (let i = 0; i < 3; i++) assert.equal((await app.call('POST', '/api/auth/code', { body: { phone: GUEST } })).status, 200)
  assert.equal((await app.call('POST', '/api/auth/code', { body: { phone: GUEST } })).status, 429)

  // one address asking for codes to many numbers
  let blocked = 0
  for (let i = 0; i < 12; i++) {
    const r = await app.call('POST', '/api/auth/code', { ip: '203.0.113.9', body: { phone: `+96279111${String(1000 + i)}` } })
    if (r.status === 429) blocked++
  }
  assert.equal(blocked, 2)
})

test('logging out ends the session', async () => {
  const app = await createApp()
  const token = await app.signIn()
  assert.equal((await app.call('GET', '/api/me', { token })).status, 200)
  await app.call('POST', '/api/auth/logout', { token })
  assert.equal((await app.call('GET', '/api/me', { token })).status, 401)
})

test('only a listed owner can get an owner code, and an owner session reaches Admin routes', async () => {
  const app = await createApp()
  assert.equal((await app.call('POST', '/api/auth/code', { body: { phone: GUEST, purpose: 'owner' } })).status, 403)

  const owner = await app.signInOwner()
  assert.equal((await app.call('GET', '/api/admin/branches/test/devices', { token: owner })).status, 200)

  // a guest's session is not an owner's
  const guest = await app.signIn()
  assert.equal((await app.call('GET', '/api/admin/branches/test/devices', { token: guest })).status, 401)
  assert.equal((await app.call('GET', '/api/admin/branches/test/devices')).status, 401)
})

/* ---------- the development shortcuts must not exist outside development ---------- */

const prod = { ENVIRONMENT: 'production', SMS_PROVIDER: 'twilio', DEV_OTP: undefined } as const

test('the fixed test code signs in only when ENVIRONMENT is exactly "development"', async () => {
  const dev = await createApp({ ENVIRONMENT: 'development', SMS_PROVIDER: 'console', DEV_OTP: '123456' })
  assert.ok((await dev.call('POST', '/api/auth/verify', { body: { phone: GUEST, code: '123456' } })).body.token)

  // production, a misspelt value and a missing value all refuse it, as if development mode were never asked for
  for (const environment of ['production', 'Development', 'dev', 'staging', '']) {
    const app = await createApp({ ENVIRONMENT: environment, DEV_OTP: '123456', PUBLIC_URL: 'https://cafe.test', SMS_PROVIDER: 'twilio' })
    const r = await app.call('POST', '/api/auth/verify', { body: { phone: GUEST, code: '123456' } })
    // a deploy that still has DEV_OTP is refused altogether (503); either way no session
    assert.ok([410, 503].includes(r.status), `ENVIRONMENT=${JSON.stringify(environment)} gave ${r.status}`)
    assert.equal(r.body.token, undefined)
  }
})

test('the console SMS provider works only in development', async () => {
  const app = await createApp({ ENVIRONMENT: 'production', SMS_PROVIDER: 'console' })
  const r = await app.call('POST', '/api/auth/code', { body: { phone: GUEST } })
  assert.equal(r.status, 503)
  assert.equal(app.sms.length, 0)
})

test('a production deploy with development settings left in it serves no API', async () => {
  for (const bad of [{ PUBLIC_URL: 'http://localhost:8787' }, { SMS_PROVIDER: 'console' }, { DEV_OTP: '123456' }]) {
    const app = await createApp({ ...prod, PUBLIC_URL: 'https://cafe.test', ...bad })
    assert.equal((await app.call('GET', '/api/health')).status, 503, JSON.stringify(bad))
  }
  const fine = await createApp({ ...prod, PUBLIC_URL: 'https://cafe.test' })
  assert.equal((await fine.call('GET', '/api/health')).status, 200)
})

test('in production a request that did not come through Cloudflare is refused, not counted under one shared address', async () => {
  const app = await createApp({ ...prod, PUBLIC_URL: 'https://cafe.test' })
  const r = await app.call('POST', '/api/auth/code', { ip: null, body: { phone: OWNER } })
  assert.equal(r.status, 400)
})
