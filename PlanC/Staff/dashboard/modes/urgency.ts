import { MODES, type Mode } from '@shared/staff/modes.ts'
import type { SystemOrder } from '@shared/orders/types.ts'

export type Urgency = 'ok' | 'warn' | 'danger'

/** When the ticket entered its current column. */
export const sinceTs = (o: SystemOrder) => (o.status === 'ready' ? o.readyTs ?? o.ts : o.ts)

/** How long a ticket has waited, judged by the limits of the current mode (a rush tightens them). */
export function urgency(o: SystemOrder, now: number, mode: Mode): Urgency {
  if (o.status === 'done') return 'ok'
  const min = (now - sinceTs(o)) / 60000
  const t = MODES[mode].late[o.status]
  return min >= t.danger ? 'danger' : min >= t.warn ? 'warn' : 'ok'
}

export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
