import { MODE_NAMES, type Mode } from '@shared/staff/modes.ts'
import { usePrefs } from './prefs-context'

/** Shows the café mode in a top bar. Normal opening needs no badge, so it renders nothing. */
export function ModeBadge({ mode }: { mode: Mode }) {
  const { lang } = usePrefs()
  if (mode === 'open') return null
  return <span className={`mode-badge ${mode}`}>{MODE_NAMES[mode][lang === 'ar' ? 0 : 1]}</span>
}
