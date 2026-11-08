import type { Env } from '../env.ts'
import { all } from '../lib/db.ts'

/** Who a message from the owner goes to. */
export const AUDIENCES = [
  { id: 'all', ar: 'كل الأعضاء', en: 'All members' },
  { id: 'recent', ar: 'من زارنا خلال المدة', en: 'Visited within the period' },
  { id: 'inactive', ar: 'من غاب أكثر من المدة', en: 'Away longer than the period' }
] as const

export type AudienceId = (typeof AUDIENCES)[number]['id']

export interface Target { audience: AudienceId; branch: string | null; days: number }

export interface Recipient { id: string; phone: string; lang: 'ar' | 'en'; marketing: boolean; name: string }

/** The members a target names. A branch narrows it to guests whose last visit was there. */
export async function audienceOf(env: Env, t: Target): Promise<Recipient[]> {
  const since = Date.now() - t.days * 86_400_000
  const where: string[] = []
  const args: unknown[] = []
  if (t.branch) { where.push('last_branch = ?'); args.push(t.branch) }
  if (t.audience === 'recent') { where.push('last_visit >= ?'); args.push(since) }
  if (t.audience === 'inactive') { where.push('COALESCE(last_visit, since) < ?'); args.push(since) }
  const rows = await all<{ id: string; phone: string; lang: string; marketing: number; name: string }>(env,
    `SELECT id, phone, lang, marketing, name FROM customers ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`, ...args)
  return rows.map(r => ({ id: r.id, phone: r.phone, lang: r.lang === 'en' ? 'en' : 'ar', marketing: !!r.marketing, name: r.name }))
}
