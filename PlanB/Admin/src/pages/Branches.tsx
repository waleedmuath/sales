import { useMemo, useState } from 'react'
import { BranchCard } from '../branches/BranchCard'
import { change, estProfit, lowCoverage, METRICS, metricOf, rankBy, sumTotals, type MetricId } from '../branches/compare'
import { useBranches } from '../branches/context'
import { branchColor, branchName, dayLabels, hours, STATUS_KEY, useMetricText } from '../branches/format'
import { ManageBranches } from '../branches/ManageBranches'
import { HBars, LineChart, StackBar, type BarRow, type Seg as StackSeg } from '../components/charts'
import { Icon } from '../components/Icon'
import { Badge, Card, DateFilter, Delta, Empty, Kpi, PageHead, Seg } from '../components/ui'
import { compact, fmtDate, fmtDec, fmtPct } from '../lib/format'
import { addDays } from '../lib/time'
import { useStore } from '../store/context'
import '../branches/branches.css'

const METRIC_KEY = {
  revenue: 'brRevenue', orders: 'brOrders', avgTicket: 'brAvgTicket', profit: 'brProfit',
  margin: 'brMargin', wasteRate: 'brWasteRate', perLabor: 'brPerLabor', conversion: 'brConversion'
} as const

/**
 * The owner's first page: every branch on its own, all of them added up, and the branches set against
 * each other. The numbers come from the branches themselves; this page only adds them up and ranks them.
 */
export function Branches() {
  const { t, lang, money, range, now } = useStore()
  const { branches, reporting } = useBranches()
  const text = useMetricText()
  const [metric, setMetric] = useState<MetricId>('revenue')
  const [adding, setAdding] = useState(false)

  const m = useMemo(() => {
    const cur = sumTotals(reporting.map(b => b.summary!.current))
    // the change is worked out over the branches that have a previous period, so both sides cover the same branches
    const both = reporting.filter(b => b.summary!.previous)
    const curP = sumTotals(both.map(b => b.summary!.current))
    const prevP = sumTotals(both.map(b => b.summary!.previous!))
    return { cur, curP, prevP, hasPrev: both.length > 0 }
  }, [reporting])

  const index = (id: string) => branches.findIndex(b => b.entry.id === id)
  const down = branches.filter(b => b.status !== 'ok')
  // a branch that no longer holds every order of the period adds up to less than it really sold
  const short = reporting.filter(b => b.summary!.historyFrom > range.from)

  const chosen = metricOf(metric)
  const ranked = useMemo(() => rankBy(reporting, chosen, b => b.summary!.current), [reporting, chosen])
  const bars: BarRow[] = ranked.map(r => {
    const prev = r.item.summary!.previous
    const ch = prev ? change(r.value, chosen.of(prev)) : null
    return {
      key: r.item.entry.id,
      label: branchName(r.item),
      value: Math.max(0, r.value ?? 0),
      text: text(chosen, r.value),
      sub: ch === null ? undefined : `${ch > 0 ? '+' : ''}${(ch * 100).toFixed(1)}%`,
      color: branchColor(index(r.item.entry.id))
    }
  })

  const shares: StackSeg[] = reporting.map(b => ({
    key: b.entry.id, label: branchName(b), value: b.summary!.current.revenue, color: branchColor(index(b.entry.id)), text: money(b.summary!.current.revenue)
  }))

  const days = Math.max(0, ...reporting.map(b => b.summary!.byDay.length))
  const labels = dayLabels(range.from, days, lang)
  // days that have not started have nothing to show, so the lines stop at today instead of falling to zero
  const started = Array.from({ length: days }, (_, i) => addDays(range.from, i)).filter(d => d <= now).length
  const lines = reporting.map(b => ({
    key: b.entry.id, label: branchName(b), color: branchColor(index(b.entry.id)),
    values: Array.from({ length: started }, (_, i) => b.summary!.byDay[i]?.revenue ?? 0)
  }))

  const ranks = useMemo(() => Object.fromEntries(METRICS.map(mt => [mt.id, rankBy(reporting, mt, b => b.summary!.current)])), [reporting])
  const rankOf = (mt: MetricId, id: string) => ranks[mt].find(r => r.item.entry.id === id)?.rank ?? null
  const best = (mt: MetricId, id: string) => reporting.length > 1 && rankOf(mt, id) === 1
  const worst = (mt: MetricId, id: string) => {
    const r = ranks[mt]
    const last = [...r].reverse().find(x => x.rank !== null)?.rank
    return reporting.length > 2 && last !== undefined && last !== 1 && rankOf(mt, id) === last
  }

  return (
    <>
      <PageHead
        title={t('brTitle')}
        sub={t('brSub', { n: branches.length, ok: reporting.length })}
        actions={<button className="btn" type="button" onClick={() => setAdding(true)}><Icon name="plus" size={16} />{t('brAdd')}</button>}
      />
      <DateFilter />

      {down.length > 0 && branches.length > 0 && !down.every(b => b.status === 'loading') && (
        <p className="br-warn" role="status"><Icon name="alert" size={16} />{t('brPartial', { ok: reporting.length, n: branches.length, names: down.filter(b => b.status !== 'loading').map(b => `${branchName(b)} (${t(STATUS_KEY[b.status])})`).join('، ') })}</p>
      )}

      {short.length > 0 && (
        <p className="br-warn" role="status"><Icon name="info" size={16} />{t('brHistory', { names: short.map(branchName).join('، '), d: fmtDate(Math.max(...short.map(b => b.summary!.historyFrom)), lang) })}</p>
      )}

      {branches.length === 0 && <Card><Empty icon="store" text={t('brNone')} /></Card>}

      {reporting.length > 0 && (
        <>
          <h2 className="br-h">{t('brTotals')}</h2>
          <div className="grid g-hero">
            <div className="card hero br-hero">
              <div className="kpi-l">{t('brRevenue')}</div>
              <div className="hero-v">{money(m.cur.revenue)}</div>
              {m.hasPrev ? <Delta cur={m.curP.revenue} prev={m.prevP.revenue} /> : <span className="delta mute">{t('noPrev')}</span>}
              <div className="hero-s"><span>{t('brBranchesCount', { n: reporting.length })}</span></div>
            </div>
            <Kpi icon="orders" label={t('brOrders')} value={fmtDec(m.cur.orders)} sub={m.hasPrev ? <Delta cur={m.curP.orders} prev={m.prevP.orders} /> : undefined} />
            <Kpi icon="tag" label={t('brAvgTicket')} value={money(m.cur.avgTicket)} sub={m.hasPrev ? <Delta cur={m.curP.avgTicket} prev={m.prevP.avgTicket} /> : undefined} />
            <Kpi icon="trend" label={t('brProfit')} value={estProfit(m.cur) === null ? '—' : money(estProfit(m.cur)!)} sub={<span className="mute">{lowCoverage(m.cur) ? t('brCoverage', { p: `${Math.round(m.cur.costCoverage * 100)}%` }) : t('brMarginPct', { p: fmtPct(m.cur.revenue ? (estProfit(m.cur) ?? 0) / m.cur.revenue : 0) })}</span>} />
          </div>
          <div className="grid g4">
            <Kpi icon="alert" label={t('brWaste')} value={money(m.cur.wasteCost)} sub={m.hasPrev ? <Delta cur={m.curP.wasteCost} prev={m.prevP.wasteCost} goodUp={false} /> : undefined} />
            <Kpi icon="clock" label={t('brLabor')} value={`${hours(m.cur.laborMinutes)} ${t('brHourUnit')}`} sub={<span className="mute">{m.cur.laborMinutes ? t('brPerLaborLine', { v: money(m.cur.revenue / (m.cur.laborMinutes / 60)) }) : '—'}</span>} />
            <Kpi icon="globe" label={t('brVisitors')} value={m.cur.entered === null ? '—' : fmtDec(m.cur.entered)} sub={<span className="mute">{m.cur.conversion === null ? t('brNoCameras') : `${t('brConversion')}: ${fmtPct(m.cur.conversion)}`}</span>} />
            <Kpi icon="box" label={t('brStock')} value={fmtDec(reporting.reduce((s, b) => s + b.summary!.live.outOfStock + b.summary!.live.lowStock, 0))} sub={<span className="mute">{t('brStockLine', { n: reporting.reduce((s, b) => s + b.summary!.live.outOfStock, 0) })}</span>} />
          </div>
        </>
      )}

      {branches.length > 0 && (
        <>
          <h2 className="br-h">{t('brEach')}</h2>
          <div className="grid g3 br-cards">
            {branches.map((b, i) => <BranchCard key={b.entry.id} branch={b} index={i} />)}
          </div>
        </>
      )}

      {reporting.length > 1 && (
        <>
          <h2 className="br-h">{t('brCompare')}</h2>
          <div className="grid g-main">
            <Card title={t('brRanking')} action={
              <Seg<MetricId> value={metric} onChange={setMetric} label={t('brCompare')} options={METRICS.map(mt => ({ id: mt.id, label: t(METRIC_KEY[mt.id]) }))} />
            }>
              <HBars rows={bars} />
              {chosen.id === 'wasteRate' && <p className="mute small">{t('brLowerBetter')}</p>}
              {chosen.id === 'profit' || chosen.id === 'margin' ? (reporting.some(b => lowCoverage(b.summary!.current)) && <p className="mute small">{t('brCoverageNote')}</p>) : null}
            </Card>
            <Card title={t('brShare')}>
              <StackBar segs={shares} />
            </Card>
          </div>

          <Card title={t('brDaily')}>
            <LineChart labels={labels} series={lines} fmt={compact} area={false} />
            <ul className="legend-inline br-legend">
              {lines.map(l => <li key={l.key}><i style={{ background: l.color }} />{l.label}</li>)}
            </ul>
          </Card>

          <Card title={t('brTable')} pad={false}>
            <div className="tbl-wrap">
              <table className="tbl br-tbl">
                <thead>
                  <tr>
                    <th>{t('brBranch')}</th>
                    {METRICS.map(mt => <th key={mt.id} className="num">{t(METRIC_KEY[mt.id])}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {reporting.map(b => (
                    <tr key={b.entry.id}>
                      <td><a href={`#/branches/${b.entry.id}`}><i className="br-dot" style={{ background: branchColor(index(b.entry.id)) }} />{branchName(b)}</a></td>
                      {METRICS.map(mt => (
                        <td key={mt.id} className={`num${best(mt.id, b.entry.id) ? ' br-best' : worst(mt.id, b.entry.id) ? ' br-worst' : ''}`}>
                          {text(mt, mt.of(b.summary!.current))}
                          {(mt.id === 'profit' || mt.id === 'margin') && lowCoverage(b.summary!.current) ? <em title={t('brCoverage', { p: `${Math.round(b.summary!.current.costCoverage * 100)}%` })}> *</em> : null}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td><b>{t('brTotals')}</b></td>
                    {METRICS.map(mt => <td key={mt.id} className="num"><b>{text(mt, mt.of(m.cur))}</b></td>)}
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>
          <p className="mute small"><Badge tone="ok">{t('brBest')}</Badge> <Badge tone="warn">{t('brWorst')}</Badge> {t('brTableNote')}</p>
        </>
      )}

      <ManageBranches open={adding} onOpen={setAdding} />
    </>
  )
}
