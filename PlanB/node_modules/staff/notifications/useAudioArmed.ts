import { useEffect, useState } from 'react'
import { audioRunning, unlockAudio } from './sound'

/** True once the first tap or key press has unlocked sound. Until then a screen should ask for one. */
export function useAudioArmed(): boolean {
  const [armed, setArmed] = useState(audioRunning)

  useEffect(() => {
    if (armed) return
    const arm = () => { void unlockAudio().then(ok => { if (ok) setArmed(true) }) }
    window.addEventListener('pointerdown', arm)
    window.addEventListener('keydown', arm)
    return () => {
      window.removeEventListener('pointerdown', arm)
      window.removeEventListener('keydown', arm)
    }
  }, [armed])

  return armed
}
