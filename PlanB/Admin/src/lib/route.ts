import { useCallback, useEffect, useState } from 'react'

/** Every page the owner can open. The four tabs at the bottom are home, items, restock and more; the rest open from "more". */
export const ROUTES = ['home', 'items', 'more', 'branches', 'overview', 'reports', 'insights', 'feedback', 'menu', 'appearance', 'customers', 'messages', 'audit', 'restock', 'fotara', 'settings'] as const
/** Pages reached from another page, not from the menu: a branch's setup is #/setup/<id>. */
const HIDDEN = ['setup'] as const
export type Route = (typeof ROUTES)[number] | (typeof HIDDEN)[number]

const ALL: readonly string[] = [...ROUTES, ...HIDDEN]

/** `#/branches/<id>` is the branches page showing one branch, so the part after the page name is kept apart. */
const read = (): { route: Route; param: string } => {
  const [page, ...rest] = window.location.hash.replace(/^#\/?/, '').split('/')
  return { route: ALL.includes(page) ? (page as Route) : 'home', param: rest.join('/') }
}

/** Hash routing keeps the build static: it works from any folder or file server. */
export function useRoute(): [Route, (r: Route, param?: string) => void, string] {
  const [at, setAt] = useState(read)
  useEffect(() => {
    const on = () => setAt(read())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  const go = useCallback((r: Route, param?: string) => { window.location.hash = param ? `/${r}/${param}` : `/${r}` }, [])
  return [at.route, go, at.param]
}
