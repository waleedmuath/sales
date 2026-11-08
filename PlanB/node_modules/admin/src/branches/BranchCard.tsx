import { Badge, Delta } from '../components/ui'
import { fmtDec } from '../lib/format'
import { useStore } from '../store/context'
import type { BranchState } from './context'
import { branchColor, branchName, modeKey, STATUS_KEY, statusTone } from './format'
import { estProfit, lowCoverage } from './compare'

/** One branch at a glance: whether it answers, its mode, and the period's headline numbers. Opens its page. */
export function BranchCard({ branch, index }: { branch: BranchState; index: number }) {
  const { t, money, now } = useStore()
  const s = branch.summary
  const cur = s?.current
  const live = s?.live
  const mode = live ? modeKey(live.mode) : null
  const stale = branch.status !== 'ok'
  const alerts = live ? live.outOfStock + live.lowStock : 0

  return (
    <a className={`br-card${stale ? ' stale' : ''}`} href={`#/branches/${branch.entry.id}`} style={{ '--c': branchColor(index) } as React.CSSProperties}>
      <header>
        <b>{branchName(branch)}</b>
        <Badge tone={statusTone(branch.status)}>{t(STATUS_KEY[branch.status])}</Badge>
      </header>

      {!cur ? (
        <p className="mute small">{branch.status === 'loading' ? t('brLoading') : t('brNoNumbers')}</p>
      ) : (
        <>
          <div className="br-rev">{money(cur.revenue)}</div>
          {s?.previous && <Delta cur={cur.revenue} prev={s.previous.revenue} />}
          <dl className="br-mini">
            <div><dt>{t('brOrders')}</dt><dd>{fmtDec(cur.orders)}</dd></div>
            <div><dt>{t('brAvgTicket')}</dt><dd>{money(cur.avgTicket)}</dd></div>
            <div><dt>{t('brProfit')}</dt><dd>{estProfit(cur) === null ? '—' : money(estProfit(cur)!)}{lowCoverage(cur) && <em title={t('brCoverage', { p: `${Math.round(cur.costCoverage * 100)}%` })}> *</em>}</dd></div>
          </dl>
          {live && (
            <footer>
              {mode && <Badge tone={live.mode === 'closed' ? 'mute' : live.mode === 'rush' ? 'warn' : 'info'}>{t(mode)}</Badge>}
              <span>{t('brOpenOrders')}: <b>{live.openOrders}</b></span>
              <span>{t('brOnShift')}: <b>{live.onShift}</b></span>
              {alerts > 0 && <Badge tone={live.outOfStock ? 'bad' : 'warn'}>{t('brStockAlerts', { n: alerts })}</Badge>}
            </footer>
          )}
          {stale && branch.at && <p className="mute small">{t('brLastSeen', { m: Math.max(1, Math.round((now - branch.at) / 60_000)) })}</p>}
        </>
      )}
    </a>
  )
}
