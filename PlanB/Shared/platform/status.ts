/*
  A restaurant's subscription, worked out the same way by the platform panel and by the restaurant's own
  Worker. Every restaurant runs its own copy (its own Worker and database); the platform only keeps who
  they are and until when they have paid.

    trial      the free days after sign-up (14 by default)
    active     paid until a date in the future
    due        the trial or the paid time ended less than GRACE_DAYS ago: everything works, the owner is warned
    suspended  past the grace days, or stopped by hand: guests can no longer order from their phones;
               the till and the staff screens keep working so a service is never cut off halfway
*/
export const GRACE_DAYS = 7
export const TRIAL_DAYS = 14
const DAY = 86_400_000

export type SubState = 'trial' | 'active' | 'due' | 'suspended'

export interface SubRecord { trialEnds: number; paidUntil: number | null; suspended: boolean }
export interface SubStatus { state: SubState; until: number; daysLeft: number }

export function subStatus(r: SubRecord, now: number): SubStatus {
  const paid = r.paidUntil ?? 0
  const until = Math.max(r.trialEnds, paid)
  const daysLeft = Math.ceil((until - now) / DAY)
  if (r.suspended) return { state: 'suspended', until, daysLeft }
  if (now < until) return { state: paid > now ? 'active' : 'trial', until, daysLeft }
  if (now < until + GRACE_DAYS * DAY) return { state: 'due', until, daysLeft }
  return { state: 'suspended', until, daysLeft }
}

/** `from` plus whole calendar months (the 31st of January plus one month is the last day of February). */
export function addMonths(from: number, months: number): number {
  const d = new Date(from)
  const day = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + months)
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  d.setUTCDate(Math.min(day, last))
  return d.getTime()
}

/** A payment of `months` starts where the paid (or trial) time ends, or today if that is past. */
export const extendBy = (r: SubRecord, months: number, now: number) => addMonths(Math.max(now, r.trialEnds, r.paidUntil ?? 0), months)
