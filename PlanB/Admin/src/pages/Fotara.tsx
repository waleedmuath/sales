import { useCallback, useEffect, useState } from 'react'
import { Badge, Card, Empty, Kpi, PageHead, Seg } from '../components/ui'
import { api } from '../lib/api'
import { useStore } from '../store/context'

/*
  The link to Jordan's national e-invoicing system (JoFotara, نظام الفوترة الوطني). The owner enters the
  restaurant's tax details and the two keys from the JoFotara portal once; from then on every paid order
  is sent as a tax invoice by itself and its QR is printed on the receipt (Backend store/fotara.ts).
  Below the form: what was sent, what waits, and what the system refused and why.
*/

interface Config {
  enabled: boolean; track: 'income' | 'sales'; taxNumber: string; name: string; sequence: string; clientId: string; hasSecret: boolean
  includedRate: number; rate: number; pricesIncludeTax: boolean; problems: string[]; ready: boolean
}
interface Doc { n: number; number: string | null; kind: 'invoice' | 'credit'; orderNo: number | null; ts: number; total: number; status: string; error: string | null; tries: number; sentTs: number | null }
interface State { config: Config; docs: Doc[]; counts: Record<string, number> }

const RATES = [16, 10, 8, 7, 5, 4, 3, 2, 1]

const PROBLEMS: Record<string, [string, string]> = {
  taxNumber: ['اكتب الرقم الضريبي للمطعم (أرقام فقط).', 'Enter the restaurant’s tax number (digits only).'],
  name: ['اكتب اسم المنشأة مثل ما هو مسجّل بدائرة الضريبة.', 'Enter the name as registered with the tax department.'],
  sequence: ['اكتب تسلسل مصدر الدخل (من بوابة الفوترة).', 'Enter the income source sequence (from the JoFotara portal).'],
  keys: ['الصق Client ID و Secret Key من بوابة الفوترة.', 'Paste the Client ID and Secret Key from the JoFotara portal.'],
  rate: ['نسبة الضريبة بالإعدادات لازم تكون من النسب المعتمدة: 16، 10، 8، 7، 5، 4، 3، 2 أو 1.', 'The tax rate in Settings must be one the system accepts: 16, 10, 8, 7, 5, 4, 3, 2 or 1.'],
  incomeTax: ['المسجّل في ضريبة الدخل فقط لا يضيف ضريبة مبيعات: اجعل نسبة الضريبة في الإعدادات 0، أو اختر "ضريبة المبيعات".', 'An income-tax-only seller adds no sales tax: set the tax rate in Settings to 0, or choose “Sales tax”.']
}

const STATUS: Record<string, { tone: 'ok' | 'warn' | 'bad' | 'mute'; ar: string; en: string }> = {
  accepted: { tone: 'ok', ar: 'مقبولة', en: 'Accepted' },
  pending: { tone: 'warn', ar: 'بانتظار الإرسال', en: 'Waiting' },
  unknown: { tone: 'warn', ar: 'بدون رد واضح', en: 'No clear answer' },
  rejected: { tone: 'bad', ar: 'مرفوضة', en: 'Refused' },
  void: { tone: 'mute', ar: 'ملغاة قبل الإرسال', en: 'Dropped' }
}

export function Fotara() {
  const { lang, toast, settings } = useStore()
  const ar = lang === 'ar'
  const L = (a: string, e: string) => (ar ? a : e)
  const [state, setState] = useState<State | null>(null)
  const [draft, setDraft] = useState<Config | null>(null)
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState(false)

  const take = useCallback((s: State) => { setState(s); setDraft(s.config); setSecret('') }, [])
  const load = useCallback(() => api<State>('/api/admin/fotara').then(s => setState(prev => { if (!prev) setDraft(s.config); return s })).catch(() => {}), [])
  useEffect(() => { void load() }, [load])
  // what is waiting moves on by itself: the list follows it while the page is open
  useEffect(() => { const id = setInterval(() => { if (!document.hidden) void load() }, 15_000); return () => clearInterval(id) }, [load])

  if (!state || !draft) return <PageHead title={L('الفوترة الوطنية', 'National e-invoicing')} />
  const cfg = state.config
  const set = <K extends keyof Config>(k: K, v: Config[K]) => setDraft(d => (d ? { ...d, [k]: v } : d))
  const changed = !!secret.trim() || (['enabled', 'track', 'taxNumber', 'name', 'sequence', 'clientId', 'includedRate'] as const).some(k => draft[k] !== cfg[k])

  const save = async () => {
    setBusy(true)
    try {
      take(await api<State>('/api/admin/fotara', { method: 'PUT', body: { enabled: draft.enabled, track: draft.track, taxNumber: draft.taxNumber, name: draft.name, sequence: draft.sequence, clientId: draft.clientId, includedRate: draft.includedRate, ...(secret.trim() ? { secretKey: secret.trim() } : {}) } }))
      toast(L('تم الحفظ', 'Saved'))
    } catch { toast(L('تعذّر الحفظ، حاول مرة أخرى', 'Could not save, try again')) }
    setBusy(false)
  }
  const resend = async (d: Doc) => {
    setBusy(true)
    try { setState(await api<State>(`/api/admin/fotara/${d.n}/resend`, { method: 'POST', body: {} })) } catch { toast(L('تعذّر الإرسال', 'Could not send')) }
    setBusy(false)
  }
  const download = async (d: Doc) => {
    const r = await api<{ id: string; xml: string }>(`/api/admin/fotara/${d.n}`).catch(() => null)
    if (!r?.xml) return
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([r.xml], { type: 'application/xml' }))
    a.download = `${r.id}.xml`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }

  const waiting = (state.counts.pending ?? 0) + (state.counts.unknown ?? 0)
  const money = (v: number) => `${v.toFixed(3)} ${settings.currency}`
  const when = (ts: number) => new Date(ts).toLocaleString(ar ? 'ar-JO' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' })

  return (
    <>
      <PageHead
        title={L('الفوترة الوطنية', 'National e-invoicing')}
        sub={L('ربط المطعم بنظام الفوترة الوطني الأردني (جوفوترة). كل طلب مدفوع يُرسَل تلقائياً فاتورةً ضريبية، ويُطبع رمز QR على فاتورة الزبون.', 'Links the restaurant to Jordan’s national e-invoicing system (JoFotara). Every paid order is sent as a tax invoice by itself and its QR is printed on the receipt.')}
      />

      <div className="grid g2">
        <Card title={L('بيانات الربط', 'Link details')} action={<Badge tone={cfg.ready ? 'ok' : cfg.enabled ? 'warn' : 'mute'}>{cfg.ready ? L('شغّال', 'On') : cfg.enabled ? L('بيانات ناقصة', 'Details missing') : L('مطفي', 'Off')}</Badge>}>
          <label className="check big"><input type="checkbox" checked={draft.enabled} onChange={e => set('enabled', e.target.checked)} />{L('فعّل إرسال الفواتير للنظام الوطني', 'Send invoices to the national system')}</label>
          <div className="form-grid" style={{ marginTop: 14 }}>
            <label className="field wide"><span>{L('نوع التسجيل الضريبي', 'Tax registration')}</span>
              <Seg<'sales' | 'income'> value={draft.track} onChange={v => set('track', v)} options={[{ id: 'sales', label: L('ضريبة المبيعات', 'Sales tax') }, { id: 'income', label: L('ضريبة الدخل فقط', 'Income tax only') }]} />
            </label>
            <label className="field"><span>{L('الرقم الضريبي', 'Tax number')}</span><input className="input" dir="ltr" inputMode="numeric" maxLength={15} value={draft.taxNumber} onChange={e => set('taxNumber', e.target.value.replace(/\D/g, ''))} /></label>
            <label className="field"><span>{L('تسلسل مصدر الدخل', 'Income source sequence')}</span><input className="input" dir="ltr" inputMode="numeric" maxLength={15} value={draft.sequence} onChange={e => set('sequence', e.target.value.replace(/\D/g, ''))} /></label>
            <label className="field wide"><span>{L('اسم المنشأة المسجّل بالضريبة', 'Name registered with the tax department')}</span><input className="input" maxLength={120} value={draft.name} onChange={e => set('name', e.target.value)} /></label>
            <label className="field wide"><span>Client ID</span><input className="input" dir="ltr" autoComplete="off" maxLength={200} value={draft.clientId} onChange={e => set('clientId', e.target.value)} /></label>
            <label className="field wide"><span>Secret Key</span><input className="input" dir="ltr" type="password" autoComplete="new-password" maxLength={600} value={secret} placeholder={cfg.hasSecret ? L('محفوظ. اكتب مفتاح جديد لتغييره', 'Saved. Type a new key to change it') : ''} onChange={e => setSecret(e.target.value)} /></label>
            {draft.track === 'sales' && settings.taxRate === 0 && (
              <label className="field"><span>{L('نسبة الضريبة المشمولة في الأسعار', 'Tax already inside the prices')}</span>
                <select className="select" value={draft.includedRate} onChange={e => set('includedRate', Number(e.target.value))}>{RATES.map(r => <option key={r} value={r}>{r}%</option>)}</select>
              </label>
            )}
          </div>
          {draft.track === 'sales' && (
            <p className="mute small">
              {settings.taxRate > 0
                ? L(`الضريبة ${settings.taxRate}% تُضاف فوق أسعار المنيو (من الإعدادات)، وهكذا تُكتب في الفاتورة.`, `The ${settings.taxRate}% tax is added on top of the menu prices (from Settings), and that is how the invoice shows it.`)
                : L('أسعار المنيو شاملة الضريبة: تستخرج الفاتورة الضريبة من السعر، ويدفع الزبون السعر المكتوب نفسه.', 'Menu prices include the tax: the invoice takes it out of the price, and the guest pays the price shown.')}
            </p>
          )}
          {cfg.enabled && cfg.problems.length > 0 && (
            <ul className="fotara-todo" role="alert">{cfg.problems.map(p => <li key={p}>{PROBLEMS[p]?.[ar ? 0 : 1] ?? p}</li>)}</ul>
          )}
          <button className="btn primary" type="button" disabled={!changed || busy} onClick={() => void save()}>{L('حفظ', 'Save')}</button>
        </Card>

        <Card title={L('من أين أحصل على البيانات؟', 'Where do these come from?')}>
          <ol className="fotara-steps">
            <li>{L('ادخل بوابة الفوترة portal.jofotara.gov.jo بحساب المطعم الضريبي.', 'Sign in to portal.jofotara.gov.jo with the restaurant’s tax account.')}</li>
            <li>{L('من "ربط الأجهزة" اعمل ربط جديد، واختر تسلسل مصدر الدخل (النشاط).', 'Under “device linking” add a new link and choose the income source sequence (the activity).')}</li>
            <li>{L('تعطيك البوابة Client ID و Secret Key. الصقهما هنا ثم احفظ.', 'The portal gives a Client ID and a Secret Key. Paste them here and save.')}</li>
            <li>{L('أنشئ طلباً صغيراً حقيقياً وادفعه، وتأكد أنه ظهر "مقبولة" هنا وفي البوابة.', 'Ring up one small real order, and check it shows “Accepted” here and on the portal.')}</li>
          </ol>
          <p className="mute small">{L('لا يوفّر نظام الفوترة بيئة تجربة: أول فاتورة تُرسَل هي فاتورة حقيقية. لذلك جرّب بطلب صغير أولاً، ويُفضّل بحضور المحاسب.', 'The national system has no test mode: the first invoice sent is a real one. Try with one small order first, ideally with the accountant.')}</p>
          <p className="mute small">{L('يُحفظ المفتاح السرّي في قاعدة بيانات المطعم ولا يُعرض بعدها على أي شاشة. إذا انقطع الإنترنت أو النظام الوطني، يكمل الكاشير عمله، وتُرسَل الفواتير تلقائياً عند عودته.', 'The secret key is kept in the restaurant’s own database and is never shown again. If the national system is unreachable the till carries on, and the invoices go by themselves when it is back.')}</p>
        </Card>
      </div>

      <div className="fotara-kpis">
        <Kpi label={L('مقبولة', 'Accepted')} value={state.counts.accepted ?? 0} icon="check" />
        <Kpi label={L('بانتظار الإرسال', 'Waiting')} value={waiting} icon="clock" />
        <Kpi label={L('مرفوضة', 'Refused')} value={state.counts.rejected ?? 0} icon="alert" />
      </div>

      <Card title={L('آخر الفواتير المرسلة', 'Latest documents')} pad={false}>
        {state.docs.length === 0 ? <Empty text={L('لا توجد فواتير بعد. يظهر هنا أول طلب مدفوع بعد التفعيل.', 'Nothing yet. The first paid order after turning this on shows here.')} /> : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>{L('الرقم', 'Number')}</th><th>{L('النوع', 'Kind')}</th><th>{L('الطلب', 'Order')}</th><th>{L('الوقت', 'When')}</th><th>{L('المبلغ', 'Amount')}</th><th>{L('الحالة', 'Status')}</th><th></th></tr></thead>
              <tbody>
                {state.docs.map(d => {
                  const s = STATUS[d.status] ?? { tone: 'mute' as const, ar: d.status, en: d.status }
                  return (
                    <tr key={d.n}>
                      <td dir="ltr">{d.number ?? '—'}</td>
                      <td>{d.kind === 'credit' ? L('مرتجع', 'Return') : L('فاتورة', 'Invoice')}</td>
                      <td>{d.orderNo ? `#${d.orderNo}` : ''}</td>
                      <td dir="ltr">{when(d.ts)}</td>
                      <td dir="ltr">{d.number ? money(d.total) : ''}</td>
                      <td><Badge tone={s.tone}>{ar ? s.ar : s.en}</Badge>{d.error && d.status !== 'accepted' && d.status !== 'void' ? <div className="mute small fotara-err">{d.error}</div> : null}</td>
                      <td className="fotara-acts">
                        {(d.status === 'rejected' || d.status === 'unknown' || d.status === 'pending') && <button type="button" className="btn sm" disabled={busy || !cfg.ready} onClick={() => void resend(d)}>{L('أعد الإرسال', 'Resend')}</button>}
                        {d.number && <button type="button" className="btn sm" onClick={() => void download(d)}>XML</button>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  )
}
