export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const icon = (id, cls = '') => `<svg class="ico ${cls}" aria-hidden="true"><use href="#${id}"/></svg>`;

const NUM = new Intl.NumberFormat('ar-JO-u-nu-latn');
export const fmtNum = n => NUM.format(n);
export const fmtMoney = n => `${Number(n).toFixed(2)} د.أ`;

const REL = new Intl.RelativeTimeFormat('ar', { numeric: 'auto' });
const DAY = new Intl.DateTimeFormat('ar-JO-u-nu-latn', { day: 'numeric', month: 'short' });
const CLOCK = new Intl.DateTimeFormat('ar-JO-u-nu-latn', { hour: 'numeric', minute: '2-digit' });

/** "قبل 5 دقائق", "أمس", or a date for anything older than a week. */
export function timeAgo(ts, now = Date.now()) {
  if (!ts) return '—';
  const s = Math.round((ts - now) / 1000);
  const abs = Math.abs(s);
  if (abs < 45) return 'الآن';
  if (abs < 3600) return REL.format(Math.round(s / 60), 'minute');
  if (abs < 86400) return REL.format(Math.round(s / 3600), 'hour');
  if (abs < 7 * 86400) return REL.format(Math.round(s / 86400), 'day');
  return DAY.format(ts);
}
export const clock = ts => CLOCK.format(ts);
export const dayLabel = ts => DAY.format(ts);

/** First letter for an Arabic name, two for a Latin one. */
export function initials(name) {
  const w = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!w.length) return '؟';
  if (/[؀-ۿ]/.test(w[0])) return w[0][0];
  return (w[0][0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase();
}

export function debounce(fn, ms) {
  let t = 0;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

let toastTimer = 0;
export function toast(msg, bad = false) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.toggle('bad', bad);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

export const uuid = () => {
  try { if (crypto.randomUUID) return crypto.randomUUID(); } catch { /* fall through */ }
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
};
