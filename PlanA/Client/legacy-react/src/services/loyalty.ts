import qrcode from 'qrcode-generator';
import type { UserProfile } from '../types';
import { storage } from './storage';

/*
  The loyalty card. The phone makes its own member code once and keeps it, and shows it as a QR code.
  The code carries the guest's own details (name, birthday, allergies, milk, sweetness), so the café
  learns them only when the guest chooses to show the card to the cashier:

    MC1;m=K7M2Q9XD;n=Omar%20Haddad;b=1990-05-12;a=treenuts,dairy;k=oat;s=less

  It is plain ASCII on purpose: a keyboard-style scanner types it, and anything else would come out
  wrong on another keyboard layout. The café's reader of this format is system/data/customers/logic.ts.
*/
const MEMBER_KEY = 'marouf.member.v1';
// no 0/O or 1/I, which are easy to misread when a code has to be read aloud or typed
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MEMBER_RE = /^[A-Z0-9]{6,12}$/;

function makeMember(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => ALPHABET[b % ALPHABET.length]).join('');
}

/** This phone's member code, made on first use. */
export function memberId(): string {
  const saved = storage.get<string>(MEMBER_KEY, '');
  if (MEMBER_RE.test(saved)) return saved;
  const id = makeMember();
  storage.set(MEMBER_KEY, id);
  return id;
}

export function cardText(profile: UserProfile, member: string): string {
  const parts = ['MC1', `m=${member}`];
  const name = (profile.name ?? '').trim().slice(0, 60);
  if (name) parts.push(`n=${encodeURIComponent(name)}`);
  if (/^\d{4}-\d{2}-\d{2}$/.test(profile.birthday)) parts.push(`b=${profile.birthday}`);
  if (profile.allergies.length) parts.push(`a=${profile.allergies.join(',')}`);
  if (profile.milk) parts.push(`k=${profile.milk}`);
  if (profile.sweet) parts.push(`s=${profile.sweet}`);
  return parts.join(';');
}

export function qrSvg(text: string): string {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}
