/** Day-by-day counters (purchases, redemptions, table scans, feedback), kept for the last 90 days. */
const KEEP_DAYS = 90;

/** "2026-10-31" for `now` in the café's time zone. */
export function dayKey(now, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(now));
  const get = type => parts.find(p => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function createStats({ store, timeZone, now = () => Date.now() }) {
  return {
    bump(counter, by = 1) {
      return store.update(data => {
        const day = dayKey(now(), timeZone());
        data.days[day] ||= {};
        data.days[day][counter] = (data.days[day][counter] || 0) + by;
        const keys = Object.keys(data.days).sort();
        for (const k of keys.slice(0, Math.max(0, keys.length - KEEP_DAYS))) delete data.days[k];
      });
    },
    today() {
      return { day: dayKey(now(), timeZone()), ...(store.data.days[dayKey(now(), timeZone())] || {}) };
    }
  };
}

export const initialStats = () => ({ days: {} });
