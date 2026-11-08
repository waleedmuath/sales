import type { ModeState } from '@shared/staff/modes.ts'
import type { Basket } from '@shared/orders/types.ts'
import type { LostItem } from '@shared/cameras/types.ts'
import type { Call } from './branch'
import { usePolled } from './usePolled'

export interface Ops {
  /** server clock, to correct a device whose own clock is off */
  now: number
  mode: ModeState
  calls: Call[]
  basket: Basket | null
  /** ids of the people checked in right now */
  onShift: string[]
  /** things a camera saw left on a table after its guests went */
  lost: LostItem[]
}

/** The live state every screen shares: the mode, table calls, the cashier's basket and who is on shift. */
export function useOps(ms = 2000) {
  const { data, online, refresh } = usePolled<Ops>('api/ops', ms)
  return { ops: data, online, refresh, mode: data?.mode.mode ?? 'open' }
}
