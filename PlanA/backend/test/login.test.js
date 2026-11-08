import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createApi, createServices } from '../src/app.js';

/* Sign-in is two steps (a text message code, then the login); these tests drive the real API over HTTP. */

async function start({ devOtp = '', sendSms } = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'marouf-login-'));
  const clock = { t: Date.parse('2026-06-15T10:00:00Z') };
  const texts = [];
  const env = { dataDir, staffKey: 'k'.repeat(16), adminKey: '', trustCloudflare: false, production: false, devOtp };
  const services = createServices(env, {
    now: () => clock.t,
    sendSms: sendSms || (async (to, body) => { texts.push({ to, body, code: /\d{6}/.exec(body)?.[0] }); return { ok: true }; })
  });
  const api = createApi(env, services);
  const server = http.createServer((req, res) => api(req, res, new URL(req.url, 'http://localhost')));
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (url, body) => {
    const r = await fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  return { post, texts, clock, services, close: () => server.close() };
}

test('a number cannot be signed in without its text message code', async () => {
  const app = await start();
  try {
    assert.equal((await app.post('/api/loyalty/login', { phone: '0791234567' })).status, 400);
    assert.equal((await app.post('/api/loyalty/login', { phone: '0791234567', code: '123456' })).status, 410);
    assert.equal(app.services.customers.byPhone('0791234567'), null, 'no card was opened');
  } finally { app.close(); }
});

test('the code arrives by text message, signs the guest in once, and cannot be used again', async () => {
  const app = await start();
  try {
    const sent = await app.post('/api/loyalty/code', { phone: '079 123 4567', lang: 'en' });
    assert.equal(sent.status, 200);
    assert.equal(app.texts.length, 1);
    assert.equal(app.texts[0].to, '962791234567');
    assert.match(app.texts[0].body, /Marouf/);
    const { code } = app.texts[0];

    const ok = await app.post('/api/loyalty/login', { phone: '0791234567', code, member: 'K7M2Q9XD' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.created, true);
    assert.equal(ok.body.member, 'K7M2Q9XD');

    assert.equal((await app.post('/api/loyalty/login', { phone: '0791234567', code })).status, 410, 'a code works once');
  } finally { app.close(); }
});

test('a code is for the number it was sent to', async () => {
  const app = await start();
  try {
    await app.post('/api/loyalty/code', { phone: '0791234567' });
    const { code } = app.texts[0];
    const other = await app.post('/api/loyalty/login', { phone: '0797654321', code });
    assert.equal(other.status, 410);
  } finally { app.close(); }
});

test('five wrong codes lock it, even for the right code', async () => {
  const app = await start();
  try {
    await app.post('/api/loyalty/code', { phone: '0791234567' });
    const { code } = app.texts[0];
    const wrong = code === '111111' ? '222222' : '111111';
    const first = await app.post('/api/loyalty/login', { phone: '0791234567', code: wrong });
    assert.equal(first.status, 403);
    assert.equal(first.body.left, 4);
    for (let i = 0; i < 4; i++) assert.equal((await app.post('/api/loyalty/login', { phone: '0791234567', code: wrong })).status, 403);
    assert.equal((await app.post('/api/loyalty/login', { phone: '0791234567', code })).status, 429);
  } finally { app.close(); }
});

test('a code expires after five minutes', async () => {
  const app = await start();
  try {
    await app.post('/api/loyalty/code', { phone: '0791234567' });
    app.clock.t += 5 * 60_000 + 1000;
    assert.equal((await app.post('/api/loyalty/login', { phone: '0791234567', code: app.texts[0].code })).status, 410);
  } finally { app.close(); }
});

test('codes are rate limited: a pause between texts, and few asks per number', async () => {
  const app = await start();
  try {
    assert.equal((await app.post('/api/loyalty/code', { phone: '0791234567' })).status, 200);
    // asking again at once is refused by the pause; the attempt still counts against the number's three asks
    assert.equal((await app.post('/api/loyalty/code', { phone: '0791234567' })).status, 429);
    app.clock.t += 31_000;
    assert.equal((await app.post('/api/loyalty/code', { phone: '0791234567' })).status, 200);
    app.clock.t += 31_000;
    assert.equal((await app.post('/api/loyalty/code', { phone: '0791234567' })).status, 429);
    assert.equal(app.texts.length, 2);
    // another number is not affected
    assert.equal((await app.post('/api/loyalty/code', { phone: '0797654321' })).status, 200);
  } finally { app.close(); }
});

test('a bad phone number gets no text message', async () => {
  const app = await start();
  try {
    assert.equal((await app.post('/api/loyalty/code', { phone: '12' })).status, 400);
    assert.equal(app.texts.length, 0);
  } finally { app.close(); }
});

test('when the text message cannot be sent the guest is told, and no code is left behind', async () => {
  const app = await start({ sendSms: async () => ({ ok: false, error: 'provider down' }) });
  const logged = console.error;
  console.error = () => {};
  try {
    assert.equal((await app.post('/api/loyalty/code', { phone: '0791234567' })).status, 502);
    assert.equal((await app.post('/api/loyalty/login', { phone: '0791234567', code: '123456' })).status, 410);
  } finally { console.error = logged; app.close(); }
});

test('the fixed development code works only where it is configured', async () => {
  const dev = await start({ devOtp: '424242' });
  try {
    assert.equal((await dev.post('/api/loyalty/login', { phone: '0791234567', code: '424242' })).status, 200);
  } finally { dev.close(); }
  const plain = await start();
  try {
    assert.equal((await plain.post('/api/loyalty/login', { phone: '0791234567', code: '424242' })).status, 410);
  } finally { plain.close(); }
});

test('production refuses to start with the console provider, no provider, or a development code', () => {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const base = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, NODE_ENV: 'production', STAFF_KEY: 'k'.repeat(16), PUBLIC_URL: 'https://cafe.example' };
  const check = extra => spawnSync(process.execPath, ['-e', "import('./src/env.js').then(m => m.checkEnv())"], { cwd: path.join(dir, '..'), env: { ...base, ...extra }, encoding: 'utf8' });

  for (const bad of [{ SMS_PROVIDER: 'console' }, {}, { SMS_PROVIDER: 'twilio' }, { SMS_PROVIDER: 'unifonic', UNIFONIC_APP_SID: 'x', SMS_SENDER: 'Marouf', DEV_OTP: '123456' }]) {
    const r = check(bad);
    assert.notEqual(r.status, 0, `should refuse ${JSON.stringify(bad)}`);
  }
  const fine = check({ SMS_PROVIDER: 'unifonic', UNIFONIC_APP_SID: 'x', SMS_SENDER: 'Marouf' });
  assert.equal(fine.status, 0, fine.stderr);
});
