import { session } from './session.js';

/*
  The staff app's link to the café server (PlanA/backend). The address comes from VITE_API_URL in
  backend/config/.env; left empty, requests go to the page's own address (the dev proxy, or the server itself).
*/
const BASE = String(import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(status, message, data) {
    super(message);
    this.status = status;
    this.data = data || {};
    this.code = this.data.code || '';
  }
}

const MESSAGES = {
  0: 'تعذّر الاتصال بالخادم. تأكد من الشبكة وحاول مجدداً.',
  401: 'انتهت الجلسة أو المفتاح غير صحيح.',
  403: 'هذا الإجراء يحتاج مفتاح المدير.',
  404: 'غير موجود.',
  429: 'محاولات كثيرة، انتظر قليلاً ثم حاول مجدداً.'
};

async function call(method, path, body, { key = session.key(), timeout = 12000 } = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      signal: ctl.signal
    });
  } catch {
    throw new ApiError(0, MESSAGES[0]);
  } finally {
    clearTimeout(timer);
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && key === session.key()) session.clear();
    throw new ApiError(res.status, MESSAGES[res.status] || (data && data.error) || `خطأ ${res.status}`, data);
  }
  return data;
}

const qs = params => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '' && v !== 0 && v !== false) p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const api = {
  /** Checks a key without storing it; resolves with the role. */
  async login(key) {
    const out = await call('GET', '/api/auth/whoami', undefined, { key });
    return out.role;
  },
  config: () => call('GET', '/api/config'),
  stats: () => call('GET', '/api/loyalty/stats'),

  scan: code => call('POST', '/api/loyalty/scan', { code }),
  purchase: body => call('POST', '/api/loyalty/purchase', body),
  redeem: member => call('POST', '/api/loyalty/redeem', { member }),
  undo: (member, entryId) => call('POST', '/api/loyalty/undo', { member, entryId }),
  customers: (params = {}) => call('GET', `/api/loyalty/customers${qs(params)}`),
  customer: member => call('GET', `/api/loyalty/customers/${encodeURIComponent(member)}`),
  deleteCustomer: member => call('DELETE', `/api/loyalty/customers/${encodeURIComponent(member)}`),

  createOrder: body => call('POST', '/api/orders', body),
  orders: (params = {}) => call('GET', `/api/orders${qs(params)}`),
  setOrderStatus: (id, status) => call('POST', `/api/orders/${encodeURIComponent(id)}/status`, { status }),
  cancelOrder: id => call('POST', `/api/orders/${encodeURIComponent(id)}/cancel`, {}),

  menu: () => call('GET', '/api/menu'),
  saveMenu: (rev, categories) => call('PUT', '/api/menu', { rev, categories }),

  feedback: (params = {}) => call('GET', `/api/feedback${qs(params)}`),
  feedbackSummary: () => call('GET', '/api/feedback/summary'),
  setRead: (id, read) => call('PATCH', `/api/feedback/${encodeURIComponent(id)}`, { read }),
  markAllRead: () => call('POST', '/api/feedback/read-all', {}),
  deleteFeedback: id => call('DELETE', `/api/feedback/${encodeURIComponent(id)}`)
};
