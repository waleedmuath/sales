import { createHash, randomBytes, randomInt } from 'node:crypto';
import { HttpError } from '../lib/http.js';
import { safeEqual } from '../lib/security.js';

/*
  One-time sign-in codes. A code is six digits, good for five minutes and five tries, and only a salted hash of
  it is kept (in data/otp.json, so a restart does not strand a guest who is mid-sign-in). Asking for a new code
  replaces the old one, no more often than once every `cooldownMs`.
*/
export const initialOtp = () => ({ codes: {} });

const hash = (phone, code, salt) => createHash('sha256').update(`${salt}:${phone}:${code}`).digest('hex');

export function createOtp({ store, devCode = '', ttlMs = 5 * 60_000, maxTries = 5, cooldownMs = 30_000, now = () => Date.now() }) {
  const sweep = codes => {
    for (const [phone, c] of Object.entries(codes)) if (c.expires < now()) delete codes[phone];
  };

  return {
    /** Makes a code for this phone (digits, international form) and returns it. Throws 429 when asked too soon. */
    async issue(phone) {
      const out = await store.update(data => {
        sweep(data.codes);
        const old = data.codes[phone];
        if (old && now() - old.sentAt < cooldownMs) return { wait: Math.ceil((old.sentAt + cooldownMs - now()) / 1000) };
        const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
        const salt = randomBytes(8).toString('hex');
        data.codes[phone] = { hash: hash(phone, code, salt), salt, expires: now() + ttlMs, tries: 0, sentAt: now() };
        return { code };
      });
      if (out.wait) throw new HttpError(429, 'a code was just sent, wait a moment', { retryAfter: out.wait });
      return out.code;
    },

    /** Forgets the code (the text message could not be sent). */
    async revoke(phone) {
      await store.update(data => { delete data.codes[phone]; });
    },

    /** Passes silently for the right code (which is then used up); throws 410, 403 or 429 otherwise. */
    async verify(phone, code) {
      const given = String(code ?? '').replace(/\D/g, '');
      if (!/^\d{6}$/.test(given)) throw new HttpError(400, 'enter the 6-digit code', { code: 'bad-code' });
      // development only (never set in production): one fixed code that signs in without a text message
      if (devCode && safeEqual(given, devCode)) return;
      const out = await store.update(data => {
        const c = data.codes[phone];
        if (!c || c.expires < now()) { delete data.codes[phone]; return { status: 410 }; }
        if (c.tries >= maxTries) return { status: 429 };
        if (!safeEqual(hash(phone, given, c.salt), c.hash)) { c.tries += 1; return { status: 403, left: maxTries - c.tries }; }
        delete data.codes[phone];
        return { status: 200 };
      });
      if (out.status === 410) throw new HttpError(410, 'code expired, ask for a new one', { code: 'expired' });
      if (out.status === 429) throw new HttpError(429, 'too many wrong codes, ask for a new one later', { code: 'locked' });
      if (out.status === 403) throw new HttpError(403, 'wrong code', { code: 'wrong-code', left: out.left });
    }
  };
}
