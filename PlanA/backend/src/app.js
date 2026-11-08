import path from 'node:path';
import { createRouter } from './lib/router.js';
import { HttpError, clientIp, readJson, send } from './lib/http.js';
import { createLimiter } from './lib/ratelimit.js';
import { safeEqual } from './lib/security.js';
import { JsonStore } from './lib/store.js';
import { BACKEND_DIR, CONFIG_DIR } from './env.js';
import { createCafe } from './domain/cafe.js';
import { createCustomers, initialCustomers } from './domain/customers.js';
import { createFeedback, initialFeedback } from './domain/feedback.js';
import { createMenu, initialMenu } from './domain/menu.js';
import { createOrders, initialOrders } from './domain/orders.js';
import { createOtp, initialOtp } from './domain/otp.js';
import { createStats, initialStats } from './domain/stats.js';
import { createSmsSender } from './lib/sms.js';
import { registerPublicRoutes } from './routes/public.js';
import { registerStaffRoutes } from './routes/staff.js';

/** Replies with a specific status from inside a handler (handlers that just return a value answer 200). */
export class Reply {
  constructor(status, body) {
    this.status = status;
    this.body = body;
  }
}

/** Builds the domain services over their files in `env.dataDir`. Separate from the HTTP layer so tests can use it. */
export function createServices(env, { now = () => Date.now(), sendSms = createSmsSender(env) } = {}) {
  const cafe = createCafe(path.join(CONFIG_DIR, 'cafe.json'));
  const file = name => path.join(env.dataDir, name);
  const stats = createStats({ store: new JsonStore(file('stats.json'), initialStats), timeZone: cafe.timeZone, now });
  const customers = createCustomers({ store: new JsonStore(file('customers.json'), initialCustomers), stats, goal: cafe.goal, welcome: cafe.welcome, timeZone: cafe.timeZone, now });
  const menu = createMenu({ store: new JsonStore(file('menu.json'), initialMenu(path.join(BACKEND_DIR, 'seed', 'menu.json'))), now });
  return {
    cafe,
    stats,
    customers,
    sendSms,
    otp: createOtp({ store: new JsonStore(file('otp.json'), initialOtp), devCode: env.devOtp || '', now }),
    menu,
    feedback: createFeedback({ store: new JsonStore(file('feedback.json'), initialFeedback), stats, now }),
    orders: createOrders({ store: new JsonStore(file('orders.json'), initialOrders), customers, menu, stats, timeZone: cafe.timeZone, now })
  };
}

/** The API: returns `handle(req, res, url)` for every path under /api. */
export function createApi(env, services) {
  const router = createRouter();
  const authFailures = createLimiter({ max: 10, windowMs: 60_000 });
  const overall = createLimiter({ max: 600, windowMs: 60_000 });

  /* 'admin' may do everything; with no ADMIN_KEY set the staff key is the admin key too */
  function roleOf(req) {
    const m = /^Bearer\s+(.+)$/i.exec(String(req.headers.authorization || ''));
    if (!m) return null;
    const key = m[1].trim();
    if (env.adminKey && safeEqual(key, env.adminKey)) return 'admin';
    if (env.staffKey && safeEqual(key, env.staffKey)) return env.adminKey ? 'staff' : 'admin';
    return null;
  }

  const ctx = { env, ...services, router, Reply, HttpError, limiter: createLimiter };
  registerPublicRoutes(ctx);
  registerStaffRoutes(ctx);

  return async function handle(req, res, url) {
    const ip = clientIp(req, env.trustCloudflare);
    try {
      const wait = overall.take(ip);
      if (wait) throw new HttpError(429, 'too many requests', { retryAfter: wait });

      const { route, params, allowed } = router.match(req.method, url.pathname);
      if (!route) {
        if (allowed.length) throw new HttpError(405, 'method not allowed', { allow: allowed.join(', ') });
        throw new HttpError(404, 'not found');
      }

      const need = route.options.auth;
      const role = roleOf(req);
      if (need) {
        if (!role) {
          const w = authFailures.take(ip);
          if (w) throw new HttpError(429, 'too many failed attempts', { retryAfter: w });
          throw new HttpError(401, 'sign in with the staff key');
        }
        if (need === 'admin' && role !== 'admin') throw new HttpError(403, 'this needs the manager key');
      }

      const body = ['POST', 'PUT', 'PATCH'].includes(req.method) && route.options.body !== false
        ? await readJson(req, route.options.limit || 32 * 1024)
        : undefined;
      const query = Object.fromEntries(url.searchParams);
      const out = await route.handler({ req, res, params, query, body, role, ip });

      if (out instanceof Reply) send(res, out.status, out.body);
      else if (out === undefined) send(res, 204);
      else send(res, 200, out);
    } catch (err) {
      if (err instanceof HttpError) {
        const headers = {};
        if (err.extra.retryAfter) headers['Retry-After'] = String(err.extra.retryAfter);
        if (err.extra.allow) headers.Allow = err.extra.allow;
        const { retryAfter: _r, allow: _a, ...extra } = err.extra;
        send(res, err.status, { error: err.message, ...extra }, headers);
        return;
      }
      console.error('Unhandled error on', req.method, url.pathname, err);
      send(res, 500, { error: 'server error' });
    }
  };
}
