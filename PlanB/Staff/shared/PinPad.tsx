import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useT } from './prefs-context'

const S = {
  clear: ['مسح', 'Clear'],
  cancel: ['إلغاء', 'Cancel'],
  digit: ['رقم', 'Digit']
} as const

const LENGTH = 4
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back'] as const

interface Props {
  title: string
  subtitle?: ReactNode
  /** Resolves null when the PIN was accepted, or a message to show when it was not. */
  onSubmit: (pin: string) => Promise<string | null>
  onCancel: () => void
}

/** A touch keypad in a dialog. It submits by itself on the fourth digit and clears after a wrong one. */
export function PinPad({ title, subtitle, onSubmit, onCancel }: Props) {
  const t = useT(S)
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const press = useCallback((k: string) => {
    if (busy) return
    setError(null)
    if (k === 'clear') setPin('')
    else if (k === 'back') setPin(p => p.slice(0, -1))
    else setPin(p => (p.length < LENGTH ? p + k : p))
  }, [busy])

  // the fourth digit sends the PIN
  useEffect(() => {
    if (pin.length !== LENGTH || busy) return
    setBusy(true)
    void onSubmit(pin).then(err => {
      setPin('')
      if (err) setError(err)
      setBusy(false)
    })
  }, [pin, busy, onSubmit])

  // a physical keyboard works too
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      // typing in a field beside the pad (a reason, a note) is not the PIN
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) { if (e.key === 'Escape') onCancel(); return }
      if (/^\d$/.test(e.key)) press(e.key)
      else if (e.key === 'Backspace') press('back')
      else if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [press, onCancel])

  return (
    <div className="scrim" role="presentation" onClick={onCancel}>
      <div className="modal pad" role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}>
        <h2>{title}</h2>
        {subtitle && <p className="pad-sub">{subtitle}</p>}
        <div className="dots" aria-hidden="true">
          {Array.from({ length: LENGTH }, (_, i) => <i key={i} className={i < pin.length ? 'on' : ''} />)}
        </div>
        <p className={`pad-err${error ? ' show' : ''}`} role="alert">{error ?? ' '}</p>
        <div className="keys">
          {KEYS.map(k => (
            <button key={k} type="button" className={`key${k === 'clear' || k === 'back' ? ' fn' : ''}`} disabled={busy} onClick={() => press(k)} aria-label={k === 'clear' ? t('clear') : k === 'back' ? '⌫' : `${t('digit')} ${k}`}>
              {k === 'clear' ? t('clear') : k === 'back' ? '⌫' : k}
            </button>
          ))}
        </div>
        <button type="button" className="btn ghost pad-cancel" onClick={onCancel}>{t('cancel')}</button>
      </div>
    </div>
  )
}
