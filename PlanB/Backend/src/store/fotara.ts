import { buildFotara, FOTARA_RATES, readFotaraAnswer, type FotaraDocIn, type FotaraTrack } from '../../../Shared/fotara/ubl.ts'
import { sizeOf } from '../../../Shared/menu/logic.ts'
import type { OrderLine } from '../../../Shared/orders/types.ts'
import type { Env } from '../env.ts'
import { all, first, parse, run } from '../lib/db.ts'
import { clockOf, getSettings } from '../lib/settings.ts'
import { menuIndex } from './menu.ts'

/*
  The link to Jordan's national e-invoicing system (JoFotara). When the owner turns it on in Admin and
  enters the restaurant's tax details and the two keys from the JoFotara portal:

    - every order that is paid gets a tax invoice, sent to the system in the background; the QR code
      the system gives back is printed on the guest's receipt;
    - a paid order that is cancelled gets a return (credit) document against its invoice;
    - what could not be sent waits in fotara_docs (migrations/0007_fotara.sql) and is tried again every
      minute by the cron, always as the very same document, so a sale is never recorded twice;
    - what the system refuses is kept with its reason for the owner, who fixes the details and resends.

  Taking money never waits for the tax system and never fails because of it.
  The keys live in the restaurant's own database (settings key `fotara`), are only ever sent to the
  tax system, and are never given back to a screen: Admin is only told whether a key is saved.
*/

export interface FotaraConfig {
  enabled: boolean
  /** income: registered for income tax only (invoice type 011). sales: registered for general sales tax (012) */
  track: FotaraTrack
  taxNumber: string
  /** the name as registered with the tax department */
  name: string
  /** تسلسل مصدر الدخل, from the portal */
  sequence: string
  clientId: string
  secretKey: string
  /** the sales tax already inside the menu prices, used when no tax is added on top (Settings → tax 0) */
  includedRate: number
}

const EMPTY: FotaraConfig = { enabled: false, track: 'sales', taxNumber: '', name: '', sequence: '', clientId: '', secretKey: '', includedRate: 16 }
const PRODUCTION = 'https://backend.jofotara.gov.jo'

export async function getFotara(env: Env): Promise<FotaraConfig> {
  const row = await first<{ value: string }>(env, `SELECT value FROM settings WHERE key = 'fotara'`)
  return { ...EMPTY, ...parse<Partial<FotaraConfig>>(row?.value, {}) }
}

export async function saveFotara(env: Env, patch: Record<string, unknown>): Promise<FotaraConfig> {
  const cur = await getFotara(env)
  const str = (v: unknown, max: number, old: string) => (typeof v === 'string' ? v.trim().slice(0, max) : old)
  const next: FotaraConfig = {
    enabled: typeof patch.enabled === 'boolean' ? patch.enabled : cur.enabled,
    track: patch.track === 'income' || patch.track === 'sales' ? patch.track : cur.track,
    taxNumber: str(patch.taxNumber, 20, cur.taxNumber).replace(/\D/g, ''),
    name: str(patch.name, 120, cur.name),
    sequence: str(patch.sequence, 20, cur.sequence).replace(/\D/g, ''),
    clientId: str(patch.clientId, 200, cur.clientId),
    // the key is write-only: an empty field keeps the one already saved
    secretKey: typeof patch.secretKey === 'string' && patch.secretKey.trim() ? patch.secretKey.trim().slice(0, 600) : cur.secretKey,
    includedRate: FOTARA_RATES.includes(Number(patch.includedRate)) ? Number(patch.includedRate) : cur.includedRate
  }
  await run(env, `INSERT INTO settings (key, value) VALUES ('fotara', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, JSON.stringify(next))
  return next
}

/** The sales tax percent an invoice carries: the one added on top, or the one inside the prices. */
const rateOf = (cfg: FotaraConfig, taxRate: number) => (cfg.track === 'income' ? 0 : taxRate > 0 ? taxRate : cfg.includedRate)

/** What still stops invoices from going out; empty when the link is complete. */
export function fotaraProblems(cfg: FotaraConfig, taxRate: number): string[] {
  const out: string[] = []
  if (!/^\d{6,15}$/.test(cfg.taxNumber)) out.push('taxNumber')
  if (!cfg.name) out.push('name')
  if (!/^\d{1,15}$/.test(cfg.sequence)) out.push('sequence')
  if (!cfg.clientId || !cfg.secretKey) out.push('keys')
  if (cfg.track === 'sales' && !FOTARA_RATES.includes(rateOf(cfg, taxRate))) out.push('rate')
  // a seller not registered for sales tax cannot add one on top of the prices
  if (cfg.track === 'income' && taxRate > 0) out.push('incomeTax')
  return out
}

/** The link as Admin may see it: everything but the secret key. */
export const fotaraView = (cfg: FotaraConfig, taxRate: number) => {
  const problems = fotaraProblems(cfg, taxRate)
  return {
    enabled: cfg.enabled, track: cfg.track, taxNumber: cfg.taxNumber, name: cfg.name, sequence: cfg.sequence, clientId: cfg.clientId,
    hasSecret: !!cfg.secretKey, includedRate: cfg.includedRate, rate: rateOf(cfg, taxRate), pricesIncludeTax: cfg.track === 'sales' && taxRate === 0, problems, ready: cfg.enabled && !problems.length
  }
}

export interface DocRow {
  n: number; icv: number | null; id: string; uuid: string; kind: 'invoice' | 'credit'; order_id: string; branch_id: string; ts: number; total: number
  input: string | null; xml: string; status: 'pending' | 'accepted' | 'rejected' | 'unknown' | 'void'; qr: string | null; error: string | null; raw: string | null
  tries: number; next_try: number; sent_ts: number | null
}

const docOf = (env: Env, orderId: string, kind: 'invoice' | 'credit') => first<DocRow>(env, 'SELECT * FROM fotara_docs WHERE order_id = ? AND kind = ?', orderId, kind)

/**
 * An order was paid: its tax invoice is queued (once, however often this is called). Sending happens
 * afterwards (flushFotara). An order charged to a hotel room is invoiced when the room is settled.
 */
export async function invoiceOrder(env: Env, orderId: string): Promise<void> {
  try {
    if (!(await getFotara(env)).enabled) return
    const o = await first<{ id: string; branch_id: string; pay: string | null; paid: number; cancelled: number; total: number; folio_closed: number }>(env,
      'SELECT id, branch_id, pay, paid, cancelled, total, folio_closed FROM orders WHERE id = ?', orderId)
    if (!o || !o.paid || o.cancelled || o.total <= 0 || (o.pay === 'room' && !o.folio_closed)) return
    const uuid = crypto.randomUUID()
    // the printed number needs the counter, which the insert gives; until the document is built the uuid stands in for it
    await run(env, `INSERT INTO fotara_docs (id, uuid, kind, order_id, branch_id, ts) VALUES (?, ?, 'invoice', ?, ?, ?) ON CONFLICT(order_id, kind) DO NOTHING`, uuid, uuid, o.id, o.branch_id, Date.now())
  } catch (e) {
    console.error('fotara invoice', orderId, e instanceof Error ? e.message : e)
  }
}

/** A paid order was cancelled: its invoice is given back with a return document, or simply dropped if it never went out. */
export async function creditOrder(env: Env, orderId: string, reason: string): Promise<void> {
  try {
    const inv = await docOf(env, orderId, 'invoice')
    if (!inv || inv.status === 'rejected' || inv.status === 'void') return
    // never sent: there is nothing to give back, the invoice is just not sent at all
    const dropped = await run(env, `UPDATE fotara_docs SET status = 'void', error = 'cancelled before it was sent' WHERE n = ? AND status = 'pending' AND tries = 0`, inv.n)
    if (dropped.meta.changes) return
    const uuid = crypto.randomUUID()
    await run(env, `INSERT INTO fotara_docs (id, uuid, kind, order_id, branch_id, ts, input) VALUES (?, ?, 'credit', ?, ?, ?, ?) ON CONFLICT(order_id, kind) DO NOTHING`,
      uuid, uuid, orderId, inv.branch_id, Date.now(), JSON.stringify({ reason: reason.trim().slice(0, 200) || 'إلغاء الطلب' }))
  } catch (e) {
    console.error('fotara credit', orderId, e instanceof Error ? e.message : e)
  }
}

const pad = (n: number) => String(n).padStart(6, '0')

/** What the invoice of an order is built from: its lines with their names, as they were sold. */
async function invoiceInput(env: Env, cfg: FotaraConfig, taxRate: number, d: DocRow, icv: number): Promise<FotaraDocIn | null> {
  const o = await first<{ lines: string; discount: number; cancelled: number }>(env, 'SELECT lines, discount, cancelled FROM orders WHERE id = ?', d.order_id)
  if (!o) return null
  const [menu, clock] = await Promise.all([menuIndex(env), clockOf(env)])
  const lines = parse<OrderLine[]>(o.lines, []).map(l => {
    const item = menu.items.get(l.id)
    const size = item && l.size ? sizeOf(item, l.size) : undefined
    return { name: item ? `${item.ar || item.en}${size && item.sizes && item.sizes.length > 1 ? ` (${size.ar || size.en})` : ''}` : l.id, qty: l.qty, price: l.price }
  })
  if (!lines.length) return null
  return {
    track: cfg.track, number: `INV-${pad(icv)}`, uuid: d.uuid, icv, date: clock.dayKey(d.ts),
    seller: { taxNumber: cfg.taxNumber, name: cfg.name, sequence: cfg.sequence },
    lines, discount: o.discount || 0, rate: rateOf(cfg, taxRate), pricesIncludeTax: cfg.track === 'sales' && taxRate === 0
  }
}

/** Builds the document of a row that has none yet, and keeps it: from then on that exact XML is what is sent. */
async function build(env: Env, cfg: FotaraConfig, taxRate: number, d: DocRow): Promise<DocRow | string> {
  // the counter is taken now, in one step, so two documents never share a number and none is skipped
  await run(env, 'UPDATE fotara_docs SET icv = (SELECT COALESCE(MAX(icv), 0) + 1 FROM fotara_docs) WHERE n = ? AND icv IS NULL', d.n)
  const icv = (await first<{ icv: number }>(env, 'SELECT icv FROM fotara_docs WHERE n = ?', d.n))!.icv
  let input: FotaraDocIn | null
  if (d.kind === 'invoice') {
    input = await invoiceInput(env, cfg, taxRate, d, icv)
  } else {
    const inv = await docOf(env, d.order_id, 'invoice')
    const original = parse<FotaraDocIn | null>(inv?.input, null)
    const reason = parse<{ reason?: string }>(d.input, {}).reason || 'إلغاء الطلب'
    // a return mirrors its invoice line for line, so it is built from what the invoice was built from
    input = inv && original ? { ...original, number: `RET-${pad(icv)}`, uuid: d.uuid, icv, date: (await clockOf(env)).dayKey(d.ts), credit: { number: inv.id, uuid: inv.uuid, reason } } : null
  }
  if (!input) return 'the order of this document was not found'
  const built = buildFotara(input)
  const next = { ...d, icv, id: input.number, total: built.payable, input: JSON.stringify(input), xml: built.xml }
  await run(env, 'UPDATE fotara_docs SET id = ?, total = ?, input = ?, xml = ? WHERE n = ?', next.id, next.total, next.input, next.xml, d.n)
  return next
}

function base64(s: string): string {
  const bytes = new TextEncoder().encode(s)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

const MINUTE = 60_000
/** How long a document waits before its next try: 1, 2, 4 ... minutes, an hour at most. */
const wait = (tries: number) => Math.min(60, 2 ** Math.min(tries, 6)) * MINUTE
/** An answer that was not clear is asked for again this many times; after that the owner decides (Admin → resend). */
const UNCLEAR_TRIES = 8
const PARKED = 365 * 24 * 60 * MINUTE

/** Sends one waiting document. True when the system gave a clear answer (accepted or refused). */
async function sendDoc(env: Env, cfg: FotaraConfig, taxRate: number, row: DocRow, now: number): Promise<boolean> {
  if (row.kind === 'credit') {
    // a return goes only after its invoice is in; if the invoice never got in, there is nothing to give back
    const inv = await docOf(env, row.order_id, 'invoice')
    if (!inv || inv.status === 'rejected' || inv.status === 'void') {
      await run(env, `UPDATE fotara_docs SET status = 'void', error = 'its invoice was never recorded' WHERE n = ?`, row.n)
      return false
    }
    if (inv.status !== 'accepted') return false
  }
  // one sender at a time: whoever moves next_try forward owns this try
  const claim = await run(env, `UPDATE fotara_docs SET tries = tries + 1, next_try = ? WHERE n = ? AND status IN ('pending', 'unknown') AND next_try <= ?`, now + wait(row.tries), row.n, now)
  if (!claim.meta.changes) return false

  let d = row
  if (!d.xml) {
    const made = await build(env, cfg, taxRate, d)
    if (typeof made === 'string') {
      await run(env, `UPDATE fotara_docs SET status = 'rejected', error = ? WHERE n = ?`, made, d.n)
      return false
    }
    d = made
  }

  let status = 0
  let text = ''
  try {
    const res = await fetch(`${(env.JOFOTARA_URL || PRODUCTION).replace(/\/+$/, '')}/core/invoices/`, {
      method: 'POST',
      headers: { 'Client-Id': cfg.clientId, 'Secret-Key': cfg.secretKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ invoice: base64(d.xml) }),
      signal: AbortSignal.timeout(20_000)
    })
    status = res.status
    text = await res.text()
  } catch (e) {
    // the system could not be reached, or did not answer in time: the same document goes again later
    await run(env, 'UPDATE fotara_docs SET error = ? WHERE n = ?', `no answer: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300), d.n)
    return false
  }
  const out = readFotaraAnswer(status, text)
  const raw = text.slice(0, 4000)
  if (out.status === 'accepted') {
    await run(env, `UPDATE fotara_docs SET status = 'accepted', qr = ?, error = NULL, raw = ?, sent_ts = ? WHERE n = ?`, out.qr, raw, now, d.n)
    return true
  }
  if (out.status === 'rejected') {
    await run(env, `UPDATE fotara_docs SET status = 'rejected', error = ?, raw = ? WHERE n = ?`, out.error, raw, d.n)
    return true
  }
  await run(env, `UPDATE fotara_docs SET status = 'unknown', error = ?, raw = ?, next_try = ? WHERE n = ?`, out.error, raw, row.tries + 1 >= UNCLEAR_TRIES ? now + PARKED : now + wait(row.tries), d.n)
  return false
}

/** Sends what is waiting, oldest first. Called right after a payment and every minute by the cron. */
export async function flushFotara(env: Env, max = 6): Promise<number> {
  const cfg = await getFotara(env)
  if (!cfg.enabled) return 0
  const { taxRate } = await getSettings(env)
  if (fotaraProblems(cfg, taxRate).length) return 0
  const now = Date.now()
  const rows = await all<DocRow>(env, `SELECT * FROM fotara_docs WHERE status IN ('pending', 'unknown') AND next_try <= ? ORDER BY n LIMIT ?`, now, max)
  let done = 0
  for (const d of rows) {
    try { if (await sendDoc(env, cfg, taxRate, d, now)) done++ } catch (e) { console.error('fotara send', d.n, e instanceof Error ? e.message : e) }
  }
  return done
}

/**
 * The owner asks for a document to go again. One the system refused is rebuilt from the details as they
 * are now (the fix is usually there) under its same number; one with no clear answer goes again as the
 * very same document.
 */
export async function resendFotara(env: Env, n: number): Promise<DocRow | null> {
  const d = await first<DocRow>(env, 'SELECT * FROM fotara_docs WHERE n = ?', n)
  if (!d) return null
  if (d.status === 'rejected') {
    const o = await first<{ cancelled: number }>(env, 'SELECT cancelled FROM orders WHERE id = ?', d.order_id)
    if (d.kind === 'invoice' && o?.cancelled) await run(env, `UPDATE fotara_docs SET status = 'void', error = 'the order was cancelled' WHERE n = ?`, n)
    else await run(env, `UPDATE fotara_docs SET status = 'pending', xml = '', error = NULL, tries = 0, next_try = 0 WHERE n = ?`, n)
  } else if (d.status === 'unknown' || d.status === 'pending') {
    await run(env, 'UPDATE fotara_docs SET next_try = 0, tries = 0 WHERE n = ?', n)
  }
  await flushFotara(env, 20)
  return first<DocRow>(env, 'SELECT * FROM fotara_docs WHERE n = ?', n)
}

/** For the receipt: the tax invoice of an order, with its QR once the system accepted it. */
export async function fotaraOfOrder(env: Env, orderId: string) {
  const d = await docOf(env, orderId, 'invoice')
  return d ? { number: d.xml ? d.id : null, status: d.status, qr: d.status === 'accepted' ? d.qr : null } : null
}

/** For Admin: the last documents and how many wait. */
export async function fotaraList(env: Env, limit = 100) {
  const rows = await all<Pick<DocRow, 'n' | 'id' | 'kind' | 'ts' | 'total' | 'status' | 'error' | 'tries' | 'sent_ts'> & { built: number; no: number | null }>(env,
    `SELECT d.n, d.id, d.kind, d.ts, d.total, d.status, d.error, d.tries, d.sent_ts, d.xml != '' AS built, o.no FROM fotara_docs d LEFT JOIN orders o ON o.id = d.order_id ORDER BY d.n DESC LIMIT ?`, limit)
  const counts = await all<{ status: string; n: number }>(env, 'SELECT status, COUNT(*) AS n FROM fotara_docs GROUP BY status')
  return {
    docs: rows.map(r => ({ n: r.n, number: r.built ? r.id : null, kind: r.kind, orderNo: r.no, ts: r.ts, total: r.total, status: r.status, error: r.error, tries: r.tries, sentTs: r.sent_ts })),
    counts: Object.fromEntries(counts.map(c => [c.status, c.n])) as Record<string, number>
  }
}
