import { storage } from './storage';
import { DEMO } from './demo';

/*
  The guest's connection to the Backend (see Backend/network.config.ts): every call goes to /api on
  the address the app was opened from, with the guest's session once they have signed in with their
  phone. The session is kept on the phone, so the next visit is already signed in.
*/

export const TOKEN_KEY = 'marouf.session.v1';

export const getToken = (): string | null => storage.get<string | null>(TOKEN_KEY, DEMO ? 'dev-customer-token' : null);
export const setToken = (t: string | null) => (t ? storage.set(TOKEN_KEY, t) : storage.remove(TOKEN_KEY));

export class ApiError extends Error {
  status: number;
  body: Record<string, unknown>;
  constructor(status: number, body: Record<string, unknown>) {
    super(String(body.error ?? status));
    this.status = status;
    this.body = body;
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(path, {
      method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
      headers: { ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000)
    });
  } catch {
    throw new ApiError(0, { error: 'offline' });
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  // a session the Backend no longer knows (signed out elsewhere, expired): sign in again
  if (res.status === 401 && token) setToken(null);
  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}
