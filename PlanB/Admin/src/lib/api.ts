/*
  The owner's connection to the Backend (Backend/network.config.ts): every call goes to /api/admin on
  the address Admin is served from, with the owner's session. The session comes from signing in with an
  owner's phone number and an SMS code, and is kept in this browser until it expires or is signed out.
*/
import { DEMO } from './demo'

const KEY = 'planb.admin.session.v1'
const NONE = DEMO ? 'dev-owner-token' : null

export const getToken = (): string | null => { try { return localStorage.getItem(KEY) || NONE } catch { return NONE } }
export const setToken = (t: string | null) => { try { if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY) } catch { /* storage blocked */ } }

export class ApiError extends Error {
  status: number
  body: Record<string, unknown>
  constructor(status: number, body: Record<string, unknown>) {
    super(String(body.error ?? status))
    this.status = status
    this.body = body
  }
}

const listeners = new Set<() => void>()
/** Called when the Backend no longer accepts the session, so the console shows the sign-in again. */
export const onSignedOut = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }

export async function api<T>(path: string, init: { method?: string; body?: unknown; raw?: BodyInit; type?: string } = {}): Promise<T> {
  const token = getToken()
  let res: Response
  try {
    res = await fetch(path, {
      method: init.method ?? (init.body !== undefined || init.raw ? 'POST' : 'GET'),
      headers: {
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : init.type ? { 'Content-Type': init.type } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: init.raw ?? (init.body === undefined ? undefined : JSON.stringify(init.body)),
      cache: 'no-store',
      signal: AbortSignal.timeout(20_000)
    })
  } catch {
    throw new ApiError(0, { error: 'offline' })
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (res.status === 401 && token) { setToken(null); listeners.forEach(l => l()) }
  if (!res.ok) throw new ApiError(res.status, body)
  return body as T
}
