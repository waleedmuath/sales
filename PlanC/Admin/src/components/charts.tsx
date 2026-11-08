import { useEffect, useRef, useState, type ReactNode } from 'react'
import { compact } from '../lib/format'

/* Charts are drawn left to right in both languages, like the numbers they show. */

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [w, setW] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    setW(el.clientWidth)
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

function useTip(width: number) {
  const [tip, setTip] = useState<{ x: number; y: number; node: ReactNode } | null>(null)
  const show = (el: HTMLElement | null, e: { clientX: number; clientY: number }, node: ReactNode) => {
    if (!el) return
    const r = el.getBoundingClientRect()
    setTip({ x: e.clientX - r.left, y: e.clientY - r.top, node })
  }
  const hide = () => setTip(null)
  const align = tip ? (tip.x < 90 ? 'l' : tip.x > width - 90 ? 'r' : 'c') : 'c'
  const view = tip ? <div className={`tip tip-a${align}`} style={{ left: tip.x, top: tip.y }}>{tip.node}</div> : null
  return { show, hide, view }
}

function niceMax(v: number): { max: number; step: number } {
  if (v <= 0) return { max: 1, step: 0.25 }
  const raw = v / 4
  const mag = Math.pow(10, Math.floor(Math.log10(raw)))
  const n = raw / mag
  const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag
  return { max: step * Math.ceil(v / step), step }
}

export interface Series { key: string; label: string; color: string; values: number[] }

interface LineProps {
  series: Series[]
  labels: string[]
  fmt?: (n: number) => string
  height?: number
  /** area wash under the first series */
  area?: boolean
}

export function LineChart({ series, labels, fmt = compact, height = 220, area = true }: LineProps) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const tip = useTip(w)
  const [hover, setHover] = useState<number | null>(null)
  const n = labels.length
  const padL = 40, padR = 14, padT = 14, padB = 26
  const iw = Math.max(0, w - padL - padR), ih = height - padT - padB
  const top = Math.max(0, ...series.flatMap(s => s.values))
  const { max, step } = niceMax(top)
  const x = (i: number) => padL + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw)
  const y = (v: number) => padT + ih - (v / max) * ih
  const ticks: number[] = []
  for (let v = 0; v <= max + 1e-9; v += step) ticks.push(v)
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 56))))

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect()
    const i = Math.min(n - 1, Math.max(0, Math.round(((e.clientX - r.left - padL) / iw) * (n - 1))))
    setHover(i)
    tip.show(ref.current, { clientX: x(i) + r.left, clientY: e.clientY }, (
      <>
        <div className="tip-h">{labels[i]}</div>
        {series.filter(s => s.values[i] !== undefined).map(s => (
          <div className="tip-r" key={s.key}>
            <i className="tip-k" style={{ background: s.color }} />
            <b>{fmt(s.values[i])}</b>
            <span>{s.label}</span>
          </div>
        ))}
      </>
    ))
  }

  const path = (vals: number[]) => vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ')

  return (
    <div className="chart" ref={ref} style={{ height }}>
      {w > 0 && (
        <svg width={w} height={height} role="img" aria-label={series.map(s => s.label).join(', ')}>
          {ticks.map(v => (
            <g key={v}>
              <line className="grid-line" x1={padL} x2={w - padR} y1={y(v)} y2={y(v)} />
              <text className="axis-t" x={padL - 8} y={y(v) + 4} textAnchor="end">{fmt(v)}</text>
            </g>
          ))}
          {labels.map((l, i) => (i % every === 0 ? <text className="axis-t" key={i} x={x(i)} y={height - 6} textAnchor="middle">{l}</text> : null))}
          {area && series[0] && series[0].values.length > 1 && (
            <path d={`${path(series[0].values)} L${x(series[0].values.length - 1)} ${y(0)} L${x(0)} ${y(0)} Z`} fill={series[0].color} opacity="0.1" />
          )}
          {[...series].reverse().map(s => (
            <path key={s.key} d={path(s.values)} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          ))}
          {hover !== null && (
            <g>
              <line className="cross" x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + ih} />
              {series.filter(s => s.values[hover] !== undefined).map(s => <circle key={s.key} cx={x(hover)} cy={y(s.values[hover])} r="4" fill={s.color} className="dot-ring" />)}
            </g>
          )}
          <rect x={padL} y={padT} width={iw} height={ih} fill="transparent" onPointerMove={onMove} onPointerLeave={() => { setHover(null); tip.hide() }} />
        </svg>
      )}
      {tip.view}
    </div>
  )
}

interface ColProps {
  values: number[]
  labels: string[]
  fmt?: (n: number) => string
  height?: number
  color?: string
  /** override the colour of single columns, e.g. to flag idle hours */
  flag?: (i: number) => boolean
  flagColor?: string
  valueLabel?: string
}

export function Columns({ values, labels, fmt = compact, height = 200, color = 'var(--gold)', flag, flagColor = 'var(--ink-3)', valueLabel = '' }: ColProps) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const tip = useTip(w)
  const [hover, setHover] = useState<number | null>(null)
  const n = values.length
  const padL = 40, padR = 6, padT = 12, padB = 26
  const iw = Math.max(0, w - padL - padR), ih = height - padT - padB
  const { max, step } = niceMax(Math.max(0, ...values))
  const slot = iw / Math.max(1, n)
  const bw = Math.min(24, Math.max(3, slot - 2))
  const y = (v: number) => padT + ih - (v / max) * ih
  const ticks: number[] = []
  for (let v = 0; v <= max + 1e-9; v += step) ticks.push(v)
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 40))))

  return (
    <div className="chart" ref={ref} style={{ height }}>
      {w > 0 && (
        <svg width={w} height={height} role="img" aria-label={valueLabel}>
          {ticks.map(v => (
            <g key={v}>
              <line className="grid-line" x1={padL} x2={w - padR} y1={y(v)} y2={y(v)} />
              <text className="axis-t" x={padL - 8} y={y(v) + 4} textAnchor="end">{fmt(v)}</text>
            </g>
          ))}
          {values.map((v, i) => {
            const cx = padL + slot * i + slot / 2
            const h = Math.max(0, ih - (y(v) - padT))
            const r = Math.min(4, bw / 2, h)
            const bx = cx - bw / 2
            const fill = flag?.(i) ? flagColor : color
            return (
              <g key={i}>
                {h > 0 && (
                  <path
                    d={`M${bx} ${y(0)} V${y(v) + r} Q${bx} ${y(v)} ${bx + r} ${y(v)} H${bx + bw - r} Q${bx + bw} ${y(v)} ${bx + bw} ${y(v) + r} V${y(0)} Z`}
                    fill={fill} opacity={hover === null || hover === i ? 1 : 0.55}
                  />
                )}
                {i % every === 0 && <text className="axis-t" x={cx} y={height - 6} textAnchor="middle">{labels[i]}</text>}
                <rect
                  x={cx - slot / 2} y={padT} width={slot} height={ih} fill="transparent"
                  onPointerMove={e => { setHover(i); tip.show(ref.current, { clientX: cx + (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect().left, clientY: e.clientY }, (
                    <>
                      <div className="tip-h">{labels[i]}</div>
                      <div className="tip-r"><i className="tip-k" style={{ background: fill }} /><b>{fmt(v)}</b><span>{valueLabel}</span></div>
                    </>
                  )) }}
                  onPointerLeave={() => { setHover(null); tip.hide() }}
                />
              </g>
            )
          })}
        </svg>
      )}
      {tip.view}
    </div>
  )
}

export function Sparkline({ values, color = 'var(--gold)' }: { values: number[]; color?: string }) {
  if (values.length < 2) return null
  const max = Math.max(...values, 1e-9), min = Math.min(...values, 0)
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(1)},${(26 - ((v - min) / (max - min || 1)) * 22).toFixed(1)}`)
  const last = pts[pts.length - 1].split(',')
  return (
    <svg className="spark" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={pts.join(' ')} fill="none" stroke="var(--ink-3)" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={last[0]} cy={last[1]} r="2.6" fill={color} />
    </svg>
  )
}

export interface BarRow { key: string; label: string; value: number; text: string; sub?: string; color?: string }

/** Horizontal bars in plain HTML, with the value at the tip. */
export function HBars({ rows, color = 'var(--gold)' }: { rows: BarRow[]; color?: string }) {
  const max = Math.max(1e-9, ...rows.map(r => r.value))
  return (
    <ul className="hbars">
      {rows.map(r => (
        <li key={r.key} title={r.sub ? `${r.label} · ${r.sub}` : r.label}>
          <span className="hb-l">{r.label}</span>
          <span className="hb-t"><i style={{ width: `${(r.value / max) * 100}%`, background: r.color ?? color }} /></span>
          <b className="hb-v">{r.text}</b>
        </li>
      ))}
    </ul>
  )
}

export interface Seg { key: string; label: string; value: number; color: string; text: string }

/** One stacked bar for shares of a whole, 2px apart, with a legend that carries the numbers. */
export function StackBar({ segs }: { segs: Seg[] }) {
  const total = segs.reduce((s, x) => s + x.value, 0) || 1
  return (
    <div className="stack">
      <div className="stack-bar" role="img" aria-label={segs.map(s => `${s.label} ${s.text}`).join(', ')}>
        {segs.filter(s => s.value > 0).map(s => (
          <i key={s.key} style={{ flexGrow: s.value, background: s.color }} title={`${s.label}: ${s.text}`} />
        ))}
      </div>
      <ul className="legend">
        {segs.map(s => (
          <li key={s.key}>
            <i style={{ background: s.color }} />
            <span>{s.label}</span>
            <b>{s.text}</b>
            <em>{Math.round((s.value / total) * 100)}%</em>
          </li>
        ))}
      </ul>
    </div>
  )
}

interface HeatProps {
  grid: number[][]
  rows: string[]
  /** hours to show, in order */
  hours: number[]
  cols: string[]
  unit: string
  idleBelow: number
  showIdle: boolean
  /** rows (weekday indexes) in display order */
  order: number[]
}

export function Heatmap({ grid, rows, hours, cols, unit, idleBelow, showIdle, order }: HeatProps) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const tip = useTip(w)
  const max = Math.max(1e-9, ...grid.flat())
  return (
    <div className="heat" ref={ref}>
      <div className="heat-grid" style={{ gridTemplateColumns: `64px repeat(${hours.length}, minmax(0, 1fr))` }}>
        <span />
        {cols.map((c, i) => <span key={i} className="heat-c">{i % 2 === 0 ? c : ''}</span>)}
        {order.map(d => (
          <HeatRow key={d} label={rows[d]} values={hours.map(h => grid[d][h])} hours={hours} max={max} idleBelow={idleBelow} showIdle={showIdle} unit={unit}
            onTip={(e, node) => tip.show(ref.current, e, node)} onLeave={tip.hide} />
        ))}
      </div>
      {tip.view}
    </div>
  )
}

function HeatRow({ label, values, hours, max, idleBelow, showIdle, unit, onTip, onLeave }: {
  label: string; values: number[]; hours: number[]; max: number; idleBelow: number; showIdle: boolean; unit: string
  onTip: (e: { clientX: number; clientY: number }, node: ReactNode) => void; onLeave: () => void
}) {
  return (
    <>
      <span className="heat-r">{label}</span>
      {values.map((v, i) => {
        const idle = showIdle && v < idleBelow
        return (
          <span
            key={i}
            className={`heat-cell${idle ? ' idle' : ''}`}
            style={{ background: `color-mix(in oklab, var(--gold) ${Math.round((v / max) * 88)}%, var(--surface-2))` }}
            onPointerMove={e => onTip(e, (
              <>
                <div className="tip-h">{label} · {String(hours[i]).padStart(2, '0')}:00</div>
                <div className="tip-r"><b>{v.toFixed(1)}</b><span>{unit}</span></div>
              </>
            ))}
            onPointerLeave={onLeave}
          />
        )
      })}
    </>
  )
}
