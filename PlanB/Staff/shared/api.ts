/*
  Client of the Backend (see Backend/network.config.ts). Every call goes to /api on the same address
  the screens are served from, carrying this device's pairing token. A screen that polls sends back the
  version it already has (ETag), and an unchanged branch answers 304 with nothing to download.
*/
import { DEMO } from './demo'

const TIMEOUT_MS = 8000
const TOKEN_KEY = 'planb.staff.device.v1'

export interface DevicePairing { token: string; deviceId: string; purpose: string; branch: { id: string; ar: string; en: string } }

const DEFAULT_PAIRING: DevicePairing | null = !DEMO ? null : {
  token: 'dev-staff-token',
  deviceId: 'dev-screen',
  purpose: 'screen',
  branch: { id: 'test', ar: 'فرع التجربة', en: 'Test branch' }
}

export function getPairing(): DevicePairing | null {
  try {
    const raw = localStorage.getItem(TOKEN_KEY)
    return raw ? (JSON.parse(raw) as DevicePairing) : DEFAULT_PAIRING
  } catch {
    return DEFAULT_PAIRING
  }
}

export function setPairing(p: DevicePairing | null) {
  try {
    if (p) localStorage.setItem(TOKEN_KEY, JSON.stringify(p))
    else localStorage.removeItem(TOKEN_KEY)
  } catch { /* storage blocked: the device pairs again on reload */ }
}

const url = (path: string) => (path.startsWith('/') ? path : `/${path}`)

function headers(extra?: Record<string, string>): Record<string, string> {
  const p = getPairing()
  return { ...(p ? { Authorization: `Bearer ${p.token}` } : {}), ...extra }
}

/** The pairing was revoked (the owner removed this device): forget it, so the screen asks to pair again. */
function unpaired(status: number) {
  if (status === 401 && getPairing()) {
    setPairing(null)
    window.location.reload()
  }
}

const cache = new Map<string, { etag: string; body: unknown }>()

export async function getJson<T>(path: string, extra?: Record<string, string>): Promise<T> {
  const key = url(path) + JSON.stringify(extra ?? {})
  const known = cache.get(key)
  const res = await fetch(url(path), { cache: 'no-store', headers: headers({ ...extra, ...(known ? { 'If-None-Match': known.etag } : {}) }), signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (res.status === 304 && known) return known.body as T
  if (!res.ok) {
    unpaired(res.status)
    throw new Error(`${path} ${res.status}`)
  }
  const body = (await res.json()) as T
  const etag = res.headers.get('ETag')
  if (etag) cache.set(key, { etag, body })
  return body
}

async function post(path: string, body: unknown): Promise<Response> {
  return fetch(url(path), { method: 'POST', headers: headers({ 'Content-Type': 'application/json' }), body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS) })
}

/** Sends one event to the Backend and returns its answer, or null when it refused or is unreachable. */
export async function postEvent<T = unknown>(type: string, payload: object): Promise<T | null> {
  try {
    const res = await post('/api/events', { type, payload })
    unpaired(res.status)
    return res.ok ? ((await res.json()) as T) : null
  } catch {
    return null
  }
}

export async function sendEvent(type: string, payload: object): Promise<boolean> {
  return (await postEvent(type, payload)) !== null
}

/** Like postEvent, but keeps the HTTP status (0 when unreachable) so a screen can say why it was refused. */
export async function callEvent<T = unknown>(type: string, payload: object): Promise<{ status: number; body: T | null }> {
  try {
    const res = await post('/api/events', { type, payload })
    unpaired(res.status)
    return { status: res.status, body: (await res.json().catch(() => null)) as T | null }
  } catch {
    return { status: 0, body: null }
  }
}

/** Uploads a file as the request body (pictures and videos for the screens). */
export async function upload(path: string, file: File, extra?: Record<string, string>): Promise<{ status: number; body: { src?: string; error?: string } | null }> {
  try {
    const res = await fetch(url(path), { method: 'POST', headers: headers({ 'Content-Type': file.type || 'application/octet-stream', ...extra }), body: file })
    return { status: res.status, body: await res.json().catch(() => null) }
  } catch {
    return { status: 0, body: null }
  }
}

/** Pairs this device with a branch using the code from Admin or the manager's devices page. */
export async function pair(code: string, label: string): Promise<DevicePairing | string> {
  try {
    const res = await post('/api/devices/pair', { code, label })
    const body = (await res.json().catch(() => ({}))) as Partial<DevicePairing> & { error?: string }
    if (!res.ok || !body.token) return body.error ?? `error ${res.status}`
    const p = { token: body.token, deviceId: body.deviceId!, purpose: body.purpose!, branch: body.branch! }
    setPairing(p)
    return p
  } catch {
    return 'offline'
  }
}
