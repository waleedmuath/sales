import { useMemo, useState } from 'react'
import type { Ingredient } from '@shared/inventory/types.ts'
import { levelOf } from '@shared/inventory/types.ts'
import { callEvent } from '../../shared/api'
import { withManager } from '../../shared/manager'
import { fmtMoney } from '../../shared/money'
import { usePrefs, useT } from '../../shared/prefs-context'
import { usePolled } from '../../shared/usePolled'
import { Page } from '../Page'
import { S } from '../strings'

interface Inv { ingredients: Ingredient[]; stock: Record<string, number> }

const qtyText = (n: number, unit: Ingredient['unit'], ar: boolean) => {
  const r = Math.round(n * 10) / 10
  if (unit === 'g' && Math.abs(r) >= 1000) return `${Math.round(r / 100) / 10} ${ar ? 'كغ' : 'kg'}`
  if (unit === 'ml' && Math.abs(r) >= 1000) return `${Math.round(r / 100) / 10} ${ar ? 'لتر' : 'L'}`
  return `${r} ${unit === 'pcs' ? (ar ? 'قطعة' : 'pcs') : unit === 'g' ? (ar ? 'غ' : 'g') : (ar ? 'مل' : 'ml')}`
}

/** What is in the store now, what needs ordering, and where stock is received or counted. */
export function Inventory() {
  const t = useT(S)
  const ar = usePrefs().lang === 'ar'
  const { data, online, refresh } = usePolled<Inv>('api/inventory', 5000, true)
  const [q, setQ] = useState('')
  const [lowOnly, setLowOnly] = useState(false)
  const [edit, setEdit] = useState<{ id: string; mode: 'receive' | 'count'; value: string; cost?: string } | null>(null)
  const [error, setError] = useState(false)

  const rows = useMemo(() => {
    if (!data) return []
    return data.ingredients
      .map(i => ({ i, qty: data.stock[i.id] ?? 0 }))
      .filter(r => (!q.trim() || (ar ? r.i.ar : r.i.en).toLowerCase().includes(q.trim().toLowerCase())) && (!lowOnly || levelOf(r.i, r.qty) !== 'ok'))
  }, [data, q, lowOnly, ar])

  const counts = useMemo(() => {
    const all = data ? data.ingredients.map(i => levelOf(i, data.stock[i.id] ?? 0)) : []
    return { out: all.filter(l => l === 'out').length, low: all.filter(l => l === 'low').length }
  }, [data])
  const value = data ? data.ingredients.reduce((s, i) => s + Math.max(0, data.stock[i.id] ?? 0) * i.cost, 0) : 0

  const submit = async () => {
    if (!edit) return
    const qty = Number(edit.value)
    const { status } = await callEvent(edit.mode === 'receive' ? 'inventory.receive' : 'inventory.count', withManager({ ingredient: edit.id, qty, ...(edit.mode === 'receive' && edit.cost ? { unitCost: Number(edit.cost) } : {}) }))
    setError(status !== 200)
    if (status === 200) { setEdit(null); await refresh() }
  }

  return (
    <Page title={t('invTitle')} online={data ? online : undefined}>
      <section className="mg-stats">
        <div className="mg-stat bad"><span>{t('invOut')}</span><b>{counts.out}</b></div>
        <div className="mg-stat warn"><span>{t('invLow')}</span><b>{counts.low}</b></div>
        <div className="mg-stat"><span>{t('invValue')}</span><b>{fmtMoney(value)}</b></div>
      </section>
      <p className="mg-note">{t('invNote')}</p>

      <div className="mg-tools">
        <input className="input" value={q} placeholder={t('invSearch')} onChange={e => setQ(e.target.value)} />
        <label className="mg-check"><input type="checkbox" checked={lowOnly} onChange={e => setLowOnly(e.target.checked)} />{t('invLowOnly')}</label>
      </div>
      {error && <p className="mg-err" role="alert">{t('failed')}</p>}

      {data && !data.ingredients.length && <p className="mg-note">{t('invEmpty')}</p>}
      {[rows].map(list => {
        if (!list.length) return null
        return (
          <section key="all" className="mg-card">
            <ul className="inv">
              {list.map(({ i, qty }) => {
                const level = levelOf(i, qty)
                const editing = edit?.id === i.id
                return (
                  <li key={i.id} className={level}>
                    <div className="inv-main">
                      <b>{ar ? i.ar : i.en}</b>
                      <small>{t('minPar', { min: qtyText(i.min, i.unit, ar), par: qtyText(i.par, i.unit, ar) })}</small>
                    </div>
                    <span className={`inv-q ${level}`}>{qtyText(qty, i.unit, ar)}</span>
                    {editing ? (
                      <form className="inv-edit" onSubmit={e => { e.preventDefault(); void submit() }}>
                        <input className="input num" type="number" min={0} step="any" autoFocus value={edit.value} placeholder={t('qty')} onChange={e => setEdit({ ...edit, value: e.target.value })} />
                        {edit.mode === 'receive' && <input className="input num" type="number" min={0} step="any" value={edit.cost ?? ''} placeholder={t('unitCost')} onChange={e => setEdit({ ...edit, cost: e.target.value })} />}
                        <button type="submit" className="btn sm go" disabled={edit.value === ''}>{t('save')}</button>
                        <button type="button" className="btn sm ghost" onClick={() => setEdit(null)}>{t('cancel')}</button>
                      </form>
                    ) : (
                      <span className="inv-act">
                        <button type="button" className="btn sm" onClick={() => setEdit({ id: i.id, mode: 'receive', value: '' })}>{t('receive')}</button>
                        <button type="button" className="btn sm ghost" onClick={() => setEdit({ id: i.id, mode: 'count', value: String(Math.round(qty)) })}>{t('count')}</button>
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </Page>
  )
}
