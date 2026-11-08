import { ALLERGEN_IDS, MILK_IDS, SWEET_IDS } from './vocab.js';

/*
  Reads what a loyalty card holds. The guest's phone shows a QR code with the text

    MC1;m=K7M2Q9XD;n=Omar%20Haddad;b=1990-05-12;a=treenuts,dairy;k=oat;s=less

  (written by Client/src/services/loyalty.js). It is plain ASCII on purpose so a keyboard-style scanner can type
  it. A bare member code, typed by hand or read from the card's back, is accepted too.
*/
export const MEMBER_RE = /^[A-Z0-9]{6,12}$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const cleanText = s => s.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();

function validDate(text) {
  const m = DATE_RE.exec(text);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return y >= 1900 && date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d && date <= new Date();
}

/** Returns { member, name?, birthday?, allergies?, milk?, sweet? } or null when the text is not a card. */
export function parseCard(text) {
  const raw = String(text ?? '').trim();
  if (!raw || raw.length > 400) return null;

  const bare = raw.toUpperCase().replace(/[\s-]/g, '');
  if (!raw.includes(';') && MEMBER_RE.test(bare)) return { member: bare };

  const parts = raw.split(';');
  if (parts[0].trim().toUpperCase() !== 'MC1') return null;
  const f = {};
  for (const part of parts.slice(1)) {
    const i = part.indexOf('=');
    if (i > 0) f[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  const member = String(f.m || '').toUpperCase();
  if (!MEMBER_RE.test(member)) return null;

  const card = { member };
  if (f.n) {
    let name = f.n;
    try { name = decodeURIComponent(f.n); } catch { /* keep it as typed */ }
    name = cleanText(name).slice(0, 60);
    if (name) card.name = name;
  }
  if (f.b && validDate(f.b)) card.birthday = f.b;
  if (f.a !== undefined) card.allergies = [...new Set(f.a.split(',').map(s => s.trim()).filter(id => ALLERGEN_IDS.includes(id)))];
  if (MILK_IDS.includes(f.k)) card.milk = f.k;
  if (SWEET_IDS.includes(f.s)) card.sweet = f.s;
  return card;
}
