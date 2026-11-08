import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp, type App } from './harness.ts'

const MANAGER = { staffId: 'st-test-manager', pin: '1234' }
const WAITER = { staffId: 'st-test-waiter', pin: '3456' }

const setup = {
  tracks: [
    { id: 't1', title: 'Morning', src: '/media/morning.mp3', kind: 'file' },
    { id: 't2', title: 'Radio', src: 'https://radio.example/live', kind: 'stream' }
  ],
  playlists: [{ id: 'p1', name: 'Calm', trackIds: ['t1', 't2'], shuffle: false }],
  zones: [{ id: 1, name: 'Hall', enabled: true }, { id: 2, name: 'Terrace', enabled: true }]
}

const event = (app: App, token: string, type: string, payload: object) => app.call('POST', '/api/events', { token, body: { type, payload } })

test('a branch starts with one silent zone and an empty library', async () => {
  const app = await createApp()
  const screen = await app.pairScreen()
  const r = await app.call('GET', '/api/audio', { token: screen })
  assert.equal(r.status, 200)
  assert.equal(r.body.zones.length, 1)
  assert.equal(r.body.tracks.length, 0)
  assert.equal(r.body.live['1'].playing, false)
})

test('only the manager saves the setup, and bad sources are dropped', async () => {
  const app = await createApp()
  const screen = await app.pairScreen()
  assert.equal((await event(app, screen, 'audio.save', { ...setup, ...WAITER })).status, 404, 'a waiter is not a manager')
  assert.equal((await event(app, screen, 'audio.save', { ...setup })).status, 404, 'no PIN')

  const bad = { ...setup, tracks: [...setup.tracks, { id: 'x', title: 'evil', src: 'javascript:alert(1)' }, { id: 'y', title: 'up', src: '/media/../secret' }] }
  assert.equal((await event(app, screen, 'audio.save', { ...bad, ...MANAGER })).status, 200)
  const r = await app.call('GET', '/api/audio', { token: screen })
  assert.deepEqual(r.body.tracks.map((t: { id: string }) => t.id), ['t1', 't2'])
  assert.equal(r.body.zones.length, 2)
})

test('commands change one zone or all of them; a zone with no playlist cannot play', async () => {
  const app = await createApp()
  const screen = await app.pairScreen()
  await event(app, screen, 'audio.save', { ...setup, ...MANAGER })

  await event(app, screen, 'audio.control', { zone: 1, action: 'play', ...MANAGER })
  assert.equal((await app.call('GET', '/api/audio', { token: screen })).body.live['1'].playing, false, 'nothing chosen to play yet')

  await event(app, screen, 'audio.control', { zone: 1, action: 'playlist', playlistId: 'p1', ...MANAGER })
  await event(app, screen, 'audio.control', { zone: 1, action: 'volume', value: 70, ...MANAGER })
  let live = (await app.call('GET', '/api/audio', { token: screen })).body.live
  assert.equal(live['1'].playing, true)
  assert.equal(live['1'].volume, 70)
  assert.equal(live['1'].cmd.type, 'restart')
  assert.equal(live['2'].playing, false, 'the other zone is untouched')

  const before = live['1'].cmd.n
  await event(app, screen, 'audio.control', { zone: 1, action: 'next', ...MANAGER })
  live = (await app.call('GET', '/api/audio', { token: screen })).body.live
  assert.equal(live['1'].cmd.n, before + 1)
  assert.equal(live['1'].cmd.type, 'next')

  await event(app, screen, 'audio.control', { zone: 'all', action: 'pause', ...MANAGER })
  live = (await app.call('GET', '/api/audio', { token: screen })).body.live
  assert.equal(live['1'].playing, false)

  assert.equal((await event(app, screen, 'audio.control', { zone: 1, action: 'explode', ...MANAGER })).status, 400)
  assert.equal((await event(app, screen, 'audio.control', { zone: 1, action: 'pause', ...WAITER })).status, 404)
})

test('a deleted playlist stops its zone; a removed zone is forgotten', async () => {
  const app = await createApp()
  const screen = await app.pairScreen()
  await event(app, screen, 'audio.save', { ...setup, ...MANAGER })
  await event(app, screen, 'audio.control', { zone: 2, action: 'playlist', playlistId: 'p1', ...MANAGER })
  await event(app, screen, 'audio.report', { zone: 2, trackId: 't1', playing: true })

  await event(app, screen, 'audio.save', { ...setup, playlists: [], zones: [setup.zones[1]], ...MANAGER })
  let r = await app.call('GET', '/api/audio', { token: screen })
  assert.equal(r.body.live['2'].playing, false)
  assert.equal(r.body.live['2'].playlistId, null)

  await event(app, screen, 'audio.save', { ...setup, zones: [setup.zones[0]], ...MANAGER })
  r = await app.call('GET', '/api/audio', { token: screen })
  assert.equal(r.body.live['2'], undefined)
  assert.equal(r.body.status.length, 0)
})

test('a player reports without a PIN, and an unchanged state answers 304', async () => {
  const app = await createApp()
  const screen = await app.pairScreen()
  await event(app, screen, 'audio.save', { ...setup, ...MANAGER })
  assert.equal((await event(app, screen, 'audio.report', { zone: 1, trackId: 't1', playing: true })).status, 200)

  const first = await app.call('GET', '/api/audio', { token: screen })
  assert.equal(first.body.status[0].trackId, 't1')
  assert.equal(first.body.status[0].playing, true)

  const etag = `"a${first.body.rev}-${first.body.status[0].ts}"`
  const again = await app.call('GET', '/api/audio', { token: screen, headers: { 'If-None-Match': etag } })
  assert.equal(again.status, 304)

  assert.equal((await app.call('POST', '/api/events', { body: { type: 'audio.report', payload: { zone: 1 } } })).status, 401, 'an unpaired caller is refused')
})
