import { useMemo, useState } from 'react'
import { HBars, LineChart, StackBar } from '../components/charts'
import { Icon } from '../components/Icon'
import { Card, DateFilter, Delta, Kpi, PageHead, Seg } from '../components/ui'
import { PairsCard } from '../components/PairsCard'
import { MENU } from '../data/menu'
import { compact, csv, download, fmtDec, fmtPct, fmtQty, hourLabel } from '../lib/format'
import { DAY, addDays, bucketFor, daysIn, isoDate, startOfDay } from '../lib/time'
import { categoryRevenue, consumption, itemRows, ordersIn, purchaseSpend, series, totals, wasteCost } from '../store/selectors'
import { useStore } from '../store/context'

const CAT_COLOR = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)']

export function Reports() {
  const { t, lang, data, now, range, prev, prevFull, money, name, itemName, ingName } = useStore()
  const [tab, setTab] = useState<'sales' | 'items' | 'resources'>('sales')

  const cur = useMemo(() => ordersIn(data.orders, range), [data.orders, range])
  const before = useMemo(() => ordersIn(data.orders, prev), [data.orders, prev])
  const tot = totals(cur), totP = totals(before)
  const spend = purchaseSpend(data, range), spendP = purchaseSpend(data, prev)
  const waste = wasteCost(data, range), wasteP = wasteCost(data, prev)
  const by = bucketFor(range)

  const rows = useMemo(() => itemRows(cur), [cur])
  const catRev = categoryRevenue(rows)
  const ing = useMemo(() => consumption(data, range).sort((a, b) => b.useCost - a.useCost), [data, range])
  const bySupplier = useMemo(() => {
    const m = new Map<string, number>()
    for (const p of data.purchases) if (p.ts >= range.from && p.ts < range.to) for (const l of p.lines) m.set(l.ing, (m.get(l.ing) || 0) + l.qty * l.unitCost)
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [data.purchases, range])

  const n = by === 'hour' ? 24 : daysIn(range)
  const labels = by === 'hour'
    ? Array.from({ length: 24 }, (_, h) => hourLabel(h))
    : Array.from({ length: n }, (_, i) => { const d = new Date(addDays(startOfDay(range.from), i)); return `${d.getDate()}/${d.getMonth() + 1}` })
  // stop the current line at "now" instead of dropping to zero for days and hours that have not happened
  const elapsed = by === 'hour'
    ? (now >= range.from && now < range.to ? new Date(now).getHours() + 1 : n)
    : Math.min(n, Math.floor((startOfDay(now) - startOfDay(range.from)) / DAY) + 1)
  const curS = series(cur, range, by).slice(0, Math.max(0, elapsed))
  const prevS = series(ordersIn(data.orders, prevFull), prevFull, by).slice(0, n)

  const rangeTag = `${isoDate(range.from)}_${isoDate(range.to - DAY)}`
  const exportItems = () => download(`sales-by-item_${rangeTag}.csv`, csv([
    ['Item', 'Qty', 'Revenue', 'Cost', 'Profit', 'Margin'],
    ...rows.map(r => [itemName(r.id), r.qty, r.revenue.toFixed(2), r.cost.toFixed(2), (r.revenue - r.cost).toFixed(2), r.revenue ? ((r.revenue - r.cost) / r.revenue).toFixed(3) : 0])
  ]))
  const exportIng = () => download(`consumption_${rangeTag}.csv`, csv([
    ['Ingredient', 'Unit', 'Used', 'Wasted', 'Purchased', 'Count adjustments', 'Cost of use'],
    ...ing.map(r => [ingName(r.id), data.ing[r.id].unit, r.used.toFixed(1), r.waste, r.purchased, r.counted, r.useCost.toFixed(2)])
  ]))
  const exportOrders = () => download(`orders_${rangeTag}.csv`, csv([
    ['No', 'Date', 'Table', 'Takeaway', 'Items', 'Total', 'Cost', 'Payment'],
    ...cur.map(o => [o.no, `${isoDate(o.ts)} ${new Date(o.ts).toTimeString().slice(0, 5)}`, o.table, o.takeaway ? 'yes' : 'no', o.lines.map(l => `${l.qty}x ${itemName(l.id)}`).join(' | '), o.total.toFixed(2), o.cogs.toFixed(2), o.pay])
  ]))

  return (
    <>
      <PageHead
        title={t('navReports')}
        sub={t('reportsSub')}
        actions={<>
          <button className="btn" type="button" onClick={tab === 'resources' ? exportIng : tab === 'items' ? exportItems : exportOrders}><Icon name="download" size={16} />CSV</button>
          <button className="btn" type="button" onClick={() => window.print()}><Icon name="printer" size={16} />{t('print')}</button>
        </>}
      />
      <DateFilter />

      <div className="grid g4">
        <Kpi label={t('revenue')} value={money(tot.revenue)} sub={<Delta cur={tot.revenue} prev={totP.revenue} />} />
        <Kpi label={t('orders')} value={fmtDec(tot.orders)} sub={<Delta cur={tot.orders} prev={totP.orders} />} />
        <Kpi label={t('avgTicket')} value={money(tot.avgTicket)} sub={<Delta cur={tot.avgTicket} prev={totP.avgTicket} />} />
        <Kpi label={t('grossProfit')} value={money(tot.profit)} sub={<Delta cur={tot.profit} prev={totP.profit} />} />
      </div>

      <Seg value={tab} onChange={setTab} options={[{ id: 'sales', label: t('tabSales') }, { id: 'items', label: t('tabItems') }, { id: 'resources', label: t('tabResources') }]} />

      {tab === 'sales' && (
        <>
          <Card title={t('salesTrend')} action={<span className="mute small">{by === 'hour' ? t('byHour') : t('byDay')}</span>}>
            <LineChart labels={labels} fmt={compact} series={[
              { key: 'cur', label: t('thisPeriod'), color: 'var(--gold)', values: curS },
              { key: 'prev', label: t('prevPeriod'), color: 'var(--ink-3)', values: prevS }
            ]} />
            <div className="legend-inline"><span><i style={{ background: 'var(--gold)' }} />{t('thisPeriod')}</span><span><i style={{ background: 'var(--ink-3)' }} />{t('prevPeriod')}</span></div>
          </Card>
          <Card title={t('salesByCategory')}>
            <StackBar segs={MENU.map((c, i) => ({ key: c.id, label: name(c), value: catRev[c.id] || 0, color: CAT_COLOR[i], text: money(catRev[c.id] || 0) }))} />
          </Card>
        </>
      )}

      {tab === 'items' && (
        <>
        <Card title={t('allItems')} pad={false}>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>{t('item')}</th><th className="num">{t('qty')}</th><th className="num">{t('revenue')}</th><th className="num">{t('cost')}</th><th className="num">{t('grossProfit')}</th><th className="num">{t('margin')}</th></tr></thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.id}>
                    <td><b>{itemName(r.id)}</b></td><td className="num">{fmtDec(r.qty)}</td><td className="num">{money(r.revenue)}</td>
                    <td className="num">{money(r.cost)}</td><td className="num">{money(r.revenue - r.cost)}</td><td className="num">{fmtPct(r.revenue ? (r.revenue - r.cost) / r.revenue : 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <PairsCard />
        </>
      )}

      {tab === 'resources' && (
        <>
          <div className="grid g3">
            <Kpi label={t('cogs')} value={money(tot.cogs)} sub={<Delta cur={tot.cogs} prev={totP.cogs} goodUp={false} />} />
            <Kpi label={t('purchases')} value={money(spend)} sub={<Delta cur={spend} prev={spendP} goodUp={false} />} />
            <Kpi label={t('wasteCost')} value={money(waste)} sub={<Delta cur={waste} prev={wasteP} goodUp={false} />} />
          </div>
          <div className="grid g2">
            <Card title={t('spendByIngredient')}>
              <HBars rows={bySupplier.map(([id, v]) => ({ key: id, label: ingName(id), value: v, text: money(v) }))} />
            </Card>
            <Card title={t('resourceUse')} pad={false} action={<span className="mute small">{t('resourceUseHint')}</span>}>
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead><tr><th>{t('ingredient')}</th><th className="num">{t('used')}</th><th className="num">{t('wasted')}</th><th className="num">{t('purchased')}</th><th className="num">{t('costOfUse')}</th></tr></thead>
                  <tbody>
                    {ing.map(r => {
                      const u = data.ing[r.id].unit
                      return (
                        <tr key={r.id}>
                          <td><b>{ingName(r.id)}</b></td>
                          <td className="num">{fmtQty(r.used, u, lang)}</td>
                          <td className="num">{r.waste ? fmtQty(r.waste, u, lang) : '—'}</td>
                          <td className="num">{r.purchased ? fmtQty(r.purchased, u, lang) : '—'}</td>
                          <td className="num">{money(r.useCost)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        </>
      )}
    </>
  )
}
