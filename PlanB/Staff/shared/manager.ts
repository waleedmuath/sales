import { useSyncExternalStore } from 'react'
import { DEMO } from './demo'

/*
  The manager's PIN, kept for as long as this browser tab is open and then forgotten. The management
  pages ask for it once; the Backend checks it again on every request that reads or changes anything private.
*/
const KEY = 'marouf.system.manager.v1'

export interface ManagerAuth { staffId: string; pin: string }

const DEFAULT_MANAGER: ManagerAuth | null = DEMO ? { staffId: 'st-test-manager', pin: '1234' } : null

function read(): ManagerAuth | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as ManagerAuth) : DEFAULT_MANAGER
  } catch {
    return DEFAULT_MANAGER
  }
}

let current: ManagerAuth | null = read()
const listeners = new Set<() => void>()

export function setManagerAuth(auth: ManagerAuth | null) {
  current = auth
  try {
    if (auth) sessionStorage.setItem(KEY, JSON.stringify(auth))
    else sessionStorage.removeItem(KEY)
  } catch { /* storage blocked: the PIN is then asked for again on reload */ }
  listeners.forEach(l => l())
}

/** Headers that prove who is asking, for the Backend's private reads. */
export function authHeaders(): Record<string, string> {
  return current ? { 'x-staff-id': current.staffId, 'x-pin': current.pin } : {}
}

export const useManagerAuth = () =>
  useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb) } }, () => current)

/** Adds the manager's id and PIN to an event, which the Backend checks again before it changes anything. */
export const withManager = <T extends object>(payload: T): T & Partial<ManagerAuth> => ({ ...payload, ...current })
