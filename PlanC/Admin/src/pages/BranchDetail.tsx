import { useMemo } from 'react'
import { change, estProfit, lowCoverage, METRICS, rankBy, sumTotals } from '../branches/compare'
import { useBranches } from '../branches/context'
import { branchName, dayLabels, hours, modeKey, STATUS_KEY, statusTone, useMetricText } from '../branches/format'
import { Columns, HBars, StackBar, type BarRow } from '../components/charts'
import { Icon } from '../components/Icon'
import { Badge, Card, DateFilter, Delta, Empty, Kpi, PageHead } from '../components/ui'
import { compact, fmtDate, fmtDec, fmtPct, fmtQty, hourLabel } from '../lib/format'
import { useStore } from '../store/context'
import '../branches/branches.css'

const METRIC_KEY = {
  revenue: 'brRevenue', orders: 'brOrders', avgTicket: 'brAvgTicket', profit: 'brProfit',
  margin: 'brMargin', wasteRate: 'brWasteRate', perLabor: 'brPerLabor', conversion: 'brConversion'
} as const

/** One branch in full: its period against the one before, today's flow, what sells, and where it stands among the others. */
export function BranchDetail({ id }: { id: string }) {
  const { t, lang, money, range, now } = useStore()
  const { branches, reporting } = useBranches()
  const text = useMetricText()
  const b = branches.find(x => x.entry.id === id)
  const s = b?.summary ?? null

  const standing = useMemo(() => {
    if (!s) return []
    const chain = sumTotals(reporting.map(x => x.summary!.current))
    return METRICS.map(mt => {
      const ranked = rankBy(reporting, mt, x => x.summary!.current)
      const mine = ranked.find(r => r.item.entry.id === id)
      const value = mt.of(s.current)
      return { mt, value, rank: mine?.rank ?? null, of: ranked.filter(r => r.value !== null).length, chain: mt.of(chain), prev: s.previous ? mt.of(s.previous) : null }
    })
  }, [s, reporting, id])

  if (!b) {
    return (
      <>
        <PageHead title={t('brTitle')} actions={<a className="btn" href="#/branches"><Icon name={lang === 'ar' ? 'right' : 'left'} size={16} />{t('brBack')}</a>} />
        <Card><Empty icon="store" text={t('brUnknown')} /></Card>
      </>
    )
  }

  const title = branchName(b)
  const back = <a className="btn" href="#/branches"><Icon name={lang === 'ar' ? 'right' : 'left'} size={16} />{t('brBack')}</a>

  if (!s) {
    return (
      <>
        <PageHead title={title} actions={back} />
        <Card><Empty icon="info" text={b.status === 'loading' ? t('brLoading') : t(STATUS_KEY[b.status])} /></Card>
      </>
    )
  }

  const cur = s.current
  const prev = s.previous
  const mode = modeKey(s.live.mode)
  const stale = b.status !== 'ok'
  const days = s.byDay.length
  const labels = dayLabels(range.from, days, lang)
  const top: BarRow[] = s.top.map(x => ({ key: x.id, label: lang === 'ar' ? x.ar : x.en, value: x.revenue, text: money(x.revenue), sub: `${x.qty}×` }))
  const firstHour = Math.max(0, s.byHour.findIndex(h => h.orders > 0))
  const lastHour = Math.max(firstHour, 23 - [...s.byHour].reverse().findIndex(h => h.orders > 0))
  const span = s.byHour.slice(firstHour, lastHour + 1)

  return (
    <>
      <PageHead
        title={title}
        sub={<>{mode && <Badge tone={s.live.mode === 'closed' ? 'mute' : s.live.mode === 'rush' ? 'warn' : 'info'}>{t(mode)}</Badge>} <Badge tone={statusTone(b.status)}>{t(STATUS_KEY[b.status])}</Badge></>}
        actions={back}
      />
      <DateFilter />

      {stale && <p className="br-warn" role="status"><Icon name="alert" size={16} />{t('brStaleNote', { m: b.at ? Math.max(1, Math.round((now - b.at) / 60_000)) : 0 })}</p>}

      {s.historyFrom > range.from && <p className="br-warn" role="status"><Icon name="info" size={16} />{t('brHistory1', { d: fmtDate(s.historyFrom, lang) })}</p>}

      <div className="grid g-hero">
        <div className="card hero br-hero">
          <div className="kpi-l">{t('brRevenue')}</div>
          <div className="hero-v">{money(cur.revenue)}</div>
          {prev ? <Delta cur={cur.revenue} prev={prev.revenue} /> : <span className="delta mute">{t('noPrev')}</span>}
        </div>
        <Kpi icon="orders" label={t('brOrders')} value={fmtDec(cur.orders)} sub={prev ? <Delta cur={cur.orders} prev={prev.orders} /> : undefined} />
        <Kpi icon="tag" label={t('brAvgTicket')} value={money(cur.avgTicket)} sub={prev ? <Delta cur={cur.avgTicket} prev={prev.avgTicket} /> : undefined} />
        <Kpi icon="trend" label={t('brProfit')} value={estProfit(cur) === null ? '—' : money(estProfit(cur)!)} sub={<span className="mute">{lowCoverage(cur) ? t('brCoverage', { p: `${Math.round(cur.costCoverage * 100)}%` }) : t('brMarginPct', { p: fmtPct(cur.revenue ? (estProfit(cur) ?? 0) / cur.revenue : 0) })}</span>} />
      </div>
      <div className="grid g4">
        <Kpi icon="alert" label={t('brWaste')} value={money(cur.wasteCost)} sub={prev ? <Delta cur={cur.wasteCost} prev={prev.wasteCost} goodUp={false} /> : undefined} />
        <Kpi icon="clock" label={t('brLabor')} value={`${hours(cur.laborMinutes)} ${t('brHourUnit')}`} sub={<span className="mute">{cur.laborMinutes ? t('brPerLaborLine', { v: money(cur.revenue / (cur.laborMinutes / 60)) }) : '—'}</span>} />
        <Kpi icon="globe" label={t('brVisitors')} value={cur.entered === null ? '—' : fmtDec(cur.entered)} sub={<span className="mute">{cur.conversion === null ? t('brNoCameras') : `${t('brConversion')}: ${fmtPct(cur.conversion)}`}</span>} />
        <Kpi icon="star" label={t('brMembers')} value={fmtDec(cur.members)} sub={<span className="mute">{t('brCancelled', { n: cur.cancelled })}</span>} />
      </div>

      <div className="grid g-main">
        <Card title={t('brDaily1')}>
          {days > 0 ? <Columns labels={labels} values={s.byDay.map(d => d.revenue)} valueLabel={t('brRevenue')} fmt={compact} height={210} /> : <Empty text={t('brNoNumbers')} />}
        </Card>
        <Card title={t('brLiveNow')}>
          <ul className="usage">
            <li><span>{t('brOpenOrders')}</span><b>{s.live.openOrders}</b></li>
            <li><span>{t('brOldestWait')}</span><b>{s.live.oldestOpenMin === null ? '—' : t('brMin', { n: s.live.oldestOpenMin })}</b></li>
            <li><span>{t('brOnShift')}</span><b>{s.live.onShift}</b></li>
            <li><span>{t('brSoldOut')}</span><b>{s.live.soldOut}</b></li>
            <li><span>{t('brStockValue')}</span><b>{money(s.live.stockValue)}</b></li>
            <li><span>{t('brCameras')}</span><b>{s.live.camerasOnline}</b></li>
          </ul>
        </Card>
      </div>

      <div className="grid g2">
        <Card title={t('brTopItems')}>{top.length ? <HBars rows={top} /> : <Empty text={t('brNoNumbers')} />}</Card>
        <Card title={t('brByHour')}>
          {span.some(h => h.orders > 0)
            ? <Columns labels={span.map((_, i) => hourLabel(firstHour + i))} values={span.map(h => h.revenue)} valueLabel={t('brRevenue')} fmt={compact} height={190} />
            : <Empty text={t('brNoNumbers')} />}
        </Card>
      </div>

      <div className="grid g2">
        <Card title={t('brPay')}>
          <StackBar segs={[
            { key: 'cash', label: t('cash'), value: cur.cash, color: 'var(--s3)', text: money(cur.cash) },
            { key: 'card', label: t('card'), value: cur.card, color: 'var(--s1)', text: money(cur.card) }
          ]} />
        </Card>
        <Card title={t('brStockAlertsTitle')}>
          {s.stockAlerts.length === 0 ? <Empty icon="check" text={t('brStockOk')} /> : (
            <ul className="alerts">
              {s.stockAlerts.map(a => (
                <li key={a.id}>
                  <div><b>{lang === 'ar' ? a.ar : a.en}</b><span className="mute small">{t('brMinLevel', { v: fmtQty(a.min, a.unit, lang) })}</span></div>
                  <Badge tone={a.level === 'out' ? 'bad' : 'warn'}>{a.level === 'out' ? t('brOut') : fmtQty(a.qty, a.unit, lang)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {reporting.length > 1 && b.status === 'ok' && (
        <Card title={t('brStanding')} pad={false}>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr><th>{t('brMetric')}</th><th className="num">{title}</th><th className="num">{t('brChainAvg')}</th><th className="num">{t('brRank')}</th><th className="num">{t('vsPrev')}</th></tr>
              </thead>
              <tbody>
                {standing.map(r => {
                  const ch = change(r.value, r.prev)
                  const good = ch === null ? null : (ch > 0) === r.mt.goodUp
                  return (
                    <tr key={r.mt.id}>
                      <td>{t(METRIC_KEY[r.mt.id])}</td>
                      <td className="num">{text(r.mt, r.value)}</td>
                      <td className="num mute">{text(r.mt, r.chain)}</td>
                      <td className={`num${r.rank === 1 ? ' br-best' : ''}`}>{r.rank === null ? '—' : t('brRankOf', { r: r.rank, n: r.of })}</td>
                      <td className={`num${good === null ? '' : good ? ' br-best' : ' br-worst'}`}>{ch === null ? '—' : `${ch > 0 ? '+' : ''}${(ch * 100).toFixed(1)}%`}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  )
}
