import assert from 'node:assert/strict'
import { test } from 'node:test'
import { menuCsv, mergeSheet, parseCsv, readSheet } from '../../Shared/menu/sheet.ts'
import type { MenuData } from '../../Shared/menu/types.ts'

const base: MenuData = {
  stations: [{ id: 'bar', ar: 'البار', en: 'Bar' }],
  categories: [{ id: 'coffee', ar: 'قهوة', en: 'Coffee', kind: 'drink', station: 'bar', items: [{ id: 'latte', ar: 'لاتيه', en: 'Latte', dAr: '', dEn: '', price: 3, al: ['dairy'] }] }]
}

test('a sheet in Arabic headers changes prices by name and adds new items and categories', () => {
  const csv = 'القسم,الاسم,السعر,مسببات الحساسية\r\nقهوة,لاتيه,"3,5",الحليب\r\nحلويات,كنافة,٤,"المكسرات، الغلوتين"\r\n,,,\r\nحلويات,,2,\r\nحلويات,بسبوسة,غالي,\r\n'
  const { rows, problems, missing } = readSheet(parseCsv(csv))
  assert.deepEqual(missing, [])
  assert.equal(rows.length, 2)
  assert.deepEqual(problems.map(p => p.problem), ['no name', 'bad price'])
  assert.deepEqual(rows[1].al, ['treenuts', 'gluten'])
  const r = mergeSheet(base, rows, { ar: 'عام', en: 'General' })
  assert.equal(r.updated, 1)
  assert.equal(r.added, 1)
  assert.equal(r.categories, 1)
  assert.equal(r.menu.categories[0].items[0].price, 3.5)
  assert.equal(r.menu.categories[1].items[0].price, 4)
  assert.equal(base.categories[0].items[0].price, 3, 'the menu passed in is untouched')
})

test('the downloaded menu reads back the same', () => {
  const again = readSheet(parseCsv(menuCsv(base, 'en')))
  assert.equal(again.rows[0].en, 'Latte')
  assert.deepEqual(again.rows[0].al, ['dairy'])
  const r = mergeSheet(base, again.rows, { ar: 'عام', en: 'General' })
  assert.equal(r.added, 0)
  assert.equal(r.updated, 1)
})

test('a sheet without a name or a price column is refused whole', () => {
  assert.deepEqual(readSheet([['foo', 'bar'], ['a', 'b']]).missing, ['ar', 'price'])
})
