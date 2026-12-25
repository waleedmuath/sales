import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseMenu } from '../../Shared/menu/logic.ts'

const menu = (groups: unknown, parts: unknown) => ({
  stations: [{ id: 'bar', ar: 'البار', en: 'Bar' }],
  categories: [{
    id: 'sweets', ar: 'حلويات', en: 'Sweets', kind: 'food', station: 'bar', descGroups: groups,
    items: [{ id: 'cake', ar: 'كيك', en: 'Cake', dAr: '', dEn: '', price: 3, al: [], parts }]
  }]
})

test('a section keeps the kinds the owner picked and an item its words under each', () => {
  const m = parseMenu(menu(
    [{ id: 'fruit', ar: 'فواكه', en: 'Fruit' }, { id: 'nuts', ar: 'مكسرات', en: '' }, { id: 'bad id!', ar: 'x' }],
    [{ g: 'fruit', list: ['فراولة', ' موز ', 'فراولة', ''] }, { g: 'nuts', list: [] }]
  ), new Set())!
  const c = m.categories[0]
  assert.deepEqual(c.descGroups, [{ id: 'fruit', ar: 'فواكه', en: 'Fruit' }, { id: 'nuts', ar: 'مكسرات', en: 'مكسرات' }])
  assert.deepEqual(c.items[0].parts, [{ g: 'fruit', list: ['فراولة', 'موز'] }])
})

test('parts of a kind the section no longer has are dropped', () => {
  const m = parseMenu(menu([{ id: 'nuts', ar: 'مكسرات', en: 'Nuts' }], [{ g: 'fruit', list: ['موز'] }]), new Set())!
  assert.equal(m.categories[0].items[0].parts, undefined)
  const none = parseMenu(menu(undefined, [{ g: 'fruit', list: ['موز'] }]), new Set())!
  assert.equal(none.categories[0].descGroups, undefined)
  assert.equal(none.categories[0].items[0].parts, undefined)
})
