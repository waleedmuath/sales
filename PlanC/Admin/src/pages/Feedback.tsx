import { useMemo } from 'react'
import { HBars } from '../components/charts'
import { Badge, Card, DateFilter, Delta, Empty, Kpi, PageHead } from '../components/ui'
import { ago, fmtDec } from '../lib/format'
import { tableLabel } from '../lib/table'
import { inRange } from '../lib/time'
import { useStore } from '../store/context'

export function Feedback() {
  const { t, lang, data, now, range, prev } = useStore()

  const cur = useMemo(() => data.feedback.filter(f => inRange(f.ts, range)), [data.feedback, range])
  const before = useMemo(() => data.feedback.filter(f => inRange(f.ts, prev)), [data.feedback, prev])
  const avg = (l: typeof cur) => (l.length ? l.reduce((s, f) => s + f.rating, 0) / l.length : 0)
  const scans = data.scans.filter(s => inRange(s.ts, range)).length
  const scansPrev = data.scans.filter(s => inRange(s.ts, prev)).length

  const dist = [5, 4, 3, 2, 1].map(r => ({ r, n: cur.filter(f => f.rating === r).length }))
  const comments = cur.filter(f => f.text).slice(-8).reverse()

  return (
    <>
      <PageHead title={t('navFeedback')} sub={t('feedbackSub')} />
      <DateFilter />

      <div className="grid g3">
        <Kpi label={t('avgRating')} value={cur.length ? `${avg(cur).toFixed(2)} ★` : '—'} sub={<Delta cur={avg(cur)} prev={avg(before)} />} />
        <Kpi label={t('responses')} value={fmtDec(cur.length)} sub={<Delta cur={cur.length} prev={before.length} />} />
        <Kpi label={t('tableScans')} value={fmtDec(scans)} sub={<Delta cur={scans} prev={scansPrev} />} />
      </div>

      <div className="grid g2">
        <Card title={t('ratingSplit')}>
          <HBars rows={dist.map(d => ({ key: String(d.r), label: `${d.r} ★`, value: d.n, text: fmtDec(d.n), color: d.r >= 4 ? 'var(--gold)' : d.r === 3 ? 'var(--ink-3)' : 'var(--danger)' }))} />
        </Card>
        <Card title={t('latestComments')}>
          {comments.length ? (
            <ul className="comments">
              {comments.map(f => (
                <li key={f.id}>
                  <div className="c-h"><b>{'★'.repeat(f.rating)}<span className="dim">{'★'.repeat(5 - f.rating)}</span></b><span className="mute small">{tableLabel(f.table, t)} · {ago(f.ts, now, lang)}</span>{f.rating <= 2 && <Badge tone="bad">{t('needsFollowUp')}</Badge>}</div>
                  <p>{f.text}</p>
                </li>
              ))}
            </ul>
          ) : <Empty text={t('noComments')} />}
        </Card>
      </div>
    </>
  )
}
