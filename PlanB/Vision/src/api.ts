import type { CameraReport } from '@shared/cameras/types.ts'

/*
  The camera's connection to the Backend: it is paired with its branch once (a camera code from Admin
  or the manager's devices page), then sends what it counts. Never a picture.
*/
import { DEMO } from './demo'

const KEY = 'planb.vision.device.v1'

export interface Pairing { token: string; deviceId: string; branch: { id: string; ar: string; en: string } }
export interface BranchInfo { id: string; ar: string; en: string; tables: { id: string; seats: number }[] }

const DEFAULT_VISION_PAIRING: Pairing | null = !DEMO ? null : {
  token: 'dev-camera-token',
  deviceId: 'dev-camera',
  branch: { id: 'test', ar: 'فرع التجربة', en: 'Test branch' }
}

export function getPairing(): Pairing | null {
  try { const raw = localStorage.getItem(KEY); return raw ? (JSON.parse(raw) as Pairing) : DEFAULT_VISION_PAIRING } catch { return DEFAULT_VISION_PAIRING }
}
export const forget = () => { try { localStorage.removeItem(KEY) } catch { /* blocked */ } }

export async function pair(code: string, label: string): Promise<Pairing | string> {
  try {
    const res = await fetch('/api/devices/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, label }) })
    const body = (await res.json().catch(() => ({}))) as Partial<Pairing> & { purpose?: string; error?: string }
    if (!res.ok || !body.token) return body.error ?? `error ${res.status}`
    if (body.purpose !== 'camera') return 'not a camera code'
    const p = { token: body.token, deviceId: body.deviceId!, branch: body.branch! }
    try { localStorage.setItem(KEY, JSON.stringify(p)) } catch { /* paired for this visit only */ }
    return p
  } catch {
    return 'offline'
  }
}

const auth = () => ({ Authorization: `Bearer ${getPairing()?.token ?? ''}` })

export async function branch(): Promise<BranchInfo> {
  const res = await fetch('/api/branch', { headers: auth(), cache: 'no-store' })
  if (res.status === 401) { forget(); throw new Error('unpaired') }
  if (!res.ok) throw new Error(String(res.status))
  return (await res.json()) as BranchInfo
}

/** Sends one report; resolves false when it did not go (it is retried with the same seq next time). */
export async function report(r: CameraReport): Promise<boolean> {
  try {
    const res = await fetch('/api/camera/report', { method: 'POST', headers: { 'Content-Type': 'application/json', ...auth() }, body: JSON.stringify(r), signal: AbortSignal.timeout(8000) })
    if (res.status === 401) forget()
    return res.ok
  } catch {
    return false
  }
}
