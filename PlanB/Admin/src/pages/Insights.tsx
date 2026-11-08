import { useMemo, useState } from 'react'
import { Heatmap } from '../components/charts'
import { Badge, Card, Kpi, PageHead, Seg } from '../components/ui'
import { dayName, dayNameShort, fmtDec, hourLabel } from '../lib/format'
import { addDays, startOfDay } from '../lib/time'
import { heatmap, ordersIn } from '../store/selectors'
import { useStore } from '../store/context'

/** Idle hours: when the café goes quiet, and what to try in those slots. */
export function Insights() {
  const { t, lang, data, now, settings } = useStore()
  const [days, setDays] = useState<14 | 28 | 90>(28)
  const [showIdle, setShowIdle] = useState(true)

  const range = useMemo(() => ({ from: addDays(startOfDay(now), -days), to: startOfDay(now) }), [now, days])
  const orders = useMemo(() => ordersIn(data.orders, range), [data.orders, range])
  const { grid } = useMemo(() => heatmap(orders, range), [orders, range])

  const hours = useMemo(() => Array.from({ length: settings.closeHour - settings.openHour }, (_, i) => settings.openHour + i), [settings.openHour, settings.closeHour])
  const dayOrder = [6, 0, 1, 2, 3, 4, 5] // Saturday first
  const rows = Array.from({ length: 7 }, (_, d) => dayName(d, lang))

  const hourAvg = hours.map(h => grid.reduce((s, row) => s + row[h], 0) / 7)
  const slots = useMemo(() => hours.flatMap(h => grid.map((row, d) => ({ d, h, v: row[h] }))), [grid, hours])
  const idle = slots.filter(s => s.v < settings.idleOrders).sort((a, b) => a.v - b.v)

  const suggestion = (h: number, d: number): string => {
    if (h >= settings.closeHour - 1) return t('tipLate')
    if (h >= 14 && h < 16) return t('tipAfternoon')
    if (h >= 11 && h < 14) return t('tipLunch')
    if (h < 9) return [5, 6].includes(d) ? t('tipLateOpen') : t('tipMorning')
    return t('tipGeneric')
  }

  return (
    <>
      <PageHead title={t('navInsights')} sub={t('insightsSub')} actions={
        <Seg value={String(days) as '14' | '28' | '90'} onChange={v => setDays(Number(v) as 14 | 28 | 90)} options={[{ id: '14', label: t('lastNDays', { n: 14 }) }, { id: '28', label: t('lastNDays', { n: 28 }) }, { id: '90', label: t('lastNDays', { n: 90 }) }]} />
      } />

      <div className="grid g3">
        <Kpi icon="zap" label={t('busiestHour')} value={hourLabel(hours[hourAvg.indexOf(Math.max(...hourAvg))])} sub={<span className="mute">{t('avgPerHour', { n: fmtDec(Math.max(...hourAvg)) })}</span>} />
        <Kpi icon="clock" label={t('quietestHour')} value={hourLabel(hours[hourAvg.indexOf(Math.min(...hourAvg))])} sub={<span className="mute">{t('avgPerHour', { n: fmtDec(Math.min(...hourAvg)) })}</span>} />
        <Kpi icon="alert" label={t('idleSlots')} value={fmtDec(idle.length)} sub={<span className="mute">{t('ofSlots', { n: slots.length })}</span>} />
      </div>

      <Card title={t('heatTitle')} action={
        <label className="check"><input type="checkbox" checked={showIdle} onChange={e => setShowIdle(e.target.checked)} />{t('markIdle', { n: settings.idleOrders })}</label>
      }>
        <Heatmap grid={grid} rows={rows} order={dayOrder} hours={hours} cols={hours.map(h => String(h).padStart(2, '0'))} unit={t('ordersPerHour')} idleBelow={settings.idleOrders} showIdle={showIdle} />
        <p className="mute small">{t('heatNote')}</p>
      </Card>

      <Card title={t('quietestSlots')}>
        {idle.length ? (
          <ul className="alerts">
            {idle.slice(0, 6).map(s => (
              <li key={`${s.d}-${s.h}`}>
                <div>
                  <b>{dayNameShort(s.d, lang)} · <span dir="ltr">{hourLabel(s.h)}–{hourLabel(s.h + 1)}</span></b>
                  <span className="mute small">{suggestion(s.h, s.d)}</span>
                </div>
                <Badge tone="warn">{t('nPerHour', { n: fmtDec(s.v) })}</Badge>
              </li>
            ))}
          </ul>
        ) : <p className="mute">{t('noIdle')}</p>}
      </Card>
    </>
  )
}
