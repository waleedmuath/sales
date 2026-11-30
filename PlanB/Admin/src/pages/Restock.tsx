import { useCallback, useEffect, useMemo, useState } from 'react'
import { qtyWords, type NeedLevel } from '@shared/inventory/restock.ts'
import type { Unit } from '@shared/inventory/types.ts'
import { Badge, Card, Empty, Kpi, PageHead } from '../components/ui'
import { api } from '../lib/api'
import { useStore } from '../store/context'

/*
  Running low (Backend store/restock.ts): what each branch is short of, the order to each supplier with
  the quantity already worked out, the orders on their way, and who to warn. The Backend checks every ten
  minutes by itself and texts the owner; this page is where the owner sends the order and marks it arrived.
*/

interface Need { id: string; ar: string; en: string; unit: Unit; level: NeedLevel; qty: number; days: number | null; order: number; cost: number; supplier: string | null; min: number; par: number; daily: number; onOrder: number }
interface Line { id: string; qty: number; unit: Unit; cost: number }
interface Draft { supplierId: string | null; supplierName: string | null; phone: string | null; lines: (Line & { level: NeedLevel })[]; total: number; message: string; whatsapp: string | null }
interface Po { id: string; no: number; supplierId: string | null; supplierName: string | null; ts: number; status: 'sent' | 'received' | 'cancelled'; lines: Line[]; total: number; note: string; by: string | null; closedTs: number | null }
interface Supplier { id: string; name: string; phone: string | null; note: string }
interface Config { sms: boolean; phones: string[]; auto: boolean }
interface Level { id: string; ar: string; en: string; unit: Unit; qty: number; min: number; par: number }
interface State { levels?: Level[]; needs: Need[]; drafts: Draft[]; open: Po[]; recent: Po[]; suppliers: Supplier[]; config: Config; assign: Record<string, string>; sms: boolean }
interface Ingredient { id: string; ar: string; en: string; unit: Unit }

const LEVEL: Record<NeedLevel, { tone: 'bad' | 'warn' | 'info'; ar: string; en: string }> = {
  out: { tone: 'bad', ar: 'نفد', en: 'Out' },
  low: { tone: 'warn', ar: 'قليل', en: 'Low' },
  soon: { tone: 'info', ar: 'سينفد قريباً', en: 'Soon' }
}

export function Restock({ param }: { param: string }) {
  const { lang, toast, scope, branchList, settings } = useStore()
  const ar = lang === 'ar'
  const L = (a: string, e: string) => (ar ? a : e)
  const branch = (param && branchList.some(b => b.id === param) ? param : scope !== 'all' ? scope : branchList[0]?.id) ?? ''
  const [at, setAt] = useState(branch)
  useEffect(() => { setAt(branch) }, [branch])

  const [state, setState] = useState<State | null>(null)
  const [ings, setIngs] = useState<Ingredient[]>([])
  const [busy, setBusy] = useState(false)
  // what the owner changed in a draft before sending it: supplier key → ingredient → quantity
  const [edits, setEdits] = useState<Record<string, Record<string, string>>>({})
  const [got, setGot] = useState<Record<string, Record<string, string>>>({})
  const [sups, setSups] = useState<Supplier[] | null>(null)
  const [assign, setAssign] = useState<Record<string, string>>({})
  const [cfg, setCfg] = useState<Config | null>(null)
  const [phones, setPhones] = useState('')

  const take = useCallback((s: State) => {
    setState(s)
    setSups(prev => prev ?? s.suppliers)
    setAssign(prev => (Object.keys(prev).length ? prev : s.assign))
    setCfg(prev => prev ?? s.config)
    setPhones(prev => prev || s.config.phones.join('، '))
  }, [])
  const load = useCallback(() => {
    if (!at) return
    api<State>(`/api/admin/restock?branch=${encodeURIComponent(at)}`).then(take).catch(() => toast(L('تعذّر التحميل', 'Could not load')))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, take])
  useEffect(() => { setState(null); setSups(null); setCfg(null); setAssign({}); setPhones(''); load() }, [load])
  useEffect(() => { api<{ ingredients: (Ingredient & { active?: boolean })[] }>('/api/admin/ingredients').then(r => setIngs(r.ingredients)).catch(() => {}) }, [])
  // the stock moves with every order: the page follows it while it is open
  useEffect(() => { const id = setInterval(() => { if (!document.hidden) load() }, 60_000); return () => clearInterval(id) }, [load])

  const ingOf = useMemo(() => new Map(ings.map(i => [i.id, i])), [ings])
  const name = (id: string) => { const i = ingOf.get(id) ?? state?.needs.find(n => n.id === id); return i ? (ar ? i.ar : i.en) : id }
  const words = (q: number, u: Unit) => qtyWords(q, u, ar)
  const money = (v: number) => `${v.toFixed(2)} ${settings.currency}`
  const when = (ts: number) => new Date(ts).toLocaleString(ar ? 'ar-JO' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' })

  if (!at) return <PageHead title={L('المخزون والطلبيات', 'Stock & orders')} sub={L('أضف فرع أول.', 'Add a branch first.')} />
  if (!state) return <PageHead title={L('المخزون والطلبيات', 'Stock & orders')} />

  const count = (l: NeedLevel) => state.needs.filter(n => n.level === l).length
  const keyOf = (d: Draft) => d.supplierId ?? 'none'
  const qtyIn = (d: Draft, l: Line) => edits[keyOf(d)]?.[l.id] ?? String(l.qty)
  const linesOf = (d: Draft) => d.lines.map(l => ({ id: l.id, qty: Number(qtyIn(d, l)), cost: l.cost })).filter(l => Number.isFinite(l.qty) && l.qty > 0)
  const totalOf = (d: Draft) => linesOf(d).reduce((t, l) => t + l.qty * l.cost, 0)

  const check = async () => {
    setBusy(true)
    try {
      const r = await api<State & { told: string[]; sentTo: number }>('/api/admin/restock/check', { body: { branch: at } })
      take(r)
      toast(r.told.length ? L(`أُرسل تنبيه بـ ${r.told.length} صنف`, `Warned about ${r.told.length}`) : L('تم الفحص، لا جديد', 'Checked, nothing new'))
    } catch { toast(L('تعذّر الفحص', 'Could not check')) }
    setBusy(false)
  }

  /** Records the order and opens WhatsApp with it, or copies it when the supplier has no phone. */
  const send = async (d: Draft, how: 'whatsapp' | 'sms' | 'copy') => {
    const lines = linesOf(d)
    if (!lines.length) return
    // the window opens on the tap itself, or a phone's browser blocks it
    const win = how === 'whatsapp' ? window.open('', '_blank') : null
    setBusy(true)
    try {
      const r = await api<{ order: Po; message: string; whatsapp: string | null; sms: boolean }>('/api/admin/purchases', { body: { branch: at, supplierId: d.supplierId, lines, sms: how === 'sms' } })
      if (how === 'whatsapp' && r.whatsapp && win) win.location.href = r.whatsapp
      else win?.close()
      if (how === 'copy') { try { await navigator.clipboard.writeText(r.message) } catch { /* shown below anyway */ } }
      toast(how === 'sms' ? (r.sms ? L('أُرسلت الطلبية برسالة SMS', 'Order sent by SMS') : L('سُجّلت الطلبية، لكن رسالة SMS لم تُرسل', 'Recorded, but the SMS failed'))
        : how === 'copy' ? L('سُجّلت الطلبية ونُسخ نصّها', 'Order recorded and its text copied') : L(`سُجّلت الطلبية #${r.order.no}`, `Order #${r.order.no} recorded`))
      setEdits(e => ({ ...e, [keyOf(d)]: {} }))
      load()
    } catch { win?.close(); toast(L('تعذّر تسجيل الطلبية', 'Could not record the order')) }
    setBusy(false)
  }

  const receive = async (o: Po) => {
    setBusy(true)
    try {
      const lines = o.lines.map(l => ({ id: l.id, qty: Number(got[o.id]?.[l.id] ?? l.qty) }))
      await api(`/api/admin/purchases/${o.id}/receive`, { body: { lines } })
      toast(L(`وصلت الطلبية #${o.no} وأُضيفت إلى المخزون`, `Order #${o.no} received into stock`))
      load()
    } catch { toast(L('تعذّر التسجيل', 'Could not record')) }
    setBusy(false)
  }
  const cancel = async (o: Po) => {
    setBusy(true)
    try { await api(`/api/admin/purchases/${o.id}/cancel`, { body: {} }); load() } catch { toast(L('تعذّر الإلغاء', 'Could not cancel')) }
    setBusy(false)
  }

  const saveSuppliers = async () => {
    if (!sups) return
    setBusy(true)
    try {
      const r = await api<{ suppliers: Supplier[] }>('/api/admin/suppliers', { method: 'PUT', body: { suppliers: sups.filter(s => s.name.trim()), assign } })
      setSups(r.suppliers)
      toast(L('حُفظ الموردون', 'Suppliers saved'))
      load()
    } catch (e) {
      const why = (e as { body?: { error?: string; name?: string } }).body
      toast(why?.error === 'bad phone' ? L(`رقم ${why.name} غير صحيح`, `${why.name}: bad phone`) : L('تعذّر الحفظ', 'Could not save'))
    }
    setBusy(false)
  }
  const saveConfig = async () => {
    if (!cfg) return
    setBusy(true)
    try {
      const r = await api<{ config: Config }>('/api/admin/restock/config', { method: 'PUT', body: { ...cfg, phones: phones.split(/[,،\s]+/).filter(Boolean) } })
      setCfg(r.config); setPhones(r.config.phones.join('، '))
      toast(L('تم الحفظ', 'Saved'))
    } catch { toast(L('تعذّر الحفظ', 'Could not save')) }
    setBusy(false)
  }

  const supName = (id: string | null, fallback: string | null) => (id ? state.suppliers.find(s => s.id === id)?.name ?? fallback : fallback) ?? L('بدون مورّد', 'No supplier')

  return (
    <>
      <PageHead
        title={L('المخزون والطلبيات', 'Stock & orders')}
        sub={L('ما الذي أوشك على النفاد في كل فرع، مع طلبية جاهزة بالكمية لكل مورّد. يفحص النظام كل 10 دقائق ويرسل إليك رسالة عندما يقلّ شيء.', 'What each branch is running short of, with the order ready for each supplier. The system checks every 10 minutes and texts you when something runs low.')}
        actions={<>
          {branchList.length > 1 && (
            <select className="select" value={at} onChange={e => setAt(e.target.value)} aria-label={L('الفرع', 'Branch')}>
              {branchList.map(b => <option key={b.id} value={b.id}>{ar ? b.ar : b.en}</option>)}
            </select>
          )}
          <button className="btn" type="button" disabled={busy} onClick={() => void check()}>{L('افحص الآن', 'Check now')}</button>
        </>}
      />

      {state.levels && state.levels.length > 0 && (
        <Card title={L('الموجود في المخزن الآن', 'What is on the shelf now')} action={<span className="mute small">{L('تنقص تلقائياً مع كل طلب', 'Goes down by itself with every order')}</span>}>
          <div className="lv-list">
            {[...state.levels].sort((a, b) => a.qty / (a.par || 1) - b.qty / (b.par || 1)).map(l => {
              const tone = l.qty <= 0 ? 'bad' : l.qty <= l.min ? 'bad' : l.qty <= l.min * 1.5 ? 'warn' : 'ok'
              const pct = Math.max(2, Math.min(100, Math.round((l.qty / (l.par || 1)) * 100)))
              return (
                <div key={l.id} className="lv-row">
                  <div className="lv-top">
                    <b>{ar ? l.ar : l.en}</b>
                    <span className={`lv-q ${tone}`}>{words(l.qty, l.unit)}</span>
                  </div>
                  <div className={`lv-bar ${tone}`} role="img" aria-label={`${pct}%`}><i style={{ width: `${pct}%` }} /></div>
                  <span className="mute small">{L(`الحد الأدنى ${words(l.min, l.unit)} · الكمية الكاملة ${words(l.par, l.unit)}`, `Minimum ${words(l.min, l.unit)} · full ${words(l.par, l.unit)}`)}</span>
                </div>
              )
            })}
          </div>
        </Card>
      )}

      <div className="grid g4">
        <Kpi icon="alert" label={L('نفد', 'Out')} value={count('out')} />
        <Kpi icon="down" label={L('تحت الحد الأدنى', 'Below minimum')} value={count('low')} />
        <Kpi icon="clock" label={L('سينفد خلال يوم ونصف', 'Out within a day and a half')} value={count('soon')} sub={<span className="mute">{L('حسب استهلاك آخر أسبوعين', 'At the last two weeks’ pace')}</span>} />
        <Kpi icon="truck" label={L('طلبيات في الطريق', 'Orders on the way')} value={state.open.length} />
      </div>

      <Card title={L('ما يجب أن تطلبه', 'What to order')}>
        {state.drafts.length === 0 ? <Empty icon="check" text={state.needs.length ? L('كل ما ينقص مطلوب وفي الطريق.', 'Everything short is already on order.') : L('المخزون جيد، لا ينقص شيء.', 'Stock is fine, nothing is short.')} /> : (
          <div className="rs-drafts">
            {state.drafts.map(d => (
              <section key={keyOf(d)} className="rs-draft">
                <header>
                  <div><b>{supName(d.supplierId, d.supplierName)}</b>{d.phone ? <span className="mute small" dir="ltr">{d.phone}</span> : <span className="mute small">{d.supplierId ? L('بلا رقم', 'No phone') : L('حدّد مورّد لهالأصناف تحت', 'Pick a supplier for these below')}</span>}</div>
                  <b dir="ltr">{money(totalOf(d))}</b>
                </header>
                <div className="tbl-wrap">
                  <table className="tbl rs-tbl">
                    <thead><tr><th>{L('الصنف', 'Item')}</th><th>{L('الموجود', 'In stock')}</th><th>{L('يكفي', 'Lasts')}</th><th>{L('الكمية للطلب', 'Order')}</th></tr></thead>
                    <tbody>
                      {d.lines.map(l => {
                        const n = state.needs.find(x => x.id === l.id)
                        return (
                          <tr key={l.id}>
                            <td data-l={L('الصنف', 'Item')}><b>{name(l.id)}</b> <Badge tone={LEVEL[l.level].tone}>{ar ? LEVEL[l.level].ar : LEVEL[l.level].en}</Badge></td>
                            <td data-l={L('الموجود', 'In stock')}>{n ? words(n.qty, l.unit) : ''}</td>
                            <td data-l={L('يكفي', 'Lasts')}>{n?.days != null && l.level !== 'out' ? L(`${n.days < 1 ? 'أقل من يوم' : `${Math.floor(n.days)} يوم`}`, n.days < 1 ? 'under a day' : `${Math.floor(n.days)} days`) : '—'}</td>
                            <td data-l={L('الكمية للطلب', 'Order')}>
                              <span className="rs-qty">
                                <input className="input sm" dir="ltr" inputMode="decimal" value={qtyIn(d, l)} aria-label={`${name(l.id)}: ${L('الكمية', 'quantity')}`}
                                  onChange={e => setEdits(x => ({ ...x, [keyOf(d)]: { ...x[keyOf(d)], [l.id]: e.target.value.replace(/[^\d.]/g, '') } }))} />
                                <span className="mute small">{l.unit === 'pcs' ? L('حبة', 'pcs') : l.unit === 'g' ? L('غم', 'g') : L('مل', 'ml')}</span>
                              </span>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="rs-acts">
                  {d.phone && <button className="btn primary" type="button" disabled={busy} onClick={() => void send(d, 'whatsapp')}>{L('أرسل عبر واتساب', 'Send on WhatsApp')}</button>}
                  {d.phone && state.sms && <button className="btn" type="button" disabled={busy} onClick={() => void send(d, 'sms')}>{L('أرسل SMS', 'Send by SMS')}</button>}
                  <button className="btn" type="button" disabled={busy} onClick={() => void send(d, 'copy')}>{d.phone ? L('سجّلها وانسخ النص', 'Record and copy') : L('سجّل الطلبية وانسخ النص', 'Record the order and copy it')}</button>
                </div>
              </section>
            ))}
          </div>
        )}
        <p className="mute small">{L('تعيد الكمية الصنف إلى المستوى المطلوب (من صفحة المنيو ← المكوّنات)، وتكفي أسبوعاً على الأقل حسب البيع الفعلي.', 'The quantity brings each item back to its target level (Menu → Ingredients), and covers at least a week of real sales.')}</p>
      </Card>

      <Card title={L('طلبيات في الطريق', 'Orders on the way')}>
        {state.open.length === 0 ? <Empty text={L('لا توجد طلبيات مفتوحة.', 'No open orders.')} /> : (
          <ul className="rs-open">
            {state.open.map(o => (
              <li key={o.id}>
                <header>
                  <div><b>#{o.no} · {supName(o.supplierId, o.supplierName)}</b><span className="mute small">{when(o.ts)}{o.by === 'auto' ? ` · ${L('أُرسلت تلقائياً', 'sent automatically')}` : ''}</span></div>
                  <b dir="ltr">{money(o.total)}</b>
                </header>
                <div className="rs-got">
                  {o.lines.map(l => (
                    <label key={l.id} className="field">
                      <span>{name(l.id)} ({L('وصل', 'arrived')})</span>
                      <span className="rs-qty">
                        <input className="input sm" dir="ltr" inputMode="decimal" value={got[o.id]?.[l.id] ?? String(l.qty)} onChange={e => setGot(g => ({ ...g, [o.id]: { ...g[o.id], [l.id]: e.target.value.replace(/[^\d.]/g, '') } }))} />
                        <span className="mute small">{l.unit === 'pcs' ? L('حبة', 'pcs') : l.unit === 'g' ? L('غم', 'g') : L('مل', 'ml')}</span>
                      </span>
                    </label>
                  ))}
                </div>
                <div className="rs-acts">
                  <button className="btn primary" type="button" disabled={busy} onClick={() => void receive(o)}>{L('وصلت، أضفها إلى المخزون', 'Arrived, add to stock')}</button>
                  <button className="btn" type="button" disabled={busy} onClick={() => void cancel(o)}>{L('إلغاء الطلبية', 'Cancel order')}</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid g2">
        <Card title={L('الموردين', 'Suppliers')}>
          {(sups ?? []).map((s, i) => (
            <div key={s.id || i} className="rs-sup">
              <input className="input" placeholder={L('اسم المورّد', 'Supplier name')} value={s.name} onChange={e => setSups(list => list!.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
              <input className="input" dir="ltr" inputMode="tel" placeholder="07XXXXXXXX" value={s.phone ?? ''} onChange={e => setSups(list => list!.map((x, j) => (j === i ? { ...x, phone: e.target.value } : x)))} />
              <button className="btn sm" type="button" aria-label={L('احذف', 'Remove')} onClick={() => setSups(list => list!.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
          <button className="btn sm" type="button" onClick={() => setSups(list => [...(list ?? []), { id: '', name: '', phone: '', note: '' }])}>{L('+ مورّد', '+ Supplier')}</button>
          <h4 className="rs-h">{L('من أي مورّد يُطلب كل صنف', 'Who each item is bought from')}</h4>
          <div className="rs-assign">
            {ings.map(i => (
              <label key={i.id} className="field">
                <span>{ar ? i.ar : i.en}</span>
                <select className="select sm" value={assign[i.id] ?? ''} onChange={e => setAssign(a => ({ ...a, [i.id]: e.target.value }))}>
                  <option value="">{L('بدون', 'None')}</option>
                  {(sups ?? []).filter(s => s.id && s.name.trim()).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
            ))}
          </div>
          <p className="mute small">{L('يظهر المورّد الجديد في القائمة بعد الحفظ.', 'A new supplier shows in the lists once saved.')}</p>
          <button className="btn primary" type="button" disabled={busy} onClick={() => void saveSuppliers()}>{L('حفظ الموردين', 'Save suppliers')}</button>
        </Card>

        <Card title={L('التنبيهات', 'Warnings')}>
          {cfg && (
            <>
              <label className="check big"><input type="checkbox" checked={cfg.sms} onChange={e => setCfg({ ...cfg, sms: e.target.checked })} />{L('أرسل لي رسالة SMS عندما يقلّ شيء أو ينفد', 'Text me when something runs low or out')}</label>
              <label className="field" style={{ marginTop: 12 }}><span>{L('أرقام أخرى تستلم التنبيه (مدير الفرع مثلاً)', 'Other phones to warn (a branch manager)')}</span>
                <input className="input" dir="ltr" placeholder="0791234567، 0781234567" value={phones} onChange={e => setPhones(e.target.value)} />
              </label>
              <label className="check big" style={{ marginTop: 12 }}><input type="checkbox" checked={cfg.auto} onChange={e => setCfg({ ...cfg, auto: e.target.checked })} />{L('أرسل الطلبية إلى المورّد تلقائياً برسالة SMS عندما يقلّ الصنف أو ينفد', 'Send the order to the supplier by SMS by itself when an item runs low or out')}</label>
              <p className="mute small">{L('يعمل الإرسال التلقائي فقط للمورّد الذي له رقم، ويرسل الكمية المحسوبة. تُرسل الرسائل في ساعات العمل فقط، ولا تتكرر للصنف نفسه إلا إذا ساء وضعه (من قليل إلى نفد).', 'Automatic orders go only to suppliers with a phone, with the worked-out quantity. Messages go out only in opening hours, and not again for the same item unless it gets worse (low to out).')}</p>
              {!state.sms && <p className="fotara-todo" role="alert">{L('الرسائل النصية غير مفعّلة على الخادم بعد، لذلك يظهر التنبيه على شاشات الفرع وهنا فقط.', 'SMS is not set up on the server yet, so warnings show only on the branch screens and here.')}</p>}
              <button className="btn primary" type="button" disabled={busy} onClick={() => void saveConfig()}>{L('حفظ', 'Save')}</button>
            </>
          )}
        </Card>
      </div>

      {state.recent.length > 0 && (
        <Card title={L('طلبيات سابقة', 'Past orders')} pad={false}>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>#</th><th>{L('المورّد', 'Supplier')}</th><th>{L('الوقت', 'When')}</th><th>{L('الأصناف', 'Items')}</th><th>{L('المبلغ', 'Amount')}</th><th>{L('الحالة', 'Status')}</th></tr></thead>
              <tbody>
                {state.recent.map(o => (
                  <tr key={o.id}>
                    <td>{o.no}</td><td>{supName(o.supplierId, o.supplierName)}</td><td dir="ltr">{when(o.ts)}</td>
                    <td>{o.lines.map(l => `${name(l.id)} ${words(l.qty, l.unit)}`).join(ar ? '، ' : ', ')}</td>
                    <td dir="ltr">{money(o.total)}</td>
                    <td><Badge tone={o.status === 'received' ? 'ok' : 'mute'}>{o.status === 'received' ? L('وصلت', 'Received') : L('ملغاة', 'Cancelled')}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  )
}
