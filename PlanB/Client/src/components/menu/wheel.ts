/* A vertical PageView that scrolls the way Flutter's does in coffee-master: the drag follows the
   finger in the wheel's own (scaled) pixels, a flick moves exactly one page, and every settle runs
   Flutter's page spring (mass .5, stiffness 100, damping ratio 1.1). Time-based, so it moves the
   same on 60 Hz and 120 Hz screens, and it writes frames through onFrame without React renders. */
const MASS = 0.5;
const STIFFNESS = 100;
const DAMPING = 1.1 * 2 * Math.sqrt(MASS * STIFFNESS);
const DISC = Math.sqrt(DAMPING * DAMPING - 4 * MASS * STIFFNESS);
const R1 = (-DAMPING + DISC) / (2 * MASS);
const R2 = (-DAMPING - DISC) / (2 * MASS);
const MIN_FLING = 50; // Flutter's kMinFlingVelocity, logical px/s in the wheel's space
const MAX_FLING = 8000;

export interface WheelConfig {
  count: number;
  initial: number;
  /* the wheel is drawn at this scale; one page is pageExtent() * scale screen pixels of finger travel */
  scale: number;
  pageExtent: () => number;
  onFrame: (pos: number) => void;
  onIndex?: (index: number) => void;
  onTap?: (x: number, y: number) => void;
}

type Sample = { t: number; y: number };
type Drag = {
  id: number;
  y0: number;
  yAccept: number;
  startPos: number;
  active: boolean;
  held: boolean;
  touch: boolean;
  samples: Sample[];
};
type Sim = { c1: number; c2: number; t0: number; target: number };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export class PagedWheel {
  pos: number;
  index: number;
  private cfg: WheelConfig;
  private sim: Sim | null = null;
  private raf = 0;
  private drag: Drag | null = null;
  private wheelAcc = 0;
  private wheelT = -1e9;
  private wheelMag = 0;
  private wheelLocked = false;

  constructor(cfg: WheelConfig) {
    this.cfg = cfg;
    this.pos = cfg.initial;
    this.index = cfg.initial;
  }

  private get max() {
    return this.cfg.count - 1;
  }

  private get pagePx() {
    return Math.max(1, this.cfg.pageExtent() * this.cfg.scale);
  }

  private emit() {
    this.cfg.onFrame(this.pos);
    const i = clamp(Math.round(this.pos), 0, this.max);
    if (i !== this.index) {
      this.index = i;
      this.cfg.onIndex?.(i);
    }
  }

  /* re-applies the current frame, e.g. after a resize */
  render() {
    this.emit();
  }

  stop() {
    this.sim = null;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private velocityAt(now: number) {
    const s = this.sim;
    if (!s) return 0;
    const t = Math.max(0, (now - s.t0) / 1000);
    return s.c1 * R1 * Math.exp(R1 * t) + s.c2 * R2 * Math.exp(R2 * t);
  }

  settleTo(target: number, v0 = 0) {
    const to = clamp(target, 0, this.max);
    const x0 = this.pos - to;
    if (Math.abs(x0) < 1e-4 && Math.abs(v0) < 1e-3) {
      this.stop();
      this.pos = to;
      this.emit();
      return;
    }
    const c2 = (R1 * x0 - v0) / (R1 - R2);
    this.sim = { c1: x0 - c2, c2, t0: performance.now(), target: to };
    if (!this.raf) this.raf = requestAnimationFrame(this.tick);
  }

  private tick = (now: number) => {
    this.raf = 0;
    const s = this.sim;
    if (!s) return;
    const t = Math.max(0, (now - s.t0) / 1000);
    const e1 = Math.exp(R1 * t);
    const e2 = Math.exp(R2 * t);
    const x = s.c1 * e1 + s.c2 * e2;
    const v = s.c1 * R1 * e1 + s.c2 * R2 * e2;
    if (Math.abs(x) < 5e-4 && Math.abs(v) < 5e-3) {
      this.sim = null;
      this.pos = s.target;
      this.emit();
      return;
    }
    this.pos = s.target + x;
    this.emit();
    this.raf = requestAnimationFrame(this.tick);
  };

  /* one page up or down, carrying the current speed so repeated steps chain smoothly */
  step(dir: number) {
    const base = this.sim ? this.sim.target : Math.round(this.pos);
    this.settleTo(base + dir, this.velocityAt(performance.now()));
  }

  attach(el: HTMLElement): () => void {
    const down = (e: PointerEvent) => {
      if (this.drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
      if (e.target instanceof Element && e.target.closest('button, a, input')) return;
      // touching a moving wheel catches it, and that touch is not a tap (as in Flutter)
      const held = !!this.sim;
      this.stop();
      this.drag = {
        id: e.pointerId,
        y0: e.clientY,
        yAccept: e.clientY,
        startPos: this.pos,
        active: false,
        held,
        touch: e.pointerType !== 'mouse',
        samples: [{ t: e.timeStamp, y: e.clientY }]
      };
      try { el.setPointerCapture(e.pointerId); } catch {}
    };

    const move = (e: PointerEvent) => {
      const d = this.drag;
      if (!d || e.pointerId !== d.id) return;
      if (!d.active) {
        if (Math.abs(e.clientY - d.y0) < (d.touch ? 10 : 4)) return;
        d.active = true;
        d.yAccept = e.clientY;
        d.startPos = this.pos;
      }
      let p = d.startPos - (e.clientY - d.yAccept) / this.pagePx;
      if (p < 0) p *= 0.35;
      else if (p > this.max) p = this.max + (p - this.max) * 0.35;
      this.pos = p;
      this.emit();
      d.samples.push({ t: e.timeStamp, y: e.clientY });
      while (d.samples.length > 2 && e.timeStamp - d.samples[0].t > 100) d.samples.shift();
    };

    const up = (e: PointerEvent) => {
      const d = this.drag;
      if (!d || e.pointerId !== d.id) return;
      this.drag = null;
      try { el.releasePointerCapture(e.pointerId); } catch {}
      if (!d.active) {
        if (d.held) this.settleTo(Math.round(this.pos));
        else if (e.type === 'pointerup') this.cfg.onTap?.(e.clientX, e.clientY);
        return;
      }
      const s = d.samples;
      const last = s[s.length - 1];
      let vy = 0; // screen px/s
      if (s.length >= 2 && e.timeStamp - last.t < 60) vy = ((last.y - s[0].y) / Math.max(1, last.t - s[0].t)) * 1000;
      let local = vy / this.cfg.scale;
      if (Math.abs(local) < MIN_FLING) local = 0;
      local = clamp(local, -MAX_FLING, MAX_FLING);
      const v = -local / this.cfg.pageExtent(); // pages per second
      let page = this.pos;
      if (v > 0) page += 0.5;
      else if (v < 0) page -= 0.5;
      this.settleTo(Math.round(page), v);
    };

    /* a trackpad flick fires a long tail of shrinking deltas: one gesture moves one page */
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (this.drag) return;
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
      const mag = Math.abs(dy);
      const gap = e.timeStamp - this.wheelT;
      const fresh = gap > 180 || (gap > 60 && mag > 8 && mag > this.wheelMag * 1.4);
      this.wheelT = e.timeStamp;
      this.wheelMag = mag;
      if (fresh) {
        this.wheelAcc = 0;
        this.wheelLocked = false;
      }
      if (this.wheelLocked) return;
      this.wheelAcc += dy;
      if (Math.abs(this.wheelAcc) >= 30) {
        this.step(Math.sign(this.wheelAcc));
        this.wheelAcc = 0;
        this.wheelLocked = true;
      }
    };

    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', wheel);
      this.drag = null;
    };
  }
}
