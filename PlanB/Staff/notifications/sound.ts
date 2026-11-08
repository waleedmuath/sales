/*
  Alert tones, synthesised with the Web Audio API so there are no sound files to ship.
  Browsers keep audio locked until the page has had a tap or key press: call unlockAudio() from one.
*/
export type Tone = 'new' | 'cancelled' | 'ready' | 'late' | 'call'

let ac: AudioContext | null = null

function context(): AudioContext | null {
  if (ac) return ac
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  try { ac = new Ctor() } catch { ac = null }
  return ac
}

export const audioRunning = () => ac?.state === 'running'

/** Resolves true once sound can play. */
export async function unlockAudio(): Promise<boolean> {
  const c = context()
  if (!c) return false
  try { if (c.state !== 'running') await c.resume() } catch { return false }
  return c.state === 'running'
}

function note(c: AudioContext, freq: number, at: number, dur: number, peak: number) {
  const osc = c.createOscillator()
  const gain = c.createGain()
  osc.type = 'sine'
  osc.frequency.value = freq
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.02)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  osc.connect(gain).connect(c.destination)
  osc.start(at)
  osc.stop(at + dur + 0.05)
}

const TONES: Record<Tone, { freq: number[]; step: number; dur: number }> = {
  new: { freq: [880, 1175, 1480], step: 0.14, dur: 0.5 },
  cancelled: { freq: [392, 294], step: 0.2, dur: 0.6 },
  ready: { freq: [660, 880], step: 0.16, dur: 0.45 },
  late: { freq: [523, 523, 523], step: 0.22, dur: 0.18 },
  call: { freq: [988, 784, 988], step: 0.15, dur: 0.3 }
}

export function playTone(kind: Tone): void {
  const c = context()
  if (!c || c.state !== 'running') return
  const t = TONES[kind]
  const t0 = c.currentTime + 0.01
  t.freq.forEach((f, i) => note(c, f, t0 + i * t.step, t.dur, 0.28))
}
