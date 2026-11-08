/* Small cues so a cashier knows a scan or a stamp went through without looking: a short tone and a buzz. */
let ac = null;

function ctx() {
  if (ac) return ac;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try { ac = new AC(); } catch { ac = null; }
  return ac;
}

function tone(freq, start, dur, vol = 0.12) {
  const a = ctx();
  if (!a) return;
  const t0 = a.currentTime + start;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(a.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.03);
}

export function buzz(ms) {
  try { navigator.vibrate?.(ms); } catch { /* not supported */ }
}

export const cue = {
  /** call from a tap so the browser lets audio play later */
  unlock() { const a = ctx(); if (a && a.state === 'suspended') a.resume().catch(() => {}); },
  scan() { tone(1175, 0, 0.09); tone(1568, 0.08, 0.12); buzz(30); },
  success() { [784, 1046.5, 1568].forEach((f, i) => tone(f, i * 0.08, 0.28, 0.1)); buzz([40, 40, 80]); },
  bad() { tone(196, 0, 0.22, 0.14); buzz([120, 60, 120]); }
};
document.addEventListener('pointerdown', () => cue.unlock(), { once: true, capture: true, passive: true });
