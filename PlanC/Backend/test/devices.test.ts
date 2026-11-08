import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp } from './harness.ts'

const DAY = 86_400_000

test('a screen pairs once with a code, then reads its branch', async () => {
  const app = await createApp()
  const r = await app.call('POST', '/api/devices/pair', { body: { code: '111111', label: 'kitchen tv' } })
  assert.equal(r.status, 200)
  assert.equal(r.body.branch.id, 'test')
  assert.equal(r.body.purpose, 'screen')

  const branch = await app.call('GET', '/api/branch', { token: r.body.token })
  assert.equal(branch.status, 200)
  assert.equal(branch.body.tables.length, 10)

  assert.equal((await app.call('POST', '/api/devices/pair', { body: { code: '111111' } })).status, 403, 'a code works once')
  assert.equal((await app.call('POST', '/api/devices/pair', { body: { code: '999999' } })).status, 403)
})

test('screen routes need a paired device; a guest or nobody is refused', async () => {
  const app = await createApp()
  assert.equal((await app.call('GET', '/api/orders')).status, 401)
  const guest = await app.signIn()
  assert.equal((await app.call('GET', '/api/orders', { token: guest })).status, 401)
  const screen = await app.pairScreen()
  assert.equal((await app.call('GET', '/api/orders', { token: screen })).status, 200)
})

test('a screen cannot act as a camera', async () => {
  const app = await createApp()
  const screen = await app.pairScreen()
  const r = await app.call('POST', '/api/camera/report', { token: screen, body: { seq: 1, tables: {} } })
  assert.equal(r.status, 403)
  const camera = await app.pairScreen('222222')
  assert.equal((await app.call('POST', '/api/camera/report', { token: camera, body: { seq: 1, tables: {} } })).status, 200)
})

test('pairing attempts are limited per address', async () => {
  const app = await createApp()
  const codes = Array.from({ length: 12 }, (_, i) => String(300000 + i))
  const statuses: number[] = []
  for (const code of codes) statuses.push((await app.call('POST', '/api/devices/pair', { ip: '198.51.100.7', body: { code } })).status)
  assert.equal(statuses.filter(s => s === 403).length, 10)
  assert.equal(statuses.filter(s => s === 429).length, 2)
})

test('the owner can remove a device and its token stops working at once', async () => {
  const app = await createApp()
  const screen = await app.pairScreen()
  const owner = await app.signInOwner()
  const list = await app.call('GET', '/api/admin/branches/test/devices', { token: owner })
  assert.equal(list.body.devices.length, 1)

  const removed = await app.call('DELETE', `/api/admin/branches/test/devices/${list.body.devices[0].id}`, { token: owner })
  assert.equal(removed.status, 200)
  assert.equal((await app.call('GET', '/api/orders', { token: screen })).status, 401)
})

test('a screen nobody has used for 60 days stops working, a used one keeps working', async () => {
  const app = await createApp()
  const idle = await app.pairScreen('111111')
  const busy = await app.pairScreen('222222')
  assert.equal((await app.call('GET', '/api/orders', { token: idle })).status, 200)

  // age both sessions; only the one that was used recently survives
  const old = Date.now() - 61 * DAY
  app.db.raw.prepare(`UPDATE sessions SET last_seen = ? WHERE kind = 'device'`).run(old)
  app.db.raw.prepare(`UPDATE sessions SET last_seen = ? WHERE label LIKE 'camera:%'`).run(Date.now() - 30 * DAY)
  assert.equal((await app.call('GET', '/api/orders', { token: idle })).status, 401)
  assert.equal((await app.call('POST', '/api/camera/report', { token: busy, body: { seq: 1, tables: {} } })).status, 200)
})

test('a device session has a one year ceiling, not ten', async () => {
  const app = await createApp()
  await app.pairScreen()
  const row = app.db.raw.prepare(`SELECT created, expires FROM sessions WHERE kind = 'device'`).get() as { created: number; expires: number }
  assert.ok(row.expires - row.created <= 365 * DAY)
})
