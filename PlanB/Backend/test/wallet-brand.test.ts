import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULT_BRAND } from '../../Shared/brand/types.ts'
import { passColors, solidPng } from '../src/wallet/images.ts'
import { PASS } from '../../Digital Loyalty Card/pass.config.ts'

test('the demo venue keeps its black and gold pass; a venue of its own gets its card colour', () => {
  assert.deepEqual(passColors(DEFAULT_BRAND), { ...PASS.colors })
  const own = { ...DEFAULT_BRAND, nameEn: 'Olive House', nameAr: 'بيت الزيتون' }
  assert.equal(passColors({ ...own, cardColor: '#1F5F8B' }).background, '#1F5F8B')
  assert.equal(passColors({ ...own, cardColor: '#1F5F8B' }).foreground, '#FFFFFF', 'light writing on a dark colour')
  assert.equal(passColors({ ...own, cardColor: '#F2E6C9' }).foreground, '#141210', 'dark writing on a light colour')
  assert.equal(passColors({ ...own, accent: '#B8641F', cardStyle: 'dark' }).background, '#141210')
  assert.equal(passColors({ ...own, accent: '#B8641F', cardStyle: 'dark' }).foreground, '#B8641F')
})

test('the stand-in icon is a real PNG', () => {
  const png = new Uint8Array(solidPng(87, '#1F5F8B'))
  assert.deepEqual([...png.slice(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const v = new DataView(png.buffer)
  assert.equal(v.getUint32(16), 87)
  assert.equal(v.getUint32(20), 87)
})
