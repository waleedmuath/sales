import { TABLES } from '../branch'
import { usePrefs } from '../prefs-context'
import './plan.css'

/** Where each table sits on the plan, in percent of its width and height. */
export const TABLE_AT: Record<string, readonly [number, number]> = {
  '01': [12, 56], '02': [28, 56], '03': [44, 56], '04': [60, 56], '05': [76, 56],
  '06': [12, 82], '07': [28, 82], '08': [44, 82], '09': [60, 82], '10': [76, 82]
}

const ZONES = {
  kitchen: ['المطبخ', 'Kitchen'],
  counter: ['الكاونتر', 'Counter'],
  pickup: ['الاستلام', 'Pickup'],
  door: ['المدخل', 'Entrance']
} as const

/**
 * The café from above: kitchen, counter, pickup shelf, tables and door. Pure drawing; screens, cameras
 * and table states are laid over it in the same percent coordinates (the plan is always 1000 by 620).
 */
export function PlanArt() {
  const i = usePrefs().lang === 'ar' ? 0 : 1
  return (
    <svg className="plan-art" viewBox="0 0 1000 620" aria-hidden="true">
      <rect className="wall" x="12" y="8" width="976" height="604" rx="16" />
      <rect className="kitchen" x="40" y="31" width="340" height="136" rx="8" />
      <text x="58" y="154">{ZONES.kitchen[i]}</text>
      <rect className="bar" x="40" y="186" width="460" height="48" rx="8" />
      {[70, 130, 190].map(x => <rect key={x} className="till" x={x} y="196" width="36" height="28" rx="4" />)}
      <text x="430" y="216" textAnchor="middle">{ZONES.counter[i]}</text>
      <rect className="shelf" x="520" y="186" width="120" height="48" rx="8" />
      <text x="580" y="216" textAnchor="middle">{ZONES.pickup[i]}</text>
      <rect className="door" x="440" y="602" width="120" height="20" />
      <text x="500" y="590" textAnchor="middle">{ZONES.door[i]}</text>
      {TABLES.map(n => {
        const [x, y] = TABLE_AT[n]
        return (
          <g key={n}>
            <rect className="table" x={x * 10 - 28} y={y * 6.2 - 28} width="56" height="56" rx="14" />
            <text x={x * 10} y={y * 6.2 + 6} textAnchor="middle">{n}</text>
          </g>
        )
      })}
    </svg>
  )
}
