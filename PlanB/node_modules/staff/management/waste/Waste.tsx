import { useMemo, useState } from 'react'
import { ingName, ingredientList, itemName, MENU } from '../../data/menu/menu'
import { WASTE_REASONS, type WasteEntry, type WasteReason } from '@shared/waste/types.ts'
import { callEvent } from '../../shared/api'
import { withManager } from '../../shared/manager'
import { fmtMoney } from '../../shared/money'
import { usePrefs, useT } from '../../shared/prefs-context'
import { usePolled } from '../../shared/usePolled'
import { Page } from '../Page'
import { S } from '../strings'

interface Advice {
  worst: { kind: 'ingredient' | 'item'; ref: string; qty: number; cost: number; reason: string; times: number }[]
  overstock: { id: string; qty: number; perDay: number; days: number; shelfDays: number }[]
  reorder: { id: string; qty: number; min: number; order: number }[]
  prep: { id: string; avg: number; suggest: number; expired: number }[]
}

const when = (ts: number) => new Date(ts).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

/** Log what was thrown away and why, and see what it cost. A made drink counts by its recipe, so the stock follows. */
export function Waste() {
  const t = useT(S)
  const { lang } = usePrefs()
  const ar = lang === 'ar'
  const { data, online, refresh } = usePolled<{ now: number; entries: WasteEntry[]; advice: Advice }>('api/waste', 5000, true)
  const [kind, setKind] = useState<'ingredient' | 'item'>('ingredient')
  const [ref, setRef] = useState('')
  const [qty, setQty] = useState('')
  const [reason, setReason] = useState<WasteReason>('spilled')
  const [note, setNote] = useState('')
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

  const options = kind === 'ingredient'
    ? ingredientList().map(i => ({ id: i.id, label: ar ? i.ar : i.en }))
    : MENU.flatMap(c => c.items.map(it => ({ id: it.id, label: itemName(it.id, lang) })))
  const label = (e: Pick<WasteEntry, 'kind' | 'ref'>) => (e.kind === 'ingredient' ? ingName(e.ref, lang) : itemName(e.ref, lang))

  const stats = useMemo(() => {
    const entries = data?.entries ?? []
    const day0 = new Date(data?.now ?? Date.now()).setHours(0, 0, 0, 0)
    const today = entries.filter(e => e.ts >= day0)
    const byReason = WASTE_REASONS.map(r => ({ r, cost: entries.filter(e => e.reason === r).reduce((s, e) => s + e.cost, 0) })).filter(x => x.cost > 0)
    return { today, todayCost: today.reduce((s, e) => s + e.cost, 0), byReason, total: entries.reduce((s, e) => s + e.cost, 0) }
  }, [data])

  const submit = async () => {
    const { status, body } = await callEvent<{ entry: WasteEntry }>('waste.log', withManager({ kind, ref, qty: Number(qty), reason, note }))
    if (status === 200 && body) {
      setNotice({ ok: true, text: t('wLogged', { cost: fmtMoney(body.entry.cost) }) })
      setQty(''); setNote('')
      await refresh()
    } else setNotice({ ok: false, text: t('failed') })
  }

  return (
    <Page title={t('wasteTitle')} online={data ? online : undefined}>
      <div className="mg-two">
        <form className="mg-card mg-form" onSubmit={e => { e.preventDefault(); void submit() }}>
          <h2>{t('wLog')}</h2>
          <div className="seg" role="group" aria-label={t('wKind')}>
            <button type="button" className={kind === 'ingredient' ? 'on' : ''} onClick={() => { setKind('ingredient'); setRef('') }}>{t('wIngredient')}</button>
            <button type="button" className={kind === 'item' ? 'on' : ''} onClick={() => { setKind('item'); setRef('') }}>{t('wItem')}</button>
          </div>
          <label>{t('wWhich')}
            <select className="select" value={ref} onChange={e => setRef(e.target.value)}>
              <option value="" />
              {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
          </label>
          <label>{t('qty')}<input className="input num" type="number" min={0} step="any" value={qty} onChange={e => setQty(e.target.value)} /></label>
          <label>{t('wReason')}
            <select className="select" value={reason} onChange={e => setReason(e.target.value as WasteReason)}>
              {WASTE_REASONS.map(r => <option key={r} value={r}>{t(`r_${r}`)}</option>)}
            </select>
          </label>
          <label>{t('wNote')}<input className="input" value={note} maxLength={120} onChange={e => setNote(e.target.value)} /></label>
          <button type="submit" className="btn go" disabled={!ref || !(Number(qty) > 0)}>{t('wLog')}</button>
          {notice && <p className={notice.ok ? 'mg-ok' : 'mg-err'} role="status">{notice.text}</p>}
        </form>

        <div className="mg-col">
          <section className="mg-stats">
            <div className="mg-stat warn"><span>{t('today')}</span><b>{fmtMoney(stats.todayCost)}</b><small>{t('wTotal', { n: stats.today.length, cost: fmtMoney(stats.todayCost) })}</small></div>
            <div className="mg-stat"><span>{t('wasteTitle')}</span><b>{fmtMoney(stats.total)}</b></div>
          </section>
          {stats.byReason.length > 0 && (
            <section className="mg-card">
              <h2>{t('wByReason')}</h2>
              <ul className="mg-bars">
                {stats.byReason.map(x => (
                  <li key={x.r}><span>{t(`r_${x.r}`)}</span><i style={{ width: `${Math.max(4, (x.cost / stats.total) * 100)}%` }} /><b>{fmtMoney(x.cost)}</b></li>
                ))}
              </ul>
            </section>
          )}
          {data?.advice && <AdviceCard advice={data.advice} label={label} />}
          <section className="mg-card">
            <h2>{t('wRecent')}</h2>
            {!data?.entries.length ? <p className="mute">{t('none')}</p> : (
              <ul className="mg-log">
                {data.entries.slice(0, 30).map(e => (
                  <li key={e.id}>
                    <time>{when(e.ts)}</time>
                    <span><b>{label(e)}</b> · {e.kind === 'item' ? t('wUnits', { n: e.qty }) : e.qty} · {t(`r_${e.reason}`)}{e.note ? ` · ${e.note}` : ''}</span>
                    <em>{fmtMoney(e.cost)}</em>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </Page>
  )
}

/** The waste-reduction advice of this branch, from what it really threw away, used and sold (Backend/src/store/waste.ts). */
function AdviceCard({ advice, label }: { advice: Advice; label: (e: { kind: 'ingredient' | 'item'; ref: string }) => string }) {
  const t = useT(S)
  const { lang } = usePrefs()
  const empty = !advice.worst.length && !advice.overstock.length && !advice.reorder.length && !advice.prep.length
  return (
    <section className="mg-card advice">
      <h2>{t('advTitle')}</h2>
      {empty && <p className="mute">{t('advEmpty')}</p>}
      {advice.worst.length > 0 && <>
        <h3>{t('advWorst')}</h3>
        <ul className="mg-log">{advice.worst.map(w => <li key={`${w.kind}-${w.ref}`}><span><b>{label(w)}</b> · {t('advTimes', { n: w.times })} · {t(`r_${w.reason as WasteReason}`)}</span><em>{fmtMoney(w.cost)}</em></li>)}</ul>
      </>}
      {advice.reorder.length > 0 && <>
        <h3>{t('advReorder')}</h3>
        <ul className="mg-log">{advice.reorder.map(r => <li key={r.id}><span><b>{ingName(r.id, lang)}</b> · {t('advOrder', { n: r.order })}</span></li>)}</ul>
      </>}
      {advice.overstock.length > 0 && <>
        <h3>{t('advOver')}</h3>
        <ul className="mg-log">{advice.overstock.map(o => <li key={o.id}><span><b>{ingName(o.id, lang)}</b> · {t('advDays', { d: o.days, s: o.shelfDays })}</span></li>)}</ul>
      </>}
      {advice.prep.length > 0 && <>
        <h3>{t('advPrep')}</h3>
        <ul className="mg-log">{advice.prep.map(p => <li key={p.id}><span><b>{itemName(p.id, lang)}</b> · {t('advPrepN', { n: p.suggest, avg: p.avg })}{p.expired ? ` · ${t('advExpired', { n: p.expired })}` : ''}</span></li>)}</ul>
      </>}
    </section>
  )
}
