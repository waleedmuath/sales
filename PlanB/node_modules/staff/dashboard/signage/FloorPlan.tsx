import { useRef, useState, type PointerEvent } from 'react'
import { nowPlaying } from '@shared/signage/timeline.ts'
import type { Screen, SignageConfig } from '@shared/signage/types.ts'
import { PlanArt } from '../../shared/plan/PlanArt'
import { ContentView } from '../../shared/signage/ContentView'
import { KindIcon } from '../../shared/signage/KindIcon'

interface Props {
  cfg: SignageConfig
  /** the Backend's clock, so the previews match the real screens */
  now: number
  selected: number | null
  onSelect: (id: number) => void
  tilt: boolean
  canMove: boolean
  onMove: (id: number, x: number, y: number) => void
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

/**
 * The café from above: kitchen, counter, pickup shelf, tables and door, with every screen drawn where
 * it hangs and playing what it is really showing. The number on a screen is its number everywhere.
 */
export function FloorPlan({ cfg, now, selected, onSelect, tilt, canMove, onMove }: Props) {
  const planRef = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ id: number; x: number; y: number } | null>(null)
  const movable = canMove && !tilt

  const point = (e: PointerEvent) => {
    const r = planRef.current!.getBoundingClientRect()
    return { x: clamp(((e.clientX - r.left) / r.width) * 100, 4, 96), y: clamp(((e.clientY - r.top) / r.height) * 100, 4, 96) }
  }

  const down = (e: PointerEvent<HTMLDivElement>, s: Screen) => {
    onSelect(s.id)
    if (!movable) return
    e.currentTarget.setPointerCapture(e.pointerId)
    setDrag({ id: s.id, x: s.x, y: s.y })
  }
  const move = (e: PointerEvent<HTMLDivElement>, s: Screen) => {
    if (drag?.id === s.id) setDrag({ id: s.id, ...point(e) })
  }
  const up = (s: Screen) => {
    if (drag?.id === s.id) onMove(s.id, Math.round(drag.x * 10) / 10, Math.round(drag.y * 10) / 10)
    setDrag(null)
  }

  return (
    <div className={`plan-stage${tilt ? ' tilt' : ''}`}>
      <div className="plan" ref={planRef}>
        <PlanArt />

        {cfg.screens.map(s => {
          const at = drag?.id === s.id ? drag : s
          const playing = s.enabled ? nowPlaying(s, cfg.contents, now) : null
          return (
            <div
              key={s.id}
              className={`sc${selected === s.id ? ' sel' : ''}${movable ? ' movable' : ''}${drag?.id === s.id ? ' dragging' : ''}${s.enabled ? '' : ' off'}`}
              style={{ left: `${at.x}%`, top: `${at.y}%`, width: `${s.w}%` }}
              onPointerDown={e => down(e, s)}
              onPointerMove={e => move(e, s)}
              onPointerUp={() => up(s)}
              onPointerCancel={() => setDrag(null)}
              role="button"
              tabIndex={0}
              aria-label={`${s.id} ${s.name}`}
              aria-pressed={selected === s.id}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') onSelect(s.id) }}
            >
              <div className="sc-glass">
                {playing && <ContentView key={`${playing.slot.entry.id}-${playing.slot.round}-${playing.pass}`} content={playing.slot.content} elapsed={playing.elapsed} />}
              </div>
              <span className="sc-no">{s.id}</span>
              {playing && <span className="sc-kind"><KindIcon kind={playing.slot.content.kind} size={14} /></span>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
