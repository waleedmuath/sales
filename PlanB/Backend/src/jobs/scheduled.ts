import { timeId } from '../../../Shared/ids.ts'
import type { Env } from '../env.ts'
import { DEVICE_IDLE_MS } from '../lib/auth.ts'
import { all, first, parse, run } from '../lib/db.ts'
import { clockOf } from '../lib/settings.ts'
import { sendSms } from '../messaging/sms.ts'
import { texts } from '../messaging/texts.ts'
import { passChanged } from '../wallet/index.ts'
import { audienceOf, type Recipient, type Target } from './audience.ts'
import { flushFotara } from '../store/fotara.ts'
import { checkAllBranches } from '../store/restock.ts'

/*
  What runs on its own, every minute (the cron in wrangler.jsonc):

    - the owner's notifications whose time has come go out (wallet passes and/or SMS)
    - once a day at 10:00 in the branches' time zone, the automatic campaigns pick their guests
    - tax invoices that could not reach the national system yet are sent again (store/fotara.ts)
    - every ten minutes, each branch's stock is checked: what runs low is told to the owner and its order to the supplier is ready (store/restock.ts)
    - old rows that nobody needs are cleared (spent codes, rate counters, the activity feed)

  One run handles up to MAX_PER_RUN guests of a notification; a larger one continues the next minute.
*/

const MAX_PER_RUN = 400
const DAY = 86_400_000
const CAMPAIGN_HOUR = 10

const log = (env: Env, member: string, channel: string, source: string, ref: string, ok: boolean, error?: string) =>
  run(env, 'INSERT INTO messages (id, member_id, channel, source, ref, ts, ok, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', timeId('msg'), member, channel, source, ref, Date.now(), ok ? 1 : 0, error ?? null)

/** Sends one message to these guests on the chosen channels. SMS only reaches guests who agreed to offers. */
async function deliver(env: Env, people: Recipient[], channels: string[], words: (lang: 'ar' | 'en') => { title: string; body: string }, source: string, ref: string) {
  const stats = { wallet: 0, sms: 0, failed: 0 }
  if (channels.includes('wallet')) {
    for (const lang of ['ar', 'en'] as const) {
      const group = people.filter(p => p.lang === lang)
      if (!group.length) continue
      const w = words(lang)
      const r = await passChanged(env, group.map(p => p.id), { ...w, id: `${ref}-${lang}` })
      stats.wallet += r.apple + r.google
      stats.failed += r.failed
      const holders = new Set((await all<{ member_id: string }>(env, 'SELECT member_id FROM passes WHERE (apple = 1 OR google = 1) AND member_id IN (SELECT value FROM json_each(?))', JSON.stringify(group.map(p => p.id)))).map(x => x.member_id))
      for (const p of group) if (holders.has(p.id)) await log(env, p.id, 'wallet', source, ref, true)
    }
  }
  if (channels.includes('sms')) {
    for (const p of people.filter(x => x.marketing)) {
      const w = words(p.lang)
      const res = await sendSms(env, p.phone, `${w.title}\n${w.body}\n${texts.optOut(p.lang)}`)
      if (res.ok) stats.sms++
      else stats.failed++
      await log(env, p.id, 'sms', source, ref, res.ok, res.error)
    }
  }
  return stats
}

async function runNotifications(env: Env) {
  const due = await all<{ id: string; title: string; body: string; target: string; channels: string; stats: string | null }>(env,
    `SELECT id, title, body, target, channels, stats FROM notifications WHERE status IN ('scheduled', 'sending') AND send_at <= ? ORDER BY send_at LIMIT 3`, Date.now())
  for (const n of due) {
    await run(env, `UPDATE notifications SET status = 'sending' WHERE id = ?`, n.id)
    const target = parse<Target>(n.target, { audience: 'all', branch: null, days: 30 })
    // guests already reached by this notification (a run that continues) are not sent it twice
    const done = new Set((await all<{ member_id: string }>(env, `SELECT DISTINCT member_id FROM messages WHERE source = 'notification' AND ref = ?`, n.id)).map(x => x.member_id))
    const everyone = await audienceOf(env, target)
    const todo = everyone.filter(p => !done.has(p.id))
    const batch = todo.slice(0, MAX_PER_RUN)
    const stats = await deliver(env, batch, parse<string[]>(n.channels, []), () => ({ title: n.title, body: n.body }), 'notification', n.id)
    // a guest with neither a pass nor SMS consent is marked as reached, so the run moves on
    for (const p of batch) if (!(await first(env, `SELECT 1 FROM messages WHERE source = 'notification' AND ref = ? AND member_id = ?`, n.id, p.id))) await log(env, p.id, 'none', 'notification', n.id, true)
    const prev = parse<{ wallet: number; sms: number; failed: number; members: number }>(n.stats, { wallet: 0, sms: 0, failed: 0, members: 0 })
    const total = { wallet: prev.wallet + stats.wallet, sms: prev.sms + stats.sms, failed: prev.failed + stats.failed, members: everyone.length }
    const finished = todo.length <= MAX_PER_RUN
    await run(env, `UPDATE notifications SET status = ?, stats = ?, sent_at = ? WHERE id = ?`, finished ? 'sent' : 'sending', JSON.stringify(total), finished ? Date.now() : null, n.id)
  }
}

interface CampaignRow { id: string; kind: string; params: string; message_ar: string; message_en: string; channels: string; cooldown_days: number; last_run: number | null; name: string }

async function runCampaigns(env: Env) {
  const clock = await clockOf(env)
  const now = Date.now()
  if (clock.hour(now) !== CAMPAIGN_HOUR) return
  const today = clock.dayStart(now)
  const list = await all<CampaignRow>(env, `SELECT * FROM campaigns WHERE active = 1 AND kind != 'nearby' AND (last_run IS NULL OR last_run < ?)`, today)
  for (const c of list) {
    await run(env, 'UPDATE campaigns SET last_run = ? WHERE id = ?', now, c.id)
    const params = parse<{ days?: number; item?: string; times?: number }>(c.params, {})
    let people: Recipient[] = []
    if (c.kind === 'inactive') {
      people = await audienceOf(env, { audience: 'inactive', branch: null, days: params.days ?? 30 })
    } else if (c.kind === 'favorite' && params.item) {
      // guests who ordered this item at least `times` times in the last 90 days
      const rows = await all<{ member_id: string }>(env, `SELECT o.member_id FROM orders o, json_each(o.lines) l
        WHERE o.member_id IS NOT NULL AND o.cancelled = 0 AND o.ts > ? AND json_extract(l.value, '$.id') = ?
        GROUP BY o.member_id HAVING SUM(json_extract(l.value, '$.qty')) >= ?`, now - 90 * DAY, params.item, params.times ?? 3)
      const ids = new Set(rows.map(r => r.member_id))
      people = (await audienceOf(env, { audience: 'all', branch: null, days: 30 })).filter(p => ids.has(p.id))
    }
    // nobody gets the same campaign again before its cooldown
    const recent = new Set((await all<{ member_id: string }>(env, `SELECT DISTINCT member_id FROM messages WHERE source = 'campaign' AND ref = ? AND ts > ?`, c.id, now - c.cooldown_days * DAY)).map(x => x.member_id))
    people = people.filter(p => !recent.has(p.id)).slice(0, MAX_PER_RUN)
    if (people.length) await deliver(env, people, parse<string[]>(c.channels, []), lang => ({ title: c.name, body: lang === 'en' ? c.message_en : c.message_ar }), 'campaign', c.id)
  }
}

async function cleanup(env: Env) {
  const now = Date.now()
  if (new Date(now).getUTCMinutes() !== 7) return
  await env.DB.batch([
    env.DB.prepare('DELETE FROM otp WHERE expires < ?').bind(now - DAY),
    env.DB.prepare('DELETE FROM rate_limits WHERE window_start < ?').bind(now - DAY),
    env.DB.prepare('DELETE FROM sessions WHERE expires < ?').bind(now),
    env.DB.prepare("DELETE FROM sessions WHERE kind = 'device' AND last_seen < ?").bind(now - DEVICE_IDLE_MS),
    env.DB.prepare('DELETE FROM pairing_codes WHERE expires < ?').bind(now),
    env.DB.prepare('DELETE FROM events WHERE ts < ?').bind(now - 7 * DAY),
    env.DB.prepare('DELETE FROM devices WHERE last_seen < ?').bind(now - 7 * DAY),
    env.DB.prepare(`DELETE FROM baskets WHERE ts < ?`).bind(now - DAY)
  ])
}

export async function scheduled(env: Env): Promise<void> {
  const taxInvoices = async (e: Env) => { await flushFotara(e, 20) }
  const restock = async (e: Env) => { await checkAllBranches(e) }
  for (const job of [runNotifications, runCampaigns, taxInvoices, restock, cleanup]) {
    try { await job(env) } catch (e) { console.error('scheduled job failed', job.name, e instanceof Error ? e.stack : e) }
  }
}
