import type { PublicStaff, Shift } from './types.ts'

export interface AttendanceRecord { id: string; staffId: string; inTs: number; outTs?: number }

/** Minutes after the shift start before a check-in counts as late. */
export const GRACE_MIN = 10

const MIN = 60_000

export const openRecord = (records: readonly AttendanceRecord[], staffId: string) =>
  records.find(r => r.staffId === staffId && r.outTs === undefined)

const hm = (s: string) => {
  const [h, m] = s.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

const midnight = (ts: number) => new Date(ts).setHours(0, 0, 0, 0)

export const dayKey = (ts: number) => {
  const d = new Date(ts)
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

/** Length of one scheduled shift in minutes. */
export const shiftMinutes = (s: Shift) => hm(s.end) - hm(s.start)

export const worksOn = (s: Shift | undefined, ts: number) => !!s && s.days.includes(new Date(ts).getDay())

/** Clock time `time` ("07:00") on the day of `ts`, as a timestamp. */
export const atTime = (ts: number, time: string) => midnight(ts) + hm(time) * MIN

/** Minutes a check-in came after its shift started, or 0 when it was on time or there was no shift that day. */
export function lateMinutes(staff: PublicStaff, inTs: number): number {
  if (!staff.shift || !worksOn(staff.shift, inTs)) return 0
  return Math.max(0, Math.round((inTs - atTime(inTs, staff.shift.start)) / MIN))
}

export const isLate = (minutes: number) => minutes > GRACE_MIN

export type TodayState = 'off' | 'upcoming' | 'present' | 'late' | 'done' | 'absent'

/** Where a person stands against today's shift. */
export function todayState(staff: PublicStaff, records: readonly AttendanceRecord[], now: number): { state: TodayState; inTs?: number; late: number } {
  const key = dayKey(now)
  const mine = records.filter(r => r.staffId === staff.id && dayKey(r.inTs) === key).sort((a, b) => a.inTs - b.inTs)
  if (mine.length) {
    const late = lateMinutes(staff, mine[0].inTs)
    const open = mine.some(r => r.outTs === undefined)
    return { state: open ? (isLate(late) ? 'late' : 'present') : 'done', inTs: mine[0].inTs, late }
  }
  if (!worksOn(staff.shift, now)) return { state: 'off', late: 0 }
  const start = atTime(now, staff.shift!.start)
  return { state: now < start + GRACE_MIN * MIN ? 'upcoming' : 'absent', late: 0 }
}

export type Period = 'today' | 'week' | 'month'

/** The calendar day, week (from Sunday) or month that contains `now`. */
export function rangeFor(period: Period, now: number): { from: number; to: number } {
  const d0 = midnight(now)
  if (period === 'today') return { from: d0, to: d0 + 24 * 60 * MIN }
  if (period === 'week') {
    const from = d0 - new Date(now).getDay() * 24 * 60 * MIN
    return { from, to: from + 7 * 24 * 60 * MIN }
  }
  const d = new Date(now)
  return { from: new Date(d.getFullYear(), d.getMonth(), 1).getTime(), to: new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime() }
}

export interface Summary {
  staff: PublicStaff
  days: number
  minutes: number
  /** days whose first check-in came after the grace period */
  lateDays: number
  lateMinutes: number
  overtimeMinutes: number
}

/** Hours worked, lateness and overtime per person for check-ins inside `range`. A person still checked in counts up to `now`. */
export function summarize(records: readonly AttendanceRecord[], staff: readonly PublicStaff[], range: { from: number; to: number }, now: number): Summary[] {
  return staff.map(s => {
    const mine = records.filter(r => r.staffId === s.id && r.inTs >= range.from && r.inTs < range.to).sort((a, b) => a.inTs - b.inTs)
    const perDay = new Map<string, { first: number; minutes: number }>()
    for (const r of mine) {
      const mins = Math.max(0, Math.round(((r.outTs ?? now) - r.inTs) / MIN))
      const k = dayKey(r.inTs)
      const day = perDay.get(k)
      if (day) day.minutes += mins
      else perDay.set(k, { first: r.inTs, minutes: mins })
    }
    let minutes = 0, lateDays = 0, late = 0, overtime = 0
    for (const day of perDay.values()) {
      minutes += day.minutes
      const l = lateMinutes(s, day.first)
      if (isLate(l)) { lateDays++; late += l }
      if (s.shift) overtime += worksOn(s.shift, day.first) ? Math.max(0, day.minutes - shiftMinutes(s.shift)) : day.minutes
    }
    return { staff: s, days: perDay.size, minutes, lateDays, lateMinutes: late, overtimeMinutes: overtime }
  })
}
