import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createServices } from '../src/app.js';
import { parseCard } from '../src/domain/card.js';
import { sanitizeMenu } from '../src/domain/menu.js';
import { sanitizeNote } from '../src/domain/feedback.js';

function fresh() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'marouf-'));
  const clock = { t: Date.parse('2026-06-15T10:00:00Z') };
  const services = createServices({ dataDir }, { now: () => clock.t });
  return { services, clock, dataDir };
}

test('parseCard reads the QR text the guest page writes', () => {
  const card = parseCard('MC1;m=K7M2Q9XD;n=Omar%20Haddad;b=1990-05-12;a=treenuts,dairy,bogus;k=oat;s=less');
  assert.deepEqual(card, { member: 'K7M2Q9XD', name: 'Omar Haddad', birthday: '1990-05-12', allergies: ['treenuts', 'dairy'], milk: 'oat', sweet: 'less' });
});

test('parseCard accepts a bare member code and rejects everything else', () => {
  assert.deepEqual(parseCard(' k7m2-q9xd '), { member: 'K7M2Q9XD' });
  assert.equal(parseCard('hello'), null);
  assert.equal(parseCard('MC1;m=short'), null);
  assert.equal(parseCard('XX9;m=K7M2Q9XD'), null);
  assert.equal(parseCard(''), null);
});

test('parseCard drops impossible dates, unknown options and markup in names', () => {
  const card = parseCard('MC1;m=K7M2Q9XD;n=%3Cb%3EAli%3C%2Fb%3E;b=1990-02-31;k=soda;s=sweet');
  assert.deepEqual(card, { member: 'K7M2Q9XD', name: 'bAli/b' });
});

test('a new card starts with the welcome stamps; purchases fill it, a full card earns a free drink, redeeming spends it', async () => {
  const { services, clock } = fresh();
  const { customers } = services;
  const first = await customers.scan({ member: 'K7M2Q9XD', name: 'Omar' });
  assert.equal(first.customer.stamps, 2);
  assert.equal(first.customer.history[0].kind, 'welcome');
  let last;
  let reached = 0;
  for (let i = 0; i < 8; i++) {
    clock.t += 60_000;
    last = await customers.purchase('K7M2Q9XD');
    if (last.rewardReached) reached += 1;
  }
  assert.equal(last.customer.stamps, 10);
  assert.equal(reached, 1);
  assert.equal(last.customer.rewards, 1);
  assert.deepEqual(customers.card('K7M2Q9XD'), { known: true, stamps: 10, goal: 10, rewards: 1 });

  const spent = await customers.redeem('K7M2Q9XD');
  assert.equal(spent.customer.stamps, 0);
  assert.equal(spent.customer.redeemed, 1);
  await assert.rejects(() => customers.redeem('K7M2Q9XD'), /not full/);
});

test('a second purchase within seconds needs force; a retry with the same requestId does not double count', async () => {
  const { services, clock } = fresh();
  const { customers } = services;
  await customers.scan({ member: 'K7M2Q9XD' });
  const first = await customers.purchase('K7M2Q9XD', { requestId: 'req-1' });
  clock.t += 2000;
  const retry = await customers.purchase('K7M2Q9XD', { requestId: 'req-1' });
  assert.equal(retry.replayed, true);
  assert.equal(retry.customer.stamps, 3);
  assert.equal(retry.entry.id, first.entry.id);
  await assert.rejects(() => customers.purchase('K7M2Q9XD', { requestId: 'req-2' }), err => err.status === 409 && err.extra.code === 'duplicate');
  const forced = await customers.purchase('K7M2Q9XD', { requestId: 'req-3', force: true });
  assert.equal(forced.customer.stamps, 4);
});

test('undo takes back only the latest entry and only soon after', async () => {
  const { services, clock } = fresh();
  const { customers } = services;
  await customers.scan({ member: 'K7M2Q9XD' });
  const a = await customers.purchase('K7M2Q9XD');
  clock.t += 30_000;
  const b = await customers.purchase('K7M2Q9XD');
  await assert.rejects(() => customers.undo('K7M2Q9XD', a.entry.id), err => err.extra.code === 'not-latest');
  const undone = await customers.undo('K7M2Q9XD', b.entry.id);
  assert.equal(undone.customer.stamps, 3);
  clock.t += 11 * 60_000;
  await assert.rejects(() => customers.undo('K7M2Q9XD', a.entry.id), err => err.extra.code === 'too-late');
});

test('scanning refreshes what the card says and shows a birthday on the day', async () => {
  const { services } = fresh();
  const { customers } = services;
  const out = await customers.scan({ member: 'K7M2Q9XD', name: 'Omar', birthday: '1990-06-15', allergies: ['dairy'] });
  assert.equal(out.isNew, true);
  assert.equal(out.customer.birthday.today, true);
  const again = await customers.scan({ member: 'K7M2Q9XD', name: 'Omar H', allergies: [] });
  assert.equal(again.isNew, false);
  assert.equal(again.customer.name, 'Omar H');
  assert.deepEqual(again.customer.allergies, []);
  assert.equal(customers.list({ q: 'omar' }).total, 1);
  assert.equal(customers.list({ q: 'nobody' }).total, 0);
});

test('data survives a restart', async () => {
  const { services, dataDir, clock } = fresh();
  await services.customers.scan({ member: 'K7M2Q9XD', name: 'Omar' });
  await services.customers.purchase('K7M2Q9XD');
  const again = createServices({ dataDir }, { now: () => clock.t });
  assert.equal(again.customers.card('K7M2Q9XD').stamps, 3);
});

test('the menu is validated and edits need the revision they started from', async () => {
  const { services } = fresh();
  const current = services.menu.get();
  assert.equal(current.rev, 1);
  const edited = structuredClone(current.categories);
  edited[0].items[0].price = 4.5;
  edited[0].items[0].available = false;
  const saved = await services.menu.save(1, { categories: edited });
  assert.equal(saved.rev, 2);
  assert.equal(services.menu.get().categories[0].items[0].available, false);
  await assert.rejects(() => services.menu.save(1, { categories: edited }), err => err.status === 409);
  assert.throws(() => sanitizeMenu({ categories: [{ id: 'x', en: 'X', ar: 'س', items: [{ id: 'a', en: 'A', ar: 'ا', price: -1 }] }] }), /price/);
  assert.throws(() => sanitizeMenu({ categories: [{ id: 'x', en: 'X', ar: 'س', items: [{ id: 'a', en: 'A', ar: 'ا', price: 1, al: ['lava'] }] }] }), /allergen/);
  assert.throws(() => sanitizeMenu({ categories: [] }), /sections/);
});

test('feedback is anonymous, validated, normalised and de-duplicated', async () => {
  const { services } = fresh();
  const { feedback } = services;
  assert.throws(() => sanitizeNote({ rating: 0, text: 'x' }), /rating or a few words/);
  assert.throws(() => sanitizeNote({ rating: 9 }), /0 to 5/);
  const note = { rating: 4, tags: ['Coffee', 'القهوة', 'Service', 'free text'], text: 'Nice <script>', table: '7', lang: 'ar', clientId: 'abcdef123456', name: 'Omar', phone: '079' };
  const a = await feedback.add(note);
  const b = await feedback.add(note);
  assert.equal(a.duplicate, false);
  assert.equal(b.duplicate, true);
  const { items } = feedback.list();
  assert.equal(items.length, 1);
  assert.deepEqual(Object.keys(items[0]).sort(), ['at', 'id', 'lang', 'rating', 'read', 'table', 'tags', 'text']);
  assert.deepEqual(items[0].tags, ['coffee', 'service', 'free text']);
  assert.equal(items[0].text, 'Nice script');
  const sum = feedback.summary();
  assert.equal(sum.average, 4);
  assert.equal(sum.unread, 1);
  assert.equal(sum.distribution[3], 1);
  await feedback.markAllRead();
  assert.equal(feedback.summary().unread, 0);
});

test('phone sign-in opens a card with the welcome stamps and gives the same card back on any phone', async () => {
  const { services } = fresh();
  const { customers } = services;
  const a = await customers.login('079 123 4567', 'K7M2Q9XD');
  assert.equal(a.created, true);
  assert.equal(a.member, 'K7M2Q9XD');
  assert.equal(a.stamps, 2);
  const b = await customers.login('+962791234567', 'ZZZZ9999');
  assert.equal(b.created, false);
  assert.equal(b.member, 'K7M2Q9XD');
  // a card a cashier scanned first keeps its stamps when its owner signs in
  await customers.scan({ member: 'AAAA2222' });
  await customers.purchase('AAAA2222');
  const c = await customers.login('0770000001', 'AAAA2222');
  assert.deepEqual([c.member, c.created, c.stamps], ['AAAA2222', false, 3]);
  // a code already tied to another number is not taken over: the new number gets its own
  const d = await customers.login('0770000002', 'AAAA2222');
  assert.notEqual(d.member, 'AAAA2222');
  assert.equal(d.created, true);
  await assert.rejects(() => customers.login('12', 'K7M2Q9XD'), err => err.extra.code === 'bad-phone');
  assert.equal(customers.get('K7M2Q9XD').phone, '962791234567');
});

test('an order stamps the card, lands in the guest history and the board, and its status drives the pager', async () => {
  const { services, clock } = fresh();
  const { customers, orders } = services;
  await customers.login('0791234567', 'K7M2Q9XD');
  const items = [{ id: 'spanish', q: 2 }, { id: 'croissant', q: 1 }];
  const out = await orders.create({ member: 'K7M2Q9XD', table: '7', items, requestId: 'r1', by: 'staff' });
  assert.equal(out.order.total, 8.25);
  assert.equal(out.order.dayNo, 1);
  assert.equal(out.customer.stamps, 3);
  assert.equal(out.customer.history[0].orderId, out.order.id);
  const again = await orders.create({ member: 'K7M2Q9XD', table: '7', items, requestId: 'r1' });
  assert.equal(again.replayed, true);
  assert.equal(customers.card('K7M2Q9XD').stamps, 3);

  assert.equal(orders.list().orders.length, 1);
  assert.deepEqual(orders.pagerFor({ member: 'K7M2Q9XD' }), { status: 'received', no: out.order.seq, dayNo: 1 });
  assert.equal(orders.pagerFor({ table: '07' }).status, 'received');
  assert.equal(orders.pagerFor({ member: 'NOBODY99' }).status, null);

  await orders.setStatus(out.order.id, 'preparing');
  await orders.setStatus(out.order.id, 'ready');
  assert.equal(orders.pagerFor({ member: 'K7M2Q9XD' }).status, 'ready');
  assert.equal(orders.historyFor('K7M2Q9XD')[0].lines[0].q, 2);

  assert.equal(await orders.collect({ member: 'OTHER123', no: out.order.seq }), false);
  assert.equal(await orders.collect({ member: 'K7M2Q9XD', no: out.order.seq }), true);
  assert.equal(orders.pagerFor({ member: 'K7M2Q9XD' }).status, null);
  assert.equal(orders.list().orders.length, 0);

  clock.t += 1000;
  const second = await orders.create({ member: 'K7M2Q9XD', items: [{ id: 'flat', q: 1 }] });
  assert.equal(second.order.dayNo, 2);
  assert.equal(second.customer.stamps, 4);
  const cancelled = await orders.cancel(second.order.id);
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(customers.card('K7M2Q9XD').stamps, 3);
  assert.equal(orders.historyFor('K7M2Q9XD').length, 1);
});

test('orders reject unknown, sold-out and badly counted items', async () => {
  const { services } = fresh();
  const { customers, orders, menu } = services;
  await customers.scan({ member: 'K7M2Q9XD' });
  await assert.rejects(() => orders.create({ member: 'K7M2Q9XD', items: [] }), /at least one/);
  await assert.rejects(() => orders.create({ member: 'K7M2Q9XD', items: [{ id: 'nope', q: 1 }] }), /unknown item/);
  await assert.rejects(() => orders.create({ member: 'K7M2Q9XD', items: [{ id: 'spanish', q: 0 }] }), /quantity/);
  await assert.rejects(() => orders.create({ member: 'NOBODY99', items: [{ id: 'spanish', q: 1 }] }), /unknown member/);
  const cats = structuredClone(menu.get().categories);
  cats[0].items[0].available = false;
  await menu.save(1, { categories: cats });
  await assert.rejects(() => orders.create({ member: 'K7M2Q9XD', items: [{ id: 'spanish', q: 1 }] }), err => err.extra.code === 'sold-out');
  assert.equal(customers.card('K7M2Q9XD').stamps, 2);
});
