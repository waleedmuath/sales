// Web Audio API Synthesizer for tactile iOS-grade sound effects
class SoundEffects {
  private ac: AudioContext | null = null;
  private out: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private enabled: boolean = true;

  constructor() {
    // Lazy initialize on first interaction
  }

  public setEnabled(val: boolean) {
    this.enabled = val;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  private ensure(): boolean {
    if (this.ac) return true;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;
    try {
      this.ac = new AudioCtx();
      const comp = this.ac.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 14;
      comp.ratio.value = 5;
      comp.attack.value = 0.002;
      comp.release.value = 0.18;

      this.out = this.ac.createGain();
      this.out.gain.value = 0.8;
      this.out.connect(comp);
      comp.connect(this.ac.destination);

      this.noise = this.ac.createBuffer(1, this.ac.sampleRate, this.ac.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) {
        d[i] = Math.random() * 2 - 1;
      }
    } catch {
      this.ac = null;
      return false;
    }
    return true;
  }

  public unlock(): void {
    if (this.ensure()) {
      this.wake();
    }
  }

  private wake(): void {
    if (!this.ac || this.ac.state === 'running' || this.ac.state === 'closed') return;
    try {
      const p = this.ac.resume();
      if (p && p.catch) p.catch(() => {});
    } catch {}
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, at?: number) {
    if (!this.ac || !this.out) return;
    const t0 = this.ac.currentTime + (at || 0);
    const o = this.ac.createOscillator();
    const g = this.ac.createGain();

    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    if (f1 && f1 !== f0) {
      o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    }

    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.012, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    o.connect(g);
    g.connect(this.out);
    o.start(t0);
    o.stop(t0 + dur + 0.03);
  }

  private air(f0: number, f1: number, dur: number, vol: number, at?: number, q?: number) {
    if (!this.ac || !this.out || !this.noise) return;
    const t0 = this.ac.currentTime + (at || 0);
    const s = this.ac.createBufferSource();
    const f = this.ac.createBiquadFilter();
    const g = this.ac.createGain();

    s.buffer = this.noise;
    f.type = 'bandpass';
    f.Q.value = q || 1.2;
    f.frequency.setValueAtTime(f0, t0);
    f.frequency.exponentialRampToValueAtTime(f1, t0 + dur);

    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + dur * 0.42);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    s.connect(f);
    f.connect(g);
    g.connect(this.out);
    s.start(t0, Math.random() * 0.4);
    s.stop(t0 + dur + 0.03);
  }

  private play(fn: () => void) {
    if (!this.enabled) return;
    this.ensure();
    this.wake();
    try {
      fn();
    } catch {}
  }

  public tap() {
    this.play(() => {
      this.tone('triangle', 880, 560, 0.05, 0.075);
      this.tone('sine', 2300, 1700, 0.025, 0.018);
    });
  }

  public toggle(on: boolean) {
    this.play(() => {
      this.tone('sine', on ? 900 : 1150, on ? 1350 : 760, 0.075, 0.07);
      this.tone('triangle', on ? 1800 : 1500, 0, 0.035, 0.02, 0.035);
    });
  }

  public open() {
    this.play(() => {
      this.air(450, 2600, 0.34, 0.12, 0, 1.1);
      this.tone('sine', 392, 587.3, 0.24, 0.045);
    });
  }

  public close() {
    this.play(() => {
      this.air(2400, 480, 0.3, 0.1, 0, 1.1);
      this.tone('sine', 587.3, 370, 0.2, 0.035);
    });
  }

  public page() {
    this.play(() => {
      this.tone('sine', 150, 46, 0.45, 0.34);
      this.tone('triangle', 330, 160, 0.2, 0.07);
      this.air(260, 4200, 0.52, 0.18, 0, 0.85);
      this.tone('sine', 1568, 0, 0.55, 0.035, 0.16);
      this.tone('sine', 2093, 0, 0.5, 0.022, 0.22);
    });
  }

  public back() {
    this.play(() => {
      this.air(3800, 300, 0.42, 0.14, 0, 0.85);
      this.tone('sine', 220, 80, 0.32, 0.17);
    });
  }

  public swap(rev?: boolean) {
    this.play(() => {
      this.air(rev ? 2800 : 900, rev ? 900 : 2800, 0.22, 0.075, 0, 1.5);
      this.tone('sine', rev ? 1046.5 : 1318.5, 0, 0.09, 0.028, 0.05);
    });
  }

  public flip() {
    this.play(() => {
      this.air(1300, 3400, 0.16, 0.06, 0, 1.6);
    });
  }

  public success() {
    this.play(() => {
      [784, 1046.5, 1568].forEach((f, i) => {
        this.tone('sine', f, 0, 0.34, 0.075, i * 0.075);
        this.tone('sine', f * 2, 0, 0.16, 0.016, i * 0.075);
      });
    });
  }

  public ready() {
    this.play(() => {
      [0, 0.62].forEach(o =>
        [880, 1318.5, 1760].forEach((f, i) => {
          this.tone('sine', f, 0, 0.95, 0.13, o + i * 0.13);
          this.tone('sine', f * 2.005, 0, 0.4, 0.028, o + i * 0.13);
        })
      );
    });
  }

  public pop() {
    this.play(() => {
      this.tone('sine', 660, 1320, 0.12, 0.09);
      this.tone('sine', 1980, 0, 0.18, 0.026, 0.06);
    });
  }

  public blip(gold?: boolean) {
    this.play(() => {
      this.tone('sine', gold ? 1175 : 988, gold ? 1760 : 1318, 0.08, gold ? 0.07 : 0.05);
    });
  }

  public bad() {
    this.play(() => {
      this.tone('triangle', 196, 98, 0.22, 0.12);
      this.air(900, 300, 0.16, 0.05);
    });
  }

  public over() {
    this.play(() => {
      [523.25, 392, 261.6].forEach((f, i) =>
        this.tone('triangle', f, f * 0.97, 0.28, 0.08, i * 0.12)
      );
    });
  }
}

export const sfx = new SoundEffects();

