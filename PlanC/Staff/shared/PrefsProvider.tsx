import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { PrefsCtx, type Prefs } from './prefs-context'
import type { Lang, Theme } from './strings'

const UI_KEY = 'marouf.system.ui.v1'

function load(): { lang: Lang; theme: Theme } {
  const fallback = { lang: 'ar' as Lang, theme: 'dark' as Theme }
  try {
    const raw = localStorage.getItem(UI_KEY)
    return raw ? { ...fallback, ...(JSON.parse(raw) as Partial<typeof fallback>) } : fallback
  } catch {
    return fallback
  }
}

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [ui, setUi] = useState(load)

  useEffect(() => {
    const root = document.documentElement
    root.setAttribute('lang', ui.lang)
    root.setAttribute('dir', ui.lang === 'ar' ? 'rtl' : 'ltr')
    root.setAttribute('data-theme', ui.theme)
    try { localStorage.setItem(UI_KEY, JSON.stringify(ui)) } catch { /* storage full or blocked */ }
  }, [ui])

  const value = useMemo<Prefs>(() => ({
    lang: ui.lang, setLang: lang => setUi(u => ({ ...u, lang })),
    theme: ui.theme, setTheme: theme => setUi(u => ({ ...u, theme }))
  }), [ui])

  return <PrefsCtx.Provider value={value}>{children}</PrefsCtx.Provider>
}
