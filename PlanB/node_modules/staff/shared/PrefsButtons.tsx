import { usePrefs } from './prefs-context'

const icon = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const

/** Language and theme switches shared by every screen's top bar. */
export function PrefsButtons() {
  const { lang, setLang, theme, setTheme } = usePrefs()
  const ar = lang === 'ar'
  return (
    <>
      <button className="icon-btn" type="button" onClick={() => setLang(ar ? 'en' : 'ar')} aria-label={ar ? 'English' : 'العربية'}>
        <span className="lang-t">{ar ? 'EN' : 'ع'}</span>
      </button>
      <button className="icon-btn" type="button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={ar ? 'تبديل المظهر' : 'Toggle theme'}>
        {theme === 'dark'
          ? <svg {...icon}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
          : <svg {...icon}><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>}
      </button>
    </>
  )
}
