import { useState } from 'react'
import { itemName } from '../../data/menu/menu'
import type { Report, ReportPeriod } from '@shared/reports/logic.ts'
import { fmtMoney } from '../../shared/money'
import { usePrefs, useT } from '../../shared/prefs-context'
import { usePolled } from '../../shared/usePolled'
import { Page } from '../Page'
import { S } from '../strings'

const PERIODS: ReportPeriod[] = ['today', 'week', 'month']
const hm = (min: number) => `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`

/** The branch in a few numbers for today, the week or the month. The owner's Admin reads the same numbers for every branch. */
export function Reports() {
  const t = useT(S)
  const { lang } = usePrefs()
  const [period, setPeriod] = useState<ReportPeriod>('today')
  const { data: r, online } = usePolled<Report & { period: ReportPeriod }>(`api/report?period=${period}`, 8000, true)
  // a report for another period may still be on screen for a moment after switching
  const fresh = r && r.period === period ? r : null
  const peak = fresh ? Math.max(1, ...fresh.byHour.map(h => h.orders)) : 1

  return (
    <Page title={t('repTitle')} online={r ? online : undefined}>
      <div className="seg mg-seg" role="tablist">
        {PERIODS.map(p => <button key={p} type="button" role="tab" aria-selected={period === p} className={period === p ? 'on' : ''} onClick={() => setPeriod(p)}>{t(p)}</button>)}
      </div>

      {!fresh ? <p className="mute">…</p> : (
        <>
          <section className="mg-stats">
            <div className="mg-stat"><span>{t('revenue')}</span><b>{fmtMoney(fresh.revenue)}</b><small>{t('cancelled', { n: fresh.cancelled })}</small></div>
            <div className="mg-stat"><span>{t('orders')}</span><b>{fresh.orders}</b><small>{t('avg')}: {fmtMoney(fresh.avgTicket)}</small></div>
            <div className="mg-stat ok"><span>{t('profit')}</span><b>{fmtMoney(fresh.profit)}</b><small>{t('cogs')}: {fmtMoney(fresh.cogs)}</small></div>
            <div className="mg-stat warn"><span>{t('wasteCost')}</span><b>{fmtMoney(fresh.wasteCost)}</b><small>{fresh.wasteCount}</small></div>
            <div className="mg-stat"><span>{t('labor')}</span><b>{hm(fresh.laborMinutes)}</b></div>
            <div className="mg-stat"><span>{t('entered')}</span><b>{fresh.entered ?? '—'}</b><small>{fresh.conversion === null ? '' : `${t('conversion')}: ${Math.round(fresh.conversion * 100)}%`}</small></div>
            <div className="mg-stat"><span>{t('members')}</span><b>{fresh.members}</b></div>
            <div className="mg-stat"><span>{t('cash')} / {t('card')}</span><b className="mg-small">{fmtMoney(fresh.byPay.cash)} / {fmtMoney(fresh.byPay.card)}</b></div>
          </section>

          <div className="mg-two">
            <section className="mg-card">
              <h2>{t('hours')}</h2>
              <div className="mg-hours" role="img" aria-label={t('hours')}>
                {fresh.byHour.map((h, i) => (
                  <i key={i} title={`${i}:00 · ${h.orders}`} style={{ height: `${(h.orders / peak) * 100}%` }} className={h.orders ? 'on' : ''} />
                ))}
              </div>
              <div className="mg-hours-axis" aria-hidden="true"><span>0</span><span>6</span><span>12</span><span>18</span><span>23</span></div>
            </section>
            <section className="mg-card">
              <h2>{t('top')}</h2>
              {fresh.top.length === 0 ? <p className="mute">{t('none')}</p> : (
                <ol className="mg-top">
                  {fresh.top.map(x => <li key={x.id}><span>{itemName(x.id, lang)}</span><b>{x.qty}</b><em>{fmtMoney(x.revenue)}</em></li>)}
                </ol>
              )}
            </section>
          </div>
          <p className="mg-note">{t('repNote')}</p>
        </>
      )}
    </Page>
  )
}
