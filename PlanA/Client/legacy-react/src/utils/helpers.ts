import type { Language } from '../types';

export const pad2 = (n: number | string): string => String(n).padStart(2, '0');

export const esc = (s: string | number): string =>
  String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));

export const fmtT = (s: number): string =>
  `${Math.floor(s / 60)}:${pad2(Math.floor(s % 60))}`;

export function mulberry32(a: number) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateBarcodeSvg(seed: number): string {
  const r = mulberry32(seed * 7919 + 13);
  let x = 0;
  let out = '';
  const bar = (w: number) => {
    out += `<rect x="${x}" width="${w}" height="48" fill="currentColor"/>`;
    x += w;
  };

  bar(2);
  x += 1;
  bar(1);
  x += 2;
  while (x < 112) {
    bar(1 + Math.floor(r() * 3));
    x += 1 + Math.floor(r() * 2);
  }
  bar(1);
  x += 1;
  bar(2);

  return `<svg class="lc-bars" viewBox="0 0 ${x} 48" preserveAspectRatio="none" aria-hidden="true">${out}</svg>`;
}

export function initials(name: string | null): string {
  const w = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!w.length) return '?';
  if (/[؀-ۿ]/.test(w[0])) return w[0][0];
  return (w[0][0] + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase();
}

export function countWord(n: number, en1: string, enN: string, ar: [string, string, string, string], lang: Language): string {
  if (lang !== 'ar') {
    return n === 1 ? en1 : enN.replace('{n}', String(n));
  }
  const r = n % 100;
  return (n === 1 ? ar[0] : n === 2 ? ar[1] : (r >= 3 && r <= 10 ? ar[2] : ar[3])).replace('{n}', String(n));
}

export function joinList(arr: string[], lang: Language): string {
  return arr.join(lang === 'ar' ? '، ' : ', ');
}

export function listWords(arr: string[], lang: Language): string {
  if (arr.length <= 1) return arr[0] || '';
  if (lang === 'ar') {
    return arr.slice(0, -1).join('، ') + ' و' + arr[arr.length - 1];
  }
  return arr.slice(0, -1).join(', ') + ' and ' + arr[arr.length - 1];
}

export function buzz(ms: number = 8, enabled: boolean = true) {
  if (!enabled) return;
  try {
    if (typeof window !== 'undefined' && window.navigator && window.navigator.vibrate) {
      window.navigator.vibrate(ms);
    }
  } catch {}
}
