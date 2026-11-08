import fs from 'node:fs';
import { ALLERGENS, FEEDBACK_TAGS, MILKS, SWEETS } from './vocab.js';

/*
  The café's own settings (config/cafe.json): default table, Wi-Fi, social links, loyalty goal, pager timing.
  The file is re-read when it changes, so editing it takes effect without restarting the server.
*/
const DEFAULTS = {
  table: '07',
  timezone: 'Asia/Amman',
  wifi: { ssid: '', password: '' },
  loyalty: { goal: 10, since: '2024', welcomeStamps: 2 },
  pager: { receivedFor: 6, readyAfter: 30 },
  links: {}
};

const str = (v, fallback) => (typeof v === 'string' ? v : fallback);

function normalize(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const goal = Number.isInteger(r.loyalty?.goal) && r.loyalty.goal >= 1 && r.loyalty.goal <= 50 ? r.loyalty.goal : DEFAULTS.loyalty.goal;
  let timezone = str(r.timezone, DEFAULTS.timezone);
  try { new Intl.DateTimeFormat('en', { timeZone: timezone }); } catch { timezone = DEFAULTS.timezone; }
  const links = {};
  for (const [k, v] of Object.entries(r.links || {})) if (typeof v === 'string' && /^https?:\/\//i.test(v)) links[k] = v;
  return {
    table: str(r.table, DEFAULTS.table).replace(/\D/g, '').slice(0, 3) || DEFAULTS.table,
    timezone,
    wifi: { ssid: str(r.wifi?.ssid, ''), password: str(r.wifi?.password, '') },
    loyalty: { goal, since: str(r.loyalty?.since, DEFAULTS.loyalty.since), welcomeStamps: Number.isInteger(r.loyalty?.welcomeStamps) && r.loyalty.welcomeStamps >= 0 && r.loyalty.welcomeStamps <= goal ? r.loyalty.welcomeStamps : DEFAULTS.loyalty.welcomeStamps },
    pager: {
      receivedFor: Number(r.pager?.receivedFor) > 0 ? Number(r.pager.receivedFor) : DEFAULTS.pager.receivedFor,
      readyAfter: Number(r.pager?.readyAfter) > 0 ? Number(r.pager.readyAfter) : DEFAULTS.pager.readyAfter
    },
    links
  };
}

export function createCafe(file) {
  let cache = normalize(null);
  let mtime = 0;
  function read() {
    try {
      const { mtimeMs } = fs.statSync(file);
      if (mtimeMs !== mtime) {
        cache = normalize(JSON.parse(fs.readFileSync(file, 'utf8')));
        mtime = mtimeMs;
      }
    } catch (err) {
      // keep the last good settings if the file is mid-edit or missing
      if (mtime === 0) console.warn(`Using built-in café settings (${err.message})`);
    }
    return cache;
  }
  return {
    get: read,
    goal: () => read().loyalty.goal,
    /** stamps a new card starts with */
    welcome: () => read().loyalty.welcomeStamps,
    timeZone: () => read().timezone,
    /** What the guest page and the staff app are told. */
    publicView() {
      const { timezone: _tz, ...c } = read();
      return { ...c, vocab: { allergens: ALLERGENS, milks: MILKS, sweets: SWEETS, tags: FEEDBACK_TAGS } };
    }
  };
}
