import { MEMBER_RE, parseCard } from '../domain/card.js';

const int = (value, fallback, { min = 0, max = 1000 } = {}) => {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/** Everything behind the staff key: scanning, purchases, customers, pager (cashier) and menu, feedback (manager). */
export function registerStaffRoutes({ router, customers, menu, feedback, orders, stats, cafe, Reply, HttpError }) {
  const cashier = { auth: 'staff' };
  const manager = { auth: 'admin' };

  const member = value => {
    const m = String(value ?? '').toUpperCase();
    if (!MEMBER_RE.test(m)) throw new HttpError(400, 'invalid member code');
    return m;
  };

  router.route('GET', '/api/auth/whoami', ({ role }) => ({ role }), cashier);

  /* ---------- loyalty ---------- */
  /* reads a card (the QR's text, or a typed member code) and opens the customer */
  router.route('POST', '/api/loyalty/scan', async ({ body }) => {
    const card = parseCard(body?.code);
    if (!card) throw new HttpError(422, 'this is not a Marouf loyalty card', { code: 'not-a-card' });
    return customers.scan(card);
  }, cashier);

  router.route('POST', '/api/loyalty/purchase', async ({ body, role }) => {
    const out = await customers.purchase(member(body?.member), {
      amount: body?.amount,
      note: body?.note,
      requestId: body?.requestId,
      force: body?.force === true,
      by: role
    });
    return new Reply(out.replayed ? 200 : 201, out);
  }, cashier);

  router.route('POST', '/api/loyalty/redeem', ({ body, role }) => customers.redeem(member(body?.member), { by: role }), cashier);

  router.route('POST', '/api/loyalty/undo', ({ body }) => customers.undo(member(body?.member), String(body?.entryId || '')), cashier);

  router.route('GET', '/api/loyalty/customers', ({ query }) => customers.list({
    q: String(query.q || '').slice(0, 60),
    limit: int(query.limit, 50, { min: 1, max: 200 }),
    offset: int(query.offset, 0, { max: 1_000_000 })
  }), cashier);

  router.route('GET', '/api/loyalty/customers/:member', ({ params }) => customers.get(member(params.member)), cashier);

  router.route('DELETE', '/api/loyalty/customers/:member', async ({ params }) => {
    await customers.remove(member(params.member));
    return new Reply(204);
  }, manager);

  router.route('GET', '/api/loyalty/stats', () => ({
    customers: customers.count(),
    goal: cafe.goal(),
    today: stats.today(),
    activeOrders: orders.activeCount(),
    unreadFeedback: feedback.summary().unread
  }), cashier);

  /* ---------- orders and the pager ---------- */
  /* one action: the order joins the board and the guest's history, the card gets its stamp, the pager starts */
  router.route('POST', '/api/orders', async ({ body, role }) => {
    const out = await orders.create({
      member: member(body?.member), table: body?.table, items: body?.items, note: body?.note, requestId: body?.requestId, by: role
    });
    return new Reply(out.replayed ? 200 : 201, out);
  }, cashier);

  router.route('GET', '/api/orders', ({ query }) => orders.list({
    active: query.all !== '1',
    member: query.member ? member(query.member) : '',
    limit: int(query.limit, 50, { min: 1, max: 200 })
  }), cashier);

  /* received -> preparing -> ready (rings the guest's pager) -> done */
  router.route('POST', '/api/orders/:id/status', ({ params, body }) => orders.setStatus(params.id, body?.status), cashier);

  router.route('POST', '/api/orders/:id/cancel', async ({ params }) => {
    const order = await orders.cancel(params.id);
    return { order, customer: customers.get(order.member) };
  }, cashier);

  /* ---------- menu ---------- */
  router.route('PUT', '/api/menu', ({ body }) => {
    if (!Number.isInteger(body?.rev)) throw new HttpError(400, 'rev (the revision you started from) is required');
    return menu.save(body.rev, body);
  }, { ...manager, limit: 256 * 1024 });

  /* ---------- feedback ---------- */
  router.route('GET', '/api/feedback', ({ query }) => feedback.list({
    unread: query.unread === '1',
    rating: int(query.rating, 0, { max: 5 }),
    limit: int(query.limit, 30, { min: 1, max: 100 }),
    before: int(query.before, 0, { max: Number.MAX_SAFE_INTEGER })
  }), manager);

  router.route('GET', '/api/feedback/summary', () => feedback.summary(), manager);

  router.route('POST', '/api/feedback/read-all', () => feedback.markAllRead(), manager);

  router.route('PATCH', '/api/feedback/:id', ({ params, body }) => feedback.setRead(params.id, body?.read !== false), manager);

  router.route('DELETE', '/api/feedback/:id', async ({ params }) => {
    await feedback.remove(params.id);
    return new Reply(204);
  }, manager);
}
