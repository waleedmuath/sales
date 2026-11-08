import { useEffect } from 'react'
import { sendEvent } from './api'

const DEVICE_KEY = 'marouf.system.device.v1'
const PING_MS = 15_000

/** One id per browser, so the dashboard can tell the kitchen tablet from the cashier's. */
function deviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_KEY)
    if (!id) {
      id = `d-${Math.random().toString(36).slice(2, 8)}`
      localStorage.setItem(DEVICE_KEY, id)
    }
    return id
  } catch {
    return `d-${Math.random().toString(36).slice(2, 8)}`
  }
}

/** Reports that this device is showing `screen`, until the screen closes. Null reports nothing. */
export function useHeartbeat(screen: string | null) {
  useEffect(() => {
    if (!screen) return
    const id = deviceId()
    const ping = () => { void sendEvent('device.ping', { id, screen }) }
    ping()
    const timer = setInterval(ping, PING_MS)
    return () => clearInterval(timer)
  }, [screen])
}
