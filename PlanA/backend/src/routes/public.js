import { normalizePhone } from '../domain/customers.js';
import { codeText } from '../lib/sms.js';

/** What a guest's phone may call: no key needed, and nothing in here exposes another guest's data. */
export function registerPublicRoutes({ router, cafe, menu, customers, feedback, orders, stats, otp, sendSms, Reply, HttpError, limiter }) {
  const feedbackBurst = limiter({ max: 6, windowMs: 60_000 });
  const feedbackDaily = limiter({ max: 40, windowMs: 24 * 3600_000 });
  const eventBurst = limiter({ max: 60, windowMs: 60_000 });
  const loginBurst = limiter({ max: 8, windowMs: 60_000 });
  const loginDaily = limiter({ max: 60, windowMs: 24 * 3600_000 });
  /* each text message costs money and can pester a stranger: few per number, a few more per address */
  const codePerPhone = limiter({ max: 3, windowMs: 10 * 60_000 });
  const codePerIp = limiter({ max: 10, windowMs: 3600_000 });
  const memberCode = value => {
    const m = String(value || '').toUpperCase();
    if (!/^[A-Z0-9]{6,12}$/.test(m)) throw new HttpError(400, 'invalid member code');
    return m;
  };

  router.route('GET', '/api/health', () => ({ ok: true, time: Date.now() }));

  router.route('GET', '/api/config', () => cafe.publicView());

  router.route('GET', '/api/menu', () => menu.get());

  /* the guest's own card: the stamp count and whether the café knows the card, nothing more */
  router.route('GET', '/api/loyalty/card', ({ query }) => customers.card(memberCode(query.m)));

  /* the guest's own orders, newest first (their card code is the key, like for the stamps) */
  router.route('GET', '/api/loyalty/orders', ({ query }) => ({ orders: orders.historyFor(memberCode(query.m)) }));

  /*
    Sign-in by phone number, in two steps, so only the owner of a number can open its card:
      1. POST /api/loyalty/code   { phone, lang }                 a six-digit code is sent by text message
      2. POST /api/loyalty/login  { phone, code, member }         the right code answers with the card code to use on this phone
    The answer to step 1 is the same for a known and an unknown number, so it does not reveal who is a guest.
  */
  router.route('POST', '/api/loyalty/code', async ({ body, ip }) => {
    const phone = normalizePhone(body?.phone);
    if (!phone) throw new HttpError(400, 'invalid phone number', { code: 'bad-phone' });
    const wait = Math.max(codePerIp.take(ip), codePerPhone.take(phone));
    if (wait) throw new HttpError(429, 'too many codes, try again later', { retryAfter: wait });
    const code = await otp.issue(phone);
    const sent = await sendSms(phone, codeText(body?.lang === 'en' ? 'en' : 'ar', code));
    if (!sent.ok) {
      await otp.revoke(phone);
      console.error('SMS failed:', sent.error);
      throw new HttpError(502, 'could not send the text message', { code: 'sms-failed' });
    }
    return { ok: true, expiresIn: 300 };
  });

  router.route('POST', '/api/loyalty/login', async ({ body, ip }) => {
    const wait = Math.max(loginBurst.take(ip), loginDaily.take(ip));
    if (wait) throw new HttpError(429, 'too many attempts, try again later', { retryAfter: wait });
    const phone = normalizePhone(body?.phone);
    if (!phone) throw new HttpError(400, 'invalid phone number', { code: 'bad-phone' });
    await otp.verify(phone, body?.code);
    const out = await customers.login(phone, body?.member);
    await stats.bump(out.created ? 'signups' : 'logins');
    return out;
  });

  /* the status of this guest's open order: by card, or by table when the page has no card yet */
  router.route('GET', '/api/pager', ({ query }) => orders.pagerFor({ member: query.m ? memberCode(query.m) : '', table: query.table }));

  /* the page was opened at a table / the guest picked their order up */
  router.route('POST', '/api/events', async ({ body, ip }) => {
    const wait = eventBurst.take(ip);
    if (wait) throw new HttpError(429, 'too many requests', { retryAfter: wait });
    const payload = body && typeof body.payload === 'object' && body.payload ? body.payload : {};
    if (body?.type === 'scan') {
      await stats.bump('tableScans');
    } else if (body?.type === 'collected') {
      await orders.collect({ member: memberCode(payload.member), no: payload.no });
    } else {
      throw new HttpError(400, 'unknown event');
    }
    return new Reply(204);
  });

  /* anonymous feedback: no key, strict limits, and the address is used only to count requests */
  router.route('POST', '/api/feedback', async ({ body, ip }) => {
    const wait = Math.max(feedbackBurst.take(ip), feedbackDaily.take(ip));
    if (wait) throw new HttpError(429, 'too many notes, try again later', { retryAfter: wait });
    await feedback.add(body);
    return new Reply(201, { ok: true });
  });
}
