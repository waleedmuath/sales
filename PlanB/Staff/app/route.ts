import { useEffect, useState } from 'react'
import { SCREENS, type ScreenId } from './screens'

/** `screen/3` is the player a physical display runs and `speaker/1` the one a zone's speakers run; they have numbers, so they are not among the fixed screens. */
export type Route = 'home' | ScreenId | `screen/${number}` | `speaker/${number}`

const known: readonly string[] = SCREENS.filter(s => s.ready).map(s => s.id)

const PLAYER = /^(screen|speaker)\/\d{1,2}$/

const read = (): Route => {
  const h = window.location.hash.replace(/^#\/?/, '').split('?')[0]
  if (PLAYER.test(h)) return h as Route
  return known.includes(h) ? (h as Route) : 'home'
}

/** Hash routing keeps the build static: each device opens its own screen, e.g. `#/kitchen`. */
export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(read)
  useEffect(() => {
    const on = () => setRoute(read())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
}
