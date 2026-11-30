import { newMemberId } from '../../../Shared/ids.ts'
import { ALLERGEN_IDS, DIET_IDS, MILK_IDS, SWEET_IDS } from '../../../Shared/menu/catalog.ts'
import { validBirthday } from '../../../Shared/customers/logic.ts'
import type { Customer, Guest, ProfileInput } from '../../../Shared/customers/types.ts'
import type { Env } from '../env.ts'
import { randomBytes } from '../lib/crypto.ts'
import { first, parse, run } from '../lib/db.ts'
import { fail, list, text } from '../lib/http.ts'

export interface CustomerRow {
  id: string; phone: string; name: string; birthday: string | null; allergies: string; diets: string; filter: string
  milk: string | null; sweet: string | null; points: number; rewards_used: number; since: number; last_visit: number | null
  last_branch: string | null; gift_year: number | null; blocked: number; marketing: number; lang: string
  severe?: string; dislikes?: string; note?: string | null
}

export const toCustomer = (r: CustomerRow): Customer => ({
  id: r.id, phone: r.phone.startsWith('quick:') ? '' : r.phone, ...(r.phone.startsWith('quick:') ? { quick: true } : {}), name: r.name, allergies: parse<string[]>(r.allergies, []), diets: parse<string[]>(r.diets, []),
  severe: parse<string[]>(r.severe, []), dislikes: parse<string[]>(r.dislikes, []), ...(r.note ? { note: r.note } : {}),
  filter: r.filter === 'hide' ? 'hide' : 'warn', points: r.points, rewardsUsed: r.rewards_used, since: r.since,
  marketing: !!r.marketing, lang: r.lang === 'en' ? 'en' : 'ar', blocked: !!r.blocked,
  ...(r.birthday ? { birthday: r.birthday } : {}), ...(r.milk ? { milk: r.milk } : {}), ...(r.sweet ? { sweet: r.sweet } : {}),
  ...(r.last_visit ? { lastVisit: r.last_visit } : {}), ...(r.gift_year ? { giftYear: r.gift_year } : {})
})

export const customerRow = (env: Env, id: string) => first<CustomerRow>(env, 'SELECT * FROM customers WHERE id = ?', id)

export async function getCustomer(env: Env, id: string): Promise<Customer> {
  const r = await customerRow(env, id)
  if (r) return toCustomer(r)
  if (env.ENVIRONMENT === 'development') {
    return {
      id: id || 'TESTCARD',
      phone: '+962790000002',
      name: 'ضيف تجريبي',
      birthday: '1995-06-15',
      allergies: ['treenuts'],
      severe: [],
      diets: [],
      dislikes: [],
      filter: 'warn',
      milk: 'whole',
      sweet: 'regular',
      points: 120,
      rewardsUsed: 1,
      since: Date.now() - 30 * 86400000,
      marketing: true,
      lang: 'ar',
      blocked: false
    }
  }
  return fail(404, 'unknown member')
}

export const customerByPhone = async (env: Env, phone: string) => {
  const r = await first<CustomerRow>(env, 'SELECT * FROM customers WHERE phone = ?', phone)
  return r ? toCustomer(r) : null
}

/** What an order freezes of its guest: what the kitchen must know. */
export const guestOf = (c: Customer): Guest => ({ name: c.name, allergies: c.allergies, ...(c.severe.length ? { severe: c.severe.filter(a => c.allergies.includes(a)) } : {}), ...(c.milk ? { milk: c.milk } : {}), ...(c.sweet ? { sweet: c.sweet } : {}) })

/** Checks what a guest wrote about themselves. Fields not sent stay as they are. */
export function parseProfile(raw: Record<string, unknown>): ProfileInput {
  const out: ProfileInput = {}
  if (raw.name !== undefined) {
    const name = text(raw.name, 60)
    if (!name) fail(400, 'name required')
    out.name = name
  }
  if (raw.birthday !== undefined && raw.birthday !== null && raw.birthday !== '') {
    if (!validBirthday(raw.birthday)) fail(400, 'bad birthday')
    out.birthday = raw.birthday as string
  }
  if (raw.allergies !== undefined) out.allergies = list(raw.allergies, ALLERGEN_IDS)
  if (raw.severe !== undefined) out.severe = list(raw.severe, ALLERGEN_IDS)
  if (raw.diets !== undefined) out.diets = list(raw.diets, DIET_IDS)
  if (raw.dislikes !== undefined) out.dislikes = list(raw.dislikes, undefined, 30).filter(x => /^[a-z0-9_]{1,40}$/.test(x))
  if (raw.note !== undefined) out.note = text(raw.note, 140)
  if (raw.filter !== undefined) out.filter = raw.filter === 'hide' ? 'hide' : 'warn'
  if (raw.milk !== undefined) out.milk = MILK_IDS.includes(String(raw.milk)) ? String(raw.milk) : undefined
  if (raw.sweet !== undefined) out.sweet = SWEET_IDS.includes(String(raw.sweet)) ? String(raw.sweet) : undefined
  if (raw.marketing !== undefined) out.marketing = raw.marketing === true
  if (raw.lang !== undefined) out.lang = raw.lang === 'en' ? 'en' : 'ar'
  return out
}

export async function createCustomer(env: Env, phone: string, p: ProfileInput): Promise<Customer> {
  if (!p.name) fail(400, 'name required')
  // a fresh code that nobody has; eight characters from 32 make a clash very rare, and it is checked anyway
  let id = newMemberId(randomBytes)
  while (await first(env, 'SELECT 1 FROM customers WHERE id = ?', id)) id = newMemberId(randomBytes)
  await run(env, `INSERT INTO customers (id, phone, name, birthday, allergies, diets, filter, milk, sweet, since, marketing, lang)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, phone, p.name, p.birthday ?? null, JSON.stringify(p.allergies ?? []), JSON.stringify(p.diets ?? []), p.filter ?? 'warn',
    p.milk ?? null, p.sweet ?? null, Date.now(), p.marketing ? 1 : 0, p.lang ?? 'ar')
  return getCustomer(env, id)
}

export async function updateCustomer(env: Env, id: string, p: ProfileInput): Promise<Customer> {
  const cols: Record<string, unknown> = {
    name: p.name, birthday: p.birthday, allergies: p.allergies && JSON.stringify(p.allergies), diets: p.diets && JSON.stringify(p.diets),
    severe: p.severe && JSON.stringify(p.severe), dislikes: p.dislikes && JSON.stringify(p.dislikes), note: p.note === undefined ? undefined : p.note || null,
    filter: p.filter, milk: p.milk, sweet: p.sweet, marketing: p.marketing === undefined ? undefined : p.marketing ? 1 : 0, lang: p.lang
  }
  const set = Object.entries(cols).filter(([k, v]) => v !== undefined || (k === 'milk' && 'milk' in p) || (k === 'sweet' && 'sweet' in p) || (k === 'note' && 'note' in p))
  if (set.length) await run(env, `UPDATE customers SET ${set.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ?`, ...set.map(([, v]) => v ?? null), id)
  return getCustomer(env, id)
}
