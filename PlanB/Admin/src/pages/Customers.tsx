import { useEffect, useState } from 'react'
import type { Customer } from '@shared/customers/types.ts'
import { loyaltyOf } from '@shared/customers/logic.ts'
import { ALLERGENS } from '@shared/menu/catalog.ts'
import { Badge, Card, Empty, PageHead } from '../components/ui'
import { api } from '../lib/api'
import { ago } from '../lib/format'
import { useStore } from '../store/context'

type Row = Customer & { phoneMasked: string; lastBranch: string | null; wallet: boolean }

/** The loyalty members: who they are, their card, when they last came and where, and whether the card is in their wallet. */
export function Customers() {
  const { t, lang, now, branchName, toast } = useStore()
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<Row[]>([])
  const [total, setTotal] = useState(0)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    const id = setTimeout(() => {
      void api<{ total: number; customers: Row[] }>(`/api/admin/customers${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`)
        .then(r => { setRows(r.customers); setTotal(r.total); setLoaded(true) }).catch(() => setLoaded(true))
    }, 250)
    return () => clearTimeout(id)
  }, [q])

  const block = async (c: Row) => {
    try {
      await api(`/api/admin/customers/${c.id}/block`, { body: { blocked: !c.blocked } })
      setRows(list => list.map(x => (x.id === c.id ? { ...x, blocked: !c.blocked } : x)))
    } catch { toast(t('saveFailed')) }
  }

  const L = (id: string) => { const a = ALLERGENS.find(x => x.id === id); return a ? (lang === 'ar' ? a.ar : a.en) : id }

  return (
    <>
      <PageHead title={t('nav_customers')} />
      <Card title={t('custTotal', { n: total })} action={<input className="input" value={q} placeholder={t('custSearch')} onChange={e => setQ(e.target.value)} />}>
        {loaded && !rows.length ? <Empty text={t('custNone')} /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>{t('custName')}</th><th>{t('custPhone')}</th><th>{t('custCard')}</th><th className="num">{t('custPoints')}</th><th>{t('custLast')}</th><th>{t('allergies')}</th><th /><th /></tr></thead>
              <tbody>
                {rows.map(c => {
                  const card = loyaltyOf(c)
                  return (
                    <tr key={c.id}>
                      <td><b>{c.name}</b></td>
                      <td dir="ltr">{c.phone}</td>
                      <td><code>{c.id}</code> · {card.stamps}/{card.goal}{card.rewards ? <Badge tone="gold">{t('custReward', { n: card.rewards })}</Badge> : null}</td>
                      <td className="num">{c.points}</td>
                      <td>{c.lastVisit ? `${ago(c.lastVisit, now, lang)}${c.lastBranch ? ` · ${branchName(c.lastBranch)}` : ''}` : '—'}</td>
                      <td>{c.allergies.length ? c.allergies.map(L).join(lang === 'ar' ? '، ' : ', ') : '—'}</td>
                      <td>{c.wallet && <Badge tone="info">{t('custWallet')}</Badge>}{c.marketing && <Badge tone="ok">SMS</Badge>}{c.blocked && <Badge tone="bad">{t('custBlocked')}</Badge>}</td>
                      <td><button className="btn sm" type="button" onClick={() => { void block(c) }}>{c.blocked ? t('custUnblock') : t('custBlock')}</button></td>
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
