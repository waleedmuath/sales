/** Clock time of a timestamp, like 07:05. */
export const hhmm = (ts: number) => new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

/** A length in minutes as hours:minutes, like 7:30. */
export const hoursMinutes = (minutes: number) => `${Math.floor(minutes / 60)}:${String(Math.round(minutes % 60)).padStart(2, '0')}`
