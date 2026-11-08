import { useMemo } from 'react'
import { Columns, HBars, LineChart, Sparkline, type BarRow } from '../components/charts'
import { Icon } from '../components/Icon'
import { Card, Delta, Empty, Kpi, PageHead } from '../components/ui'
import { compact, dayName, dayNameShort, fmtDec, fmtPct, hourLabel } from '../lib/format'
import { DAY, addDays } from '../lib/time'
import { businessDay, itemRows, series, totals } from '../store/selectors'
import { useStore } from '../store/context'

export function Overview() {
  const { data, now, settings, t, lang, money, itemName } = useStore()

  const m = useMemo(() => {
    const day0 = businessDay(now, settings.openHour)
    const cut = Math.min(now, day0 + DAY)
    const live = data.orders.filter(o => !o.cancelled)
    const mine = live.filter(o => o.ts >= day0 && o.ts < cut)
    const lastWeek = live.filter(o => o.ts >= addDays(day0, -7) && o.ts < cut - 7 * DAY)
    const hours = Array.from({ length: 24 - settings.openHour }, (_, i) => settings.openHour + i)
    const today = { from: day0, to: day0 + DAY }
    const sales = series(mine, today, 'hour').slice(settings.openHour)
    const salesLW = series(live.filter(o => o.ts >= addDays(day0, -7) && o.ts < addDays(day0, -6)), today, 'hour').slice(settings.openHour)
    const cnt = series(mine, today, 'hour', () => 1)
    // typical orders for each hour: the same weekday over the last 4 weeks
    const typical = new Array<number>(24).fill(0)
    for (let w = 1; w <= 4; w++) {
      const from = addDays(day0, -7 * w)
      series(live.filter(o => o.ts >= from && o.ts < from + DAY), { from, to: from + DAY }, 'hour', () => 1).forEach((v, h) => { typical[h] += v / 4 })
    }
    const week = Array.from({ length: 7 }, (_, i) => {
      const d = addDays(day0, i - 6)
      return totals(live.filter(o => o.ts >= d && o.ts < addDays(d, 1))).revenue
    })
    return { day0, mine, hours, sales, salesLW, cnt, typical, week, tot: totals(mine), totLW: totals(lastWeek) }
  }, [data.orders, now, settings.openHour])

  const top = useMemo(() => itemRows(m.mine).slice(0, 6), [m.mine])
  const hourNow = new Date(now).getHours()
  const open = hourNow >= settings.openHour && hourNow < settings.closeHour && m.day0 + DAY > now
  const pace = open ? (m.cnt[hourNow] / (new Date(now).getMinutes() + 1)) * 60 : 0
  const quiet = open && pace < settings.idleOrders
  const nextPeak = (() => {
    let best = -1, bh = -1
    for (let h = hourNow + 1; h < settings.closeHour; h++) if (m.typical[h] > best) { best = m.typical[h]; bh = h }
    return bh >= 0 ? { h: bh, v: best } : null
  })()

  const bars: BarRow[] = top.map(r => ({ key: r.id, label: itemName(r.id), value: r.revenue, text: money(r.revenue), sub: `${r.qty}×` }))
  const weekLabels = Array.from({ length: 7 }, (_, i) => dayNameShort(new Date(addDays(m.day0, i - 6)).getDay(), lang))

  return (
    <>
      <PageHead title={t('navOverview')} sub={`${dayName(new Date(m.day0).getDay(), lang)} · ${t('businessDay')}`} />

      <div className="grid g-hero">
        <div className="card hero">
          <div className="kpi-l">{t('revenueToday')}</div>
          <div className="hero-v">{money(m.tot.revenue)}</div>
          <Delta cur={m.tot.revenue} prev={m.totLW.revenue} />
          <div className="hero-s"><Sparkline values={m.week} /><span>{t('last7days')}</span></div>
        </div>
        <Kpi icon="orders" label={t('orders')} value={fmtDec(m.tot.orders)} sub={<Delta cur={m.tot.orders} prev={m.totLW.orders} />} />
        <Kpi icon="tag" label={t('avgTicket')} value={money(m.tot.avgTicket)} sub={<Delta cur={m.tot.avgTicket} prev={m.totLW.avgTicket} />} />
        <Kpi icon="trend" label={t('grossProfit')} value={money(m.tot.profit)} sub={<span className="mute">{t('marginPct', { p: fmtPct(m.tot.margin) })}</span>} />
      </div>

      <div className="grid g-main">
        <Card title={t('salesByHour')} action={<span className="mute small">{t('todayVsLastWeek')}</span>}>
          <LineChart
            labels={m.hours.map(hourLabel)}
            series={[
              { key: 'today', label: t('today'), color: 'var(--gold)', values: m.sales.slice(0, open ? hourNow - settings.openHour + 1 : undefined) },
              { key: 'lw', label: t('sameDayLastWeek'), color: 'var(--ink-3)', values: m.salesLW }
            ]}
            fmt={compact}
          />
          <div className="legend-inline"><span><i style={{ background: 'var(--gold)' }} />{t('today')}</span><span><i style={{ background: 'var(--ink-3)' }} />{t('sameDayLastWeek')}</span></div>
        </Card>

        <Card title={t('rightNow')}>
          <div className="now">
            <div className={`now-pill ${open ? (quiet ? 'quiet' : 'busy') : 'closed'}`}>
              <Icon name="clock" size={16} />
              {open ? t(quiet ? 'quietNow' : 'busyNow') : t('closedNow')}
            </div>
            {open && <p>{t('paceLine', { n: fmtDec(pace), typ: fmtDec(m.typical[hourNow]) })}</p>}
            {nextPeak && <p className="mute">{t('nextPeak', { h: hourLabel(nextPeak.h), n: fmtDec(nextPeak.v) })}</p>}
          </div>
        </Card>
      </div>

      <div className="grid g2">
        <Card title={t('topToday')}>{top.length ? <HBars rows={bars} /> : <Empty text={t('noSales')} />}</Card>
        <Card title={t('last7days')}>
          <Columns labels={weekLabels} values={m.week} valueLabel={t('revenue')} fmt={compact} height={190} />
        </Card>
      </div>
    </>
  )
}
