import { useState } from 'react'
import { CAMERA_FRESH_MS } from '@shared/cameras/types.ts'
import { PlanArt, TABLE_AT } from '../../shared/plan/PlanArt'
import { ModeBadge } from '../../shared/ModeBadge'
import { PrefsButtons } from '../../shared/PrefsButtons'
import { useT } from '../../shared/prefs-context'
import { useNow } from '../../shared/useNow'
import { S } from './strings'
import { useFloor, type FloorTable } from './useFloor'
import './floor.css'

const person = (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" />
  </svg>
)

/**
 * The whole café at once: the plan with every table's state, the number of people the cameras count
 * there, who is sitting there (from the order and the loyalty card, never from a face),
 * what is waiting to be paid, and the day's door and order numbers.
 */
export function Floor() {
  const t = useT(S)
  const { tables, stats, mode, online, loaded, serverNow, cameras } = useFloor()
  const tick = useNow(5000)
  const [sel, setSel] = useState<string | null>(null)
  const selected = tables.find(x => x.table === sel) ?? null
  const gone = (ts: number) => `${Math.max(0, Math.round((serverNow + (tick - Date.now()) - ts) / 1000))}s`

  return (
    <div className="fl">
      <header className="top">
        <a className="back" href="#/dashboard">{t('home')}</a>
        <h1 className="top-title">{t('title')}</h1>
        <ModeBadge mode={mode} />
        <div className="top-a">
          {loaded && <span className={`pill${online ? ' on' : ''}`}><i />{online ? t('online') : t('offline')}</span>}
          <PrefsButtons />
        </div>
      </header>

      <main className="fl-body">
        {stats.camerasTotal === 0
          ? <p className="fl-note" role="status">{t('noCams')}</p>
          : <p className="fl-note ok" role="status">{t('cams', { n: stats.camerasOnline })}</p>}

        <section className="fl-stats" aria-label="stats">
          <Stat label={t('entered')} value={stats.entered ?? '—'} sub={stats.entered === null ? t('noDoor') : undefined} />
          <Stat label={t('inside')} value={stats.inside ?? '—'} />
          <Stat label={t('orders')} value={stats.orders} />
          <Stat label={t('bought')} value={stats.conversion === null ? '—' : `${Math.round(stats.conversion * 100)}%`} sub={t('boughtNote')} />
          <Stat label={t('free')} value={stats.free} tone="ok" />
          <Stat label={t('occupied')} value={stats.occupied} tone="warn" />
        </section>

        <div className="fl-grid">
          <section className="fl-plan">
            <div className="fl-stage">
              <div className="plan">
                <PlanArt />
                {tables.map(tb => {
                  const [x, y] = TABLE_AT[tb.table]
                  return (
                    <button
                      key={tb.table} type="button" aria-pressed={sel === tb.table} onClick={() => setSel(sel === tb.table ? null : tb.table)}
                      className={`ft ${tb.status}${tb.call ? ' call' : ''}${sel === tb.table ? ' sel' : ''}`} style={{ left: `${x}%`, top: `${y}%` }}
                      aria-label={`${t('tableN', { n: tb.table })}: ${t(`st_${tb.status}`)}`}
                    >
                      <b>{tb.table}</b>
                      {tb.people !== null && <span className="ft-p">{person}{tb.people}</span>}
                      {tb.members[0] && <span className="ft-w">{tb.members[0]}{tb.members.length > 1 ? ` +${tb.members.length - 1}` : ''}</span>}
                    </button>
                  )
                })}
              </div>
            </div>
            <ul className="fl-legend" aria-hidden="true">
              <li className="free">{t('st_free')}</li><li className="occupied">{t('st_occupied')}</li>
            </ul>
            <p className="fl-privacy">{t('privacy')}</p>
          </section>

          <aside className="fl-side">
            <Detail table={selected} t={t} />
            <section className="fl-card">
              <h2>{t('cameraList')}</h2>
              {cameras.length === 0 ? <p className="mute">{t('noCams')}</p> : (
                <ul className="fl-cams">
                  {cameras.map(c => {
                    const up = serverNow + (tick - Date.now()) - c.lastSeen < CAMERA_FRESH_MS
                    return <li key={c.id}><i className={up ? 'on' : ''} /><b>{c.id}</b><span>{t('seen', { s: gone(c.lastSeen) })}</span></li>
                  })}
                </ul>
              )}
            </section>
          </aside>
        </div>
      </main>
    </div>
  )
}

function Stat({ label, value, sub, tone }: { label: string; value: string | number; sub?: string; tone?: 'ok' | 'warn' | 'info' }) {
  return (
    <div className={`fl-stat${tone ? ` ${tone}` : ''}`}>
      <span>{label}</span>
      <b>{value}</b>
      {sub && <small>{sub}</small>}
    </div>
  )
}

function Detail({ table, t }: { table: FloorTable | null; t: ReturnType<typeof useT<typeof S>> }) {
  if (!table) return <section className="fl-card"><p className="mute">{t('pickTable')}</p></section>
  const minsAgo = table.lastOrderTs ? Math.max(0, Math.round((Date.now() - table.lastOrderTs) / 60_000)) : null
  return (
    <section className="fl-card">
      <div className="fl-dh">
        <h2>{t('tableN', { n: table.table })}</h2>
        <span className={`chip fs ${table.status}`}>{t(`st_${table.status}`)}</span>
        <small>{t('seats', { n: table.seats })}</small>
      </div>
      {table.call && <p className="fl-call" role="alert">{t('call')}</p>}
      {table.unpaid && <p className="fl-call" role="alert">{t('unpaidHere')}</p>}
      <dl className="fl-dl">
        <dt>{t('people', { n: table.people ?? 0 })}</dt>
        <dd>{table.people === null ? t('peopleNone') : t('people', { n: table.people })}{table.source ? ` · ${t(`from_${table.source}`)}` : ''}</dd>
        {table.status === 'occupied' && (
          <>
            <dt>{t('who')}</dt>
            <dd>
              {table.members.length ? table.members.join('، ') : t('nobodyNamed')}
              {table.anonymousOrders > 0 && table.members.length > 0 && <small> · {t('noCard', { n: table.anonymousOrders })}</small>}
            </dd>
          </>
        )}
        {table.openOrders.length > 0 && <><dt>{t('openOrders')}</dt><dd>{table.openOrders.map(o => `#${o.no}`).join(' ')}</dd></>}
        {minsAgo !== null && <><dt>{t('lastOrder', { m: minsAgo })}</dt><dd />
        </>}
      </dl>
    </section>
  )
}
