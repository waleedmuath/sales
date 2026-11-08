import { useMemo } from 'react'
import { nowPlaying } from '@shared/signage/timeline.ts'
import type { SignageState } from '@shared/signage/types.ts'
import { ContentView } from '../../shared/signage/ContentView'
import { useNow } from '../../shared/useNow'
import { usePolled } from '../../shared/usePolled'
import { CustomerDisplay } from './CustomerDisplay'
import './player.css'

/**
 * What a physical screen runs: `#/screen/<number>`. It asks the Backend for its playlist and works out
 * what to show from the clock alone, so the control page's preview and every device agree, and a
 * screen that reloads picks up in the right place.
 */
export function Player({ n }: { n: number }) {
  const { data } = usePolled<SignageState>('api/signage', 4000)
  // the Backend's clock decides, whatever this device's clock says
  const skew = useMemo(() => (data ? data.now - Date.now() : 0), [data])
  const now = useNow(500) + skew

  if (!data) return <div className="player" />

  const screen = data.screens.find(s => s.id === n)
  if (!screen) return <div className="player"><p className="player-note">Screen {n} is not set up · الشاشة {n} غير معرّفة</p></div>
  if (!screen.enabled) return <div className="player"><span className="player-off">{n}</span></div>

  const playing = nowPlaying(screen, data.contents, now)
  return (
    <div className="player">
      {playing
        ? <ContentView key={`${playing.slot.entry.id}-${playing.slot.round}-${playing.pass}`} content={playing.slot.content} elapsed={playing.elapsed} orders={<CustomerDisplay quiet />} />
        : <p className="player-note">No content · لا يوجد محتوى</p>}
      {now < data.identifyUntil && (
        <div className="player-id"><b>{n}</b><span>{screen.name}</span></div>
      )}
    </div>
  )
}
