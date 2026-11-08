/*
  Calendar days and hours in the branch's time zone. Browsers use their own clock; the Backend runs in
  UTC and passes the zone the owner set (Asia/Amman by default), so a "day" is the café's day everywhere.
*/
export interface Clock {
  /** midnight of the day that contains `ts` */
  dayStart(ts: number): number
  /** YYYY-MM-DD of the day that contains `ts` */
  dayKey(ts: number): string
  hour(ts: number): number
  /** 0 = Sunday */
  weekday(ts: number): number
  /** midnight `n` days after the midnight `day0` */
  addDays(day0: number, n: number): number
}

const DAY = 86_400_000
const pad = (n: number) => String(n).padStart(2, '0')

/** The browser's own clock. */
export const localClock: Clock = {
  dayStart: ts => new Date(ts).setHours(0, 0, 0, 0),
  dayKey: ts => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` },
  hour: ts => new Date(ts).getHours(),
  weekday: ts => new Date(ts).getDay(),
  addDays: (day0, n) => { const d = new Date(day0); d.setDate(d.getDate() + n); return d.setHours(0, 0, 0, 0) }
}

/** A clock for an IANA time zone, e.g. "Asia/Amman". */
export function zoneClock(tz: string): Clock {
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
  const parts = (ts: number) => {
    const p: Record<string, number> = {}
    for (const x of fmt.formatToParts(ts)) if (x.type !== 'literal') p[x.type] = Number(x.value)
    return p
  }
  /** wall-clock time in the zone, written as if it were UTC */
  const wall = (ts: number) => { const p = parts(ts); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) }
  const offset = (ts: number) => wall(ts) - Math.floor(ts / 1000) * 1000
  const dayStart = (ts: number) => {
    const w = wall(ts)
    const mid = w - (((w % DAY) + DAY) % DAY)
    // the offset at midnight itself, in case the clocks changed during the day
    return mid - offset(mid - offset(ts))
  }
  return {
    dayStart,
    dayKey: ts => new Date(wall(ts)).toISOString().slice(0, 10),
    hour: ts => parts(ts).hour,
    weekday: ts => new Date(wall(ts)).getUTCDay(),
    addDays: (day0, n) => dayStart(day0 + n * DAY + DAY / 2)
  }
}
