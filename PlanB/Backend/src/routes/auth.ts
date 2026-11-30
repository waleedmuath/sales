import { normalizePhone } from '../../../Shared/customers/logic.ts'
import { loyaltyOf } from '../../../Shared/customers/logic.ts'
import { isDev, type Env } from '../env.ts'
import { getSettings } from '../lib/settings.ts'
import { createSession, endSession, isOwnerPhone } from '../lib/auth.ts'
import { newToken, randomDigits, safeEqual, sha256 } from '../lib/crypto.ts'
import { first, run } from '../lib/db.ts'
import { fail, json, readJson, text, type Ctx, type Router } from '../lib/http.ts'
import { ipOf, limit } from '../lib/rate.ts'
import { sendSms } from '../messaging/sms.ts'
import { texts } from '../messaging/texts.ts'
import { createCustomer, customerByPhone, parseProfile } from '../store/customers.ts'

/*
  Signing in with a phone number. Signing up and signing in are the same steps:

    1. POST /api/auth/code    { phone, purpose }        an SMS code goes to the phone
    2. POST /api/auth/verify  { phone, code, purpose }  a known guest (or the owner) gets a session;
                                                         a new guest gets a short-lived signup ticket
    3. POST /api/auth/register { ticket, name, birthday, ... }  the new guest's account and session

  The guest's app keeps the session, so the next visit is already signed in; only a phone that has no
  session asks again.
*/

const CODE_MS = 5 * 60_000
const TICKET_MS = 15 * 60_000
const MAX_TRIES = 5

type Purpose = 'customer' | 'owner'

async function phoneFrom(c: Ctx<Env>, raw: unknown) {
  return normalizePhone(raw, c.env.COUNTRY_CODE) ?? fail(400, 'bad phone')
}

const codeHash = (phone: string, code: string) => sha256(`${phone}:${code}`)

export function authRoutes(r: Router<Env>) {
  r.post('/api/auth/code', async c => {
    const body = await readJson(c.req)
    const purpose: Purpose = body.purpose === 'owner' ? 'owner' : 'customer'
    const phone = await phoneFrom(c, body.phone)
    if (purpose === 'owner' && !(await isOwnerPhone(c.env, phone))) fail(403, 'not an owner')
    // each SMS costs money and could be used to pester someone: few per number, a few more per address
    await limit(c.env, `sms:${phone}`, 3, 10 * 60_000)
    await limit(c.env, `sms-ip:${ipOf(c.env, c.req)}`, 10, 60 * 60_000)
    const code = randomDigits(6)
    await run(c.env, 'INSERT INTO otp (phone, purpose, code_hash, expires, tries) VALUES (?, ?, ?, ?, 0) ON CONFLICT(phone, purpose) DO UPDATE SET code_hash = excluded.code_hash, expires = excluded.expires, tries = 0',
      phone, purpose, await codeHash(phone, code), Date.now() + CODE_MS)
    const lang = body.lang === 'en' ? 'en' : 'ar'
    await getSettings(c.env) // the brand name in the text
    const sent = await sendSms(c.env, phone, purpose === 'owner' ? texts.ownerCode(code) : texts.code(lang, code))
    if (!sent.ok) {
      console.error('SMS failed', sent.error)
      fail(502, 'sms failed')
    }
    return json({ ok: true, phone, expiresIn: CODE_MS / 1000 })
  })

  r.post('/api/auth/verify', async c => {
    const body = await readJson(c.req)
    const purpose: Purpose = body.purpose === 'owner' ? 'owner' : 'customer'
    const phone = await phoneFrom(c, body.phone)
    const code = text(body.code, 8).replace(/\D/g, '')
    // development only: a fixed test code (DEV_OTP in .dev.vars) signs in without an SMS
    const devCode = isDev(c.env) && !!c.env.DEV_OTP && safeEqual(code, c.env.DEV_OTP)
    const row = devCode
      ? { code_hash: await codeHash(phone, code), expires: Date.now() + CODE_MS, tries: 0 }
      : await first<{ code_hash: string; expires: number; tries: number }>(c.env, 'SELECT code_hash, expires, tries FROM otp WHERE phone = ? AND purpose = ?', phone, purpose)
    if (!row || row.expires < Date.now()) fail(410, 'code expired')
    if (row!.tries >= MAX_TRIES) fail(429, 'too many tries')
    if (!safeEqual(await codeHash(phone, code), row!.code_hash)) {
      await run(c.env, 'UPDATE otp SET tries = tries + 1 WHERE phone = ? AND purpose = ?', phone, purpose)
      fail(403, 'wrong code', { left: MAX_TRIES - row!.tries - 1 })
    }
    await run(c.env, 'DELETE FROM otp WHERE phone = ? AND purpose = ?', phone, purpose)

    if (purpose === 'owner') {
      if (!(await isOwnerPhone(c.env, phone))) fail(403, 'not an owner')
      return json({ ok: true, token: await createSession(c.env, 'owner', phone, null, 'admin') })
    }
    const known = await customerByPhone(c.env, phone)
    if (known) return json({ ok: true, token: await createSession(c.env, 'customer', known.id), customer: known, card: loyaltyOf(known) })
    // a new guest: the phone is proven, now their name and birthday make the account
    const ticket = newToken()
    await run(c.env, 'INSERT INTO otp (phone, purpose, code_hash, expires, tries) VALUES (?, ?, ?, ?, 0) ON CONFLICT(phone, purpose) DO UPDATE SET code_hash = excluded.code_hash, expires = excluded.expires, tries = 0',
      phone, 'signup', await sha256(ticket), Date.now() + TICKET_MS)
    return json({ ok: true, registered: false, ticket })
  })

  r.post('/api/auth/register', async c => {
    const body = await readJson(c.req)
    const phone = await phoneFrom(c, body.phone)
    const row = await first<{ code_hash: string; expires: number }>(c.env, `SELECT code_hash, expires FROM otp WHERE phone = ? AND purpose = 'signup'`, phone)
    if (!row || row.expires < Date.now() || !safeEqual(await sha256(text(body.ticket, 100)), row.code_hash)) fail(410, 'start again')
    const profile = parseProfile(body)
    if (!profile.name) fail(400, 'name required')
    if (!profile.birthday) fail(400, 'birthday required')
    const existing = await customerByPhone(c.env, phone)
    const customer = existing ?? await createCustomer(c.env, phone, profile)
    await run(c.env, `DELETE FROM otp WHERE phone = ? AND purpose = 'signup'`, phone)
    return json({ ok: true, token: await createSession(c.env, 'customer', customer.id), customer, card: loyaltyOf(customer) })
  })

  /**
   * Ordering without a phone number: only a name. The account has no loyalty card and every order it
   * places waits for the cashier to accept it (store/orders.ts), so nobody can flood the kitchen. The
   * table session checks (store/presence.ts) apply the same as for any guest.
   */
  r.post('/api/auth/quick', async c => {
    const body = await readJson(c.req)
    await limit(c.env, `quick:${ipOf(c.env, c.req)}`, 10, 60 * 60_000)
    const name = text(body.name, 40).trim() || (body.lang === 'en' ? 'Guest' : 'ضيف')
    const customer = await createCustomer(c.env, `quick:${newToken().slice(0, 24)}`, { name, lang: body.lang === 'en' ? 'en' : 'ar' })
    return json({ ok: true, token: await createSession(c.env, 'customer', customer.id), customer, card: loyaltyOf(customer) })
  })

  r.post('/api/auth/logout', async c => {
    await endSession(c)
    return json({ ok: true })
  })
}
