import { createContext, useCallback, useContext } from 'react'
import { translate, type Dict, type Lang, type Theme } from './strings'

export interface Prefs {
  lang: Lang
  setLang: (l: Lang) => void
  theme: Theme
  setTheme: (t: Theme) => void
}

export const PrefsCtx = createContext<Prefs | null>(null)

export function usePrefs(): Prefs {
  const v = useContext(PrefsCtx)
  if (!v) throw new Error('PrefsProvider is missing')
  return v
}

/** Returns a translate function bound to the current language for one screen's dictionary. */
export function useT<D extends Dict>(dict: D) {
  const { lang } = usePrefs()
  return useCallback((key: keyof D & string, params?: Record<string, string | number>) => translate(dict, lang, key, params), [dict, lang])
}
