import { $ } from './dom.js';
import { prefs } from './i18n.js';

export let framed = true;
try { framed = window.self !== window.top; } catch (e) { framed = true; }
export const buzz = ms => { if (framed || !prefs.vib) return; try { if (navigator.vibrate) navigator.vibrate(ms || 8); } catch (e) {} };
let toastTimer = 0;
export function toast(msg) {
  const el = $('#toast');
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2300);
}

/* ---------- sound: short synthesised cues, played only after a first tap and only when Sounds is on ---------- */
export const sfx = (() => {
  let ac = null, out = null, noise = null;
  function ensure() {
    if (ac) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      ac = new AC();
      const comp = ac.createDynamicsCompressor();
      comp.threshold.value = -16; comp.knee.value = 14; comp.ratio.value = 5; comp.attack.value = .002; comp.release.value = .18;
      out = ac.createGain(); out.gain.value = .8;
      out.connect(comp); comp.connect(ac.destination);
      noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { ac = null; return false; }
    return true;
  }
  const wake = () => {
    if (!ac || ac.state === 'running' || ac.state === 'closed') return;
    try { const p = ac.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) {}
  };
  function tone(type, f0, f1, dur, vol, at) {
    const t0 = ac.currentTime + (at || 0), o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t0);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    g.gain.setValueAtTime(.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(.012, dur * .25));
    g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
    o.connect(g); g.connect(out); o.start(t0); o.stop(t0 + dur + .03);
  }
  function air(f0, f1, dur, vol, at, q) {
    const t0 = ac.currentTime + (at || 0), s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noise; f.type = 'bandpass'; f.Q.value = q || 1.2;
    f.frequency.setValueAtTime(f0, t0); f.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    g.gain.setValueAtTime(.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + dur * .42);
    g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(out);
    s.start(t0, Math.random() * .4); s.stop(t0 + dur + .03);
  }
  const play = fn => { if (!prefs.sound || !ac) return; wake(); try { fn(); } catch (e) {} };
  return {
    unlock() { if (ensure()) wake(); },
    tap() { play(() => { tone('triangle', 880, 560, .05, .075); tone('sine', 2300, 1700, .025, .018); }); },
    toggle(on) { play(() => { tone('sine', on ? 900 : 1150, on ? 1350 : 760, .075, .07); tone('triangle', on ? 1800 : 1500, 0, .035, .02, .035); }); },
    open() { play(() => { air(450, 2600, .34, .12, 0, 1.1); tone('sine', 392, 587.3, .24, .045); }); },
    close() { play(() => { air(2400, 480, .3, .1, 0, 1.1); tone('sine', 587.3, 370, .2, .035); }); },
    page() { play(() => { tone('sine', 150, 46, .45, .34); tone('triangle', 330, 160, .2, .07); air(260, 4200, .52, .18, 0, .85); tone('sine', 1568, 0, .55, .035, .16); tone('sine', 2093, 0, .5, .022, .22); }); },
    back() { play(() => { air(3800, 300, .42, .14, 0, .85); tone('sine', 220, 80, .32, .17); }); },
    swap(rev) { play(() => { air(rev ? 2800 : 900, rev ? 900 : 2800, .22, .075, 0, 1.5); tone('sine', rev ? 1046.5 : 1318.5, 0, .09, .028, .05); }); },
    flip() { play(() => { air(1300, 3400, .16, .06, 0, 1.6); }); },
    success() { play(() => { [784, 1046.5, 1568].forEach((f, i) => { tone('sine', f, 0, .34, .075, i * .075); tone('sine', f * 2, 0, .16, .016, i * .075); }); }); },
    ready() { play(() => { [0, .62].forEach(o => [880, 1318.5, 1760].forEach((f, i) => { tone('sine', f, 0, .95, .13, o + i * .13); tone('sine', f * 2.005, 0, .4, .028, o + i * .13); })); }); },
    pop() { play(() => { tone('sine', 660, 1320, .12, .09); tone('sine', 1980, 0, .18, .026, .06); }); },
    blip(gold) { play(() => { tone('sine', gold ? 1175 : 988, gold ? 1760 : 1318, .08, gold ? .07 : .05); }); },
    bad() { play(() => { tone('triangle', 196, 98, .22, .12); air(900, 300, .16, .05); }); },
    over() { play(() => { [523.25, 392, 261.6].forEach((f, i) => tone('triangle', f, f * .97, .28, .08, i * .12)); }); }
  };
})();
/* every button and link clicks; switches tick; the first touch unlocks audio */
document.addEventListener('pointerdown', () => sfx.unlock(), { capture: true, passive: true });
document.addEventListener('touchend', () => sfx.unlock(), { capture: true, passive: true });
document.addEventListener('keydown', () => sfx.unlock(), true);
document.addEventListener('click', e => {
  sfx.unlock();
  const el = e.target && e.target.closest ? e.target.closest('button, a[href], [role="button"]') : null;
  if (el && !el.disabled) sfx.tap();
}, true);
document.addEventListener('change', e => { if (e.target && e.target.matches && e.target.matches('.switch')) sfx.toggle(e.target.checked); }, true);
