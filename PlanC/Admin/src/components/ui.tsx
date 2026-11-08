import type { ReactNode } from 'react'
import { fmtDate, fmtDateLong, fmtMonth } from '../lib/format'
import { DAY, isoDate, parseIso } from '../lib/time'
import { useStore } from '../store/context'
import type { Period } from '../types'
import { Icon, type IconName } from './Icon'

export function Card({ title, action, children, className = '', pad = true }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`card ${className}`}>
      {(title || action) && (
        <header className="card-h">
          <h3>{title}</h3>
          {action}
        </header>
      )}
      <div className={pad ? 'card-b' : ''}>{children}</div>
    </section>
  )
}

export function Badge({ tone = 'mute', children }: { tone?: 'ok' | 'warn' | 'bad' | 'info' | 'mute' | 'gold'; children: ReactNode }) {
  return <span className={`badge ${tone}`}>{children}</span>
}

/** Change against the previous period. `goodUp` says whether more is better (false for costs and waste). */
export function Delta({ cur, prev, goodUp = true }: { cur: number; prev: number; goodUp?: boolean }) {
  const { t } = useStore()
  if (!prev) return <span className="delta mute">{t('noPrev')}</span>
  const pct = (cur - prev) / Math.abs(prev)
  if (Math.abs(pct) < 0.0005) return <span className="delta mute">{t('noChange')}</span>
  const up = pct > 0
  const good = up === goodUp
  return (
    <span className={`delta ${good ? 'good' : 'bad'}`}>
      <Icon name={up ? 'up' : 'down'} size={13} />
      {Math.abs(pct * 100).toFixed(1)}%
      <em>{t('vsPrev')}</em>
    </span>
  )
}

export function Kpi({ label, value, sub, icon }: { label: string; value: ReactNode; sub?: ReactNode; icon?: IconName }) {
  return (
    <div className="kpi">
      <div className="kpi-l">{icon && <Icon name={icon} size={16} />}{label}</div>
      <div className="kpi-v">{value}</div>
      {sub && <div className="kpi-s">{sub}</div>}
    </div>
  )
}

export function Empty({ text, icon = 'info' }: { text: string; icon?: IconName }) {
  return <div className="empty"><Icon name={icon} size={22} /><span>{text}</span></div>
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="seg" role="tablist" aria-label={label}>
      {options.map(o => (
        <button key={o.id} type="button" role="tab" aria-selected={value === o.id} className={value === o.id ? 'on' : ''} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  )
}

export function PageHead({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-h">
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {actions && <div className="page-a">{actions}</div>}
    </div>
  )
}

/** The one filter row: period, navigation and, for custom, the two dates. Scopes everything below it. */
export function DateFilter({ extra }: { extra?: ReactNode }) {
  const { t, lang, period, setPeriod, shift, range, custom, setCustom, anchor, now } = useStore()
  const label = period === 'day' ? fmtDateLong(anchor, lang)
    : period === 'week' ? `${fmtDate(range.from, lang)} – ${fmtDate(range.to - DAY, lang)}`
      : period === 'month' ? fmtMonth(anchor, lang) : ''
  return (
    <div className="filters">
      <Seg<Period> value={period} onChange={setPeriod} label={t('period')} options={[
        { id: 'day', label: t('daily') }, { id: 'week', label: t('weekly') }, { id: 'month', label: t('monthly') }, { id: 'custom', label: t('custom') }
      ]} />
      {period !== 'custom' ? (
        <div className="stepper">
          <button className="icon-btn" type="button" onClick={() => shift(-1)} aria-label={t('prevPeriod')}><Icon name={lang === 'ar' ? 'right' : 'left'} /></button>
          <span>{label}</span>
          <button className="icon-btn" type="button" disabled={range.to > now} onClick={() => shift(1)} aria-label={t('nextPeriod')}><Icon name={lang === 'ar' ? 'left' : 'right'} /></button>
        </div>
      ) : (
        <div className="stepper dates">
          <input type="date" className="input" value={isoDate(custom.from)} max={isoDate(custom.to - DAY)} onChange={e => e.target.value && setCustom({ from: parseIso(e.target.value), to: custom.to })} aria-label={t('from')} />
          <span>→</span>
          <input type="date" className="input" value={isoDate(custom.to - DAY)} min={isoDate(custom.from)} max={isoDate(now)} onChange={e => e.target.value && setCustom({ from: custom.from, to: parseIso(e.target.value) + DAY })} aria-label={t('to')} />
        </div>
      )}
      {extra}
    </div>
  )
}
