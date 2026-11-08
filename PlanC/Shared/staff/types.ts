export type Role = 'manager' | 'cashier' | 'waiter' | 'kitchen'
export const ROLES: readonly Role[] = ['manager', 'cashier', 'waiter', 'kitchen']

/** A fixed weekly shift: the days it applies to (0 = Sunday) and the clock times, local to the branch. */
export interface Shift { days: readonly number[]; start: string; end: string }

/** A team member as every screen sees them. The PIN stays in the Backend, hashed. */
export interface PublicStaff {
  id: string
  branchId: string
  name: string
  role: Role
  shift?: Shift
  active: boolean
}

export const isRole = (v: unknown): v is Role => (ROLES as readonly unknown[]).includes(v)

/** A PIN is 4 to 6 digits. */
export const validPin = (v: unknown): v is string => typeof v === 'string' && /^\d{4,6}$/.test(v)

export function parseShift(v: unknown): Shift | undefined {
  if (!v || typeof v !== 'object') return undefined
  const x = v as Record<string, unknown>
  const time = (t: unknown) => (typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? t : null)
  const start = time(x.start)
  const end = time(x.end)
  const days = Array.isArray(x.days) ? [...new Set(x.days.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : []
  return start && end && days.length ? { days, start, end } : undefined
}
