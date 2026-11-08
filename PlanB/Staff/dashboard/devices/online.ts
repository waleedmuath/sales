import { SCREENS } from '../../app/screens'

export interface DeviceInfo { id: string; screen: string; lastSeen: number }

/** A device pings every 15 seconds, so one silent for three pings is gone. */
export const ONLINE_MS = 45_000

export const isOnline = (d: DeviceInfo, serverNow: number) => serverNow - d.lastSeen < ONLINE_MS

/** What a device is showing, by name: one of the system's screens, or display number N running the player. */
export function deviceScreenName(screen: string, i: 0 | 1): string {
  const player = /^screen-(\d+)$/.exec(screen)
  if (player) return i === 0 ? `شاشة عرض ${player[1]}` : `Display ${player[1]}`
  const speaker = /^speaker-(\d+)$/.exec(screen)
  if (speaker) return i === 0 ? `سماعات المنطقة ${speaker[1]}` : `Speakers of zone ${speaker[1]}`
  return SCREENS.find(s => s.id === screen)?.name[i] ?? screen
}
