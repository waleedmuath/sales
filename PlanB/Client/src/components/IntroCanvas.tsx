import React, { useEffect, useRef } from 'react';
import { useApp } from '../hooks/useApp';
import { sfx } from '../utils/sfx';
import { tryFullscreen } from '../utils/fullscreen';

export const IntroCanvas: React.FC<{
  onComplete: () => void;
  onLogoAppeared?: () => void;
}> = ({ onComplete, onLogoAppeared }) => {
  const { t } = useApp();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const medalRef = useRef<HTMLDivElement | null>(null);
  const wmRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    const cv = canvasRef.current;
    const medalEl = medalRef.current;
    const wmEl = wmRef.current;
    if (!el || !cv) return;

    const rawCtx = cv.getContext('2d');
    if (!rawCtx) {
      onComplete();
      return;
    }
    const ctx: CanvasRenderingContext2D = rawCtx;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) {
      onComplete();
      return;
    }

    const root = document.documentElement;
    root.classList.add('intro-lock');

    let raf = 0;
    let finished = false;
    let skipped = false;

    const done = () => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(raf);
      root.classList.remove('intro-lock');
      root.classList.add('intro-done');
      onComplete();
    };

    const R = Math.random;
    const TAU = Math.PI * 2;
    const W = window.innerWidth || 390;
    const H = window.innerHeight || 844;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);

    const mk = (w: number, h: number) => {
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.ceil(w));
      c.height = Math.max(1, Math.ceil(h));
      return c;
    };

    const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
    const eOut = (p: number) => 1 - Math.pow(1 - p, 3);
    const eIn = (p: number) => p * p * p;
    const eInOut = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
    const eBack = (p: number) => 1 + 2.5 * Math.pow(p - 1, 3) + 1.5 * Math.pow(p - 1, 2);
    const smooth = (a: number, b: number, x: number) => {
      const u = clamp01((x - a) / (b - a));
      return u * u * (3 - 2 * u);
    };

    const TL = { crack: 0.8, split: 1.3, logo: 2.05, fly: 2.7, end: 3.55 };
    const cx = W / 2;
    const cy = H * 0.44;
    const bh = Math.max(110, Math.min(168, H * 0.17));
    const bw = bh * 0.74;
    const rx = bw * 0.47;
    const ry = bh * 0.48;

    /* pre-rendered layers */
    const bg = mk(W, H);
    {
      const g = bg.getContext('2d')!;
      const gr = g.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(W, H) * 0.62);
      gr.addColorStop(0, '#73381B');
      gr.addColorStop(0.34, '#58270F');
      gr.addColorStop(0.7, '#3B1808');
      gr.addColorStop(1, '#1C0903');
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
      for (let i = 0; i < 80; i++) {
        const x = R() * W;
        const y = R() * H;
        const r = 30 + R() * 160;
        const lit = R() < 0.5;
        const rg = g.createRadialGradient(x, y, 0, x, y, r);
        rg.addColorStop(0, lit ? 'rgba(150,78,36,.10)' : 'rgba(12,4,1,.16)');
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = rg;
        g.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }

    const cream = mk(W, H);
    {
      const g = cream.getContext('2d')!;
      let gr = g.createLinearGradient(0, 0, 0, H);
      gr.addColorStop(0, '#F8F0E4');
      gr.addColorStop(1, '#EDDBC3');
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
      gr = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.7);
      gr.addColorStop(0, 'rgba(255,255,255,.55)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
    }

    const vig = mk(W, H);
    {
      const g = vig.getContext('2d')!;
      const gr = g.createRadialGradient(cx, cy, Math.min(W, H) * 0.22, cx, cy, Math.hypot(W, H) * 0.62);
      gr.addColorStop(0, 'rgba(0,0,0,0)');
      gr.addColorStop(1, 'rgba(8,3,1,.62)');
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
    }

    const noise = mk(128, 128);
    {
      const g = noise.getContext('2d')!;
      const d = g.createImageData(128, 128);
      for (let i = 0; i < d.data.length; i += 4) {
        const v = 128 + (R() - 0.5) * 140;
        d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
        d.data[i + 3] = 255;
      }
      g.putImageData(d, 0, 0);
    }

    const bgPat = ctx.createPattern(bg, 'no-repeat')!;
    const creamPat = ctx.createPattern(cream, 'no-repeat')!;
    const grain = ctx.createPattern(noise, 'repeat')!;

    /* the bean, whole and split along its crease */
    const creaseX = (dy: number) => (Math.abs(dy) >= ry * 0.9 ? 0 : rx * 0.2 * Math.sin((Math.PI * dy) / (ry * 0.9)));
    const PAD = 6;
    const BS = dpr * 1.4;
    const BW = bw + PAD * 2;
    const BH = bh + PAD * 2;

    function makeBean(part: number) {
      const c = mk(BW * BS, BH * BS);
      const b = c.getContext('2d')!;
      b.scale(BS, BS);
      b.translate(BW / 2, BH / 2);
      if (part) {
        const sx = part * BW;
        b.beginPath();
        b.moveTo(sx, -BH);
        for (let i = 0; i <= 48; i++) {
          const y = -BH / 2 + (BH * i) / 48;
          b.lineTo(creaseX(y), y);
        }
        b.lineTo(sx, BH);
        b.closePath();
        b.clip();
      }
      b.beginPath();
      b.ellipse(0, 0, rx, ry, 0, 0, TAU);
      let g = b.createRadialGradient(-rx * 0.35, -ry * 0.42, rx * 0.08, 0, 0, ry * 1.05);
      g.addColorStop(0, '#C07C46');
      g.addColorStop(0.32, '#904B22');
      g.addColorStop(0.72, '#5D2C11');
      g.addColorStop(1, '#2B1206');
      b.fillStyle = g;
      b.fill();
      b.save();
      b.clip();
      b.globalCompositeOperation = 'lighter';
      g = b.createRadialGradient(rx * 0.85, ry * 0.3, 0, rx * 0.85, ry * 0.3, rx * 1.1);
      g.addColorStop(0, 'rgba(255,140,60,.34)');
      g.addColorStop(1, 'rgba(255,140,60,0)');
      b.fillStyle = g;
      b.fillRect(-rx, -ry, rx * 2, ry * 2);
      g = b.createRadialGradient(-rx * 0.42, -ry * 0.5, 0, -rx * 0.42, -ry * 0.5, rx * 0.62);
      g.addColorStop(0, 'rgba(255,230,200,.55)');
      g.addColorStop(1, 'rgba(255,230,200,0)');
      b.fillStyle = g;
      b.fillRect(-rx, -ry, rx * 2, ry * 2);
      b.globalCompositeOperation = 'source-over';
      for (let i = 0; i < 110; i++) {
        b.fillStyle = R() < 0.55 ? 'rgba(0,0,0,.09)' : 'rgba(255,205,160,.07)';
        b.fillRect((R() - 0.5) * rx * 2, (R() - 0.5) * ry * 2, 1.1, 1.1);
      }
      const cp = new Path2D();
      for (let i = 0; i <= 36; i++) {
        const y = -ry * 0.9 + (ry * 1.8 * i) / 36;
        const x = creaseX(y);
        if (i) cp.lineTo(x, y);
        else cp.moveTo(x, y);
      }
      b.lineCap = 'round';
      b.lineJoin = 'round';
      b.strokeStyle = 'rgba(30,11,3,.42)';
      b.lineWidth = rx * 0.34;
      b.stroke(cp);
      b.strokeStyle = '#1A0902';
      b.lineWidth = rx * 0.12;
      b.stroke(cp);
      b.save();
      b.translate(rx * 0.075, 0);
      b.strokeStyle = 'rgba(226,166,116,.34)';
      b.lineWidth = rx * 0.035;
      b.stroke(cp);
      b.restore();
      b.restore();
      if (part) {
        b.strokeStyle = 'rgba(214,142,92,.6)';
        b.lineWidth = 1.6;
        b.stroke(cp);
      }
      return c;
    }

    const beanFull = makeBean(0);
    const beanL = makeBean(-1);
    const beanR = makeBean(1);

    /* the crack: follows the bean's crease, then wanders to the screen edges */
    const STEP = 7;
    const N = Math.ceil((H + 120) / STEP) + 1;
    const Y: number[] = [];
    const X: number[] = [];
    const NL: number[] = [];
    const NR: number[] = [];
    const ph = Array.from({ length: 8 }, () => R() * TAU);

    for (let i = 0; i < N; i++) {
      const y = -60 + i * STEP;
      const dy = y - cy;
      const m = smooth(ry * 0.9, ry * 2.6, Math.abs(dy));
      const wave =
        15 * Math.sin(y * 0.017 + ph[0]) +
        6.5 * Math.sin(y * 0.049 + ph[1]) +
        2.4 * Math.sin(y * 0.13 + ph[2]) +
        (R() - 0.5) * 1.6;
      Y.push(y);
      X.push(cx + creaseX(dy) + wave * m);
      NL.push(0.55 + 0.3 * Math.sin(y * 0.066 + ph[3]) + 0.18 * Math.sin(y * 0.19 + ph[4]) + 0.1 * Math.sin(y * 0.51 + ph[5]));
      NR.push(0.55 + 0.3 * Math.sin(y * 0.071 + ph[6]) + 0.18 * Math.sin(y * 0.21 + ph[7]) + 0.1 * Math.sin(y * 0.47 + ph[2] * 1.7));
    }

    const xAt = (y: number) => X[Math.max(0, Math.min(N - 1, Math.round((y + 60) / STEP)))];

    function sliver(w: number, top: number, bot: number) {
      ctx.beginPath();
      let s = false;
      for (let i = 0; i < N; i++) {
        const y = Y[i];
        if (y < top || y > bot) continue;
        const tp = Math.min(1, (y - top) / 46, (bot - y) / 46);
        const x = X[i] - w * 0.5 * tp * (0.6 + NL[i] * 0.7);
        if (s) ctx.lineTo(x, y);
        else {
          ctx.moveTo(x, y);
          s = true;
        }
      }
      for (let i = N - 1; i >= 0; i--) {
        const y = Y[i];
        if (y < top || y > bot) continue;
        const tp = Math.min(1, (y - top) / 46, (bot - y) / 46);
        ctx.lineTo(X[i] + w * 0.5 * tp * (0.6 + NR[i] * 0.7), y);
      }
      ctx.closePath();
    }

    function centerLine(top: number, bot: number) {
      ctx.beginPath();
      let s = false;
      for (let i = 0; i < N; i++) {
        const y = Y[i];
        if (y < top || y > bot) continue;
        if (s) ctx.lineTo(X[i], y);
        else {
          ctx.moveTo(X[i], y);
          s = true;
        }
      }
    }

    function halfPath(side: number, eo: number) {
      const n = side < 0 ? NL : NR;
      const p = new Path2D();
      const far = side * W * 3;
      p.moveTo(far, Y[0] - H);
      p.lineTo(X[0] + side * eo * n[0], Y[0] - H);
      for (let i = 0; i < N; i++) {
        p.lineTo(X[i] + side * eo * n[i], Y[i]);
      }
      p.lineTo(X[N - 1] + side * eo * n[N - 1], Y[N - 1] + H);
      p.lineTo(far, Y[N - 1] + H);
      p.closePath();
      return p;
    }

    /* light, air and debris */
    function glow(x: number, y: number, r: number, color: string) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    const dust = Array.from({ length: 30 }, () => ({
      x: R() * W,
      y: R() * H,
      r: 0.5 + R() * 1.7,
      vx: (R() - 0.5) * 10,
      vy: -5 - R() * 12,
      a: 0.12 + R() * 0.35,
      ph: R() * TAU,
    }));

    const bokeh = Array.from({ length: 6 }, () => ({
      x: R() * W,
      y: R() * H,
      r: 26 + R() * 70,
      a: 0.035 + R() * 0.05,
    }));

    function ambient(t: number, dt: number, alpha: number) {
      if (alpha <= 0) return;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const b of bokeh) {
        glow(b.x, b.y + Math.sin(t * 0.6 + b.r) * 6, b.r, `rgba(255,150,80,${b.a * alpha})`);
      }
      for (const q of dust) {
        q.x += q.vx * dt;
        q.y += q.vy * dt;
        if (q.y < -6) {
          q.y = H + 6;
          q.x = R() * W;
        }
        ctx.fillStyle = `rgba(255,206,150,${q.a * alpha * (0.55 + 0.45 * Math.sin(t * 3 + q.ph))})`;
        ctx.beginPath();
        ctx.arc(q.x, q.y, q.r, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    interface Spark {
      x: number;
      y: number;
      vx: number;
      vy: number;
      life: number;
      max: number;
      r: number;
    }
    const sparks: Spark[] = [];
    const spark = (x: number, y: number) => {
      sparks.push({
        x,
        y,
        vx: (R() - 0.5) * 70,
        vy: (R() - 0.5) * 70,
        life: 0,
        max: 0.3 + R() * 0.3,
        r: 0.7 + R() * 1.3,
      });
    };

    function drawSparks(dt: number) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.life += dt;
        if (s.life > s.max) {
          sparks.splice(i, 1);
          continue;
        }
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        ctx.fillStyle = `rgba(255,222,176,${0.9 * (1 - s.life / s.max)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    interface Part {
      kind: 'chip' | 'ground' | 'milk' | 'near';
      x: number;
      y: number;
      vx: number;
      vy: number;
      s: number;
      max: number;
      life: number;
    }
    const parts: Part[] = [];
    function burst() {
      const add = (o: Omit<Part, 'life'>) => parts.push({ life: 0, ...o });
      for (let i = 0; i < 18; i++) {
        const sd = R() < 0.5 ? -1 : 1;
        add({
          kind: 'chip',
          x: cx + sd * R() * rx * 0.5,
          y: cy + (R() - 0.5) * ry * 1.4,
          vx: sd * (120 + R() * 380),
          vy: -60 - R() * 380,
          s: 2.2 + R() * 5,
          max: 1.3 + R() * 0.5,
        });
      }
      for (let i = 0; i < 34; i++) {
        const sd = R() < 0.5 ? -1 : 1;
        const yy = cy + (R() - 0.5) * H * 0.7;
        add({
          kind: 'ground',
          x: xAt(yy) + sd * 2,
          y: yy,
          vx: sd * (60 + R() * 300),
          vy: -40 - R() * 220,
          s: 0.9 + R() * 1.7,
          max: 1 + R() * 0.6,
        });
      }
      for (let i = 0; i < 16; i++) {
        const sd = R() < 0.5 ? -1 : 1;
        add({
          kind: 'milk',
          x: cx + sd * (4 + R() * 6),
          y: cy + (R() - 0.5) * 220,
          vx: sd * (160 + R() * 420),
          vy: -120 - R() * 420,
          s: 1.8 + R() * 4,
          max: 1.1 + R() * 0.5,
        });
      }
      for (let i = 0; i < 5; i++) {
        const sd = i % 2 ? -1 : 1;
        add({
          kind: 'near',
          x: cx + sd * 10,
          y: cy + (R() - 0.5) * 120,
          vx: sd * (520 + R() * 520),
          vy: -220 + R() * 280,
          s: 12 + R() * 16,
          max: 0.9,
        });
      }
    }

    function drawParts(dt: number) {
      for (let i = parts.length - 1; i >= 0; i--) {
        const q = parts[i];
        q.life += dt;
        if (q.life > q.max) {
          parts.splice(i, 1);
          continue;
        }
        const drag = Math.exp(-dt * 0.8);
        q.vy += 900 * dt;
        q.vx *= drag;
        q.vy *= drag;
        q.x += q.vx * dt;
        q.y += q.vy * dt;
        const fade = 1 - Math.pow(q.life / q.max, 2);
        const sp = Math.hypot(q.vx, q.vy);
        const stretch = 1 + Math.min(2.2, sp * 0.0035);

        ctx.save();
        ctx.translate(q.x, q.y);
        ctx.rotate(Math.atan2(q.vy, q.vx));
        ctx.scale(stretch, 1);
        if (q.kind === 'near') {
          const s = q.s * (1 + q.life * 1.2);
          ctx.globalAlpha = fade * 0.5;
          const g = ctx.createRadialGradient(0, 0, 0, 0, 0, s);
          g.addColorStop(0, 'rgba(70,32,12,.9)');
          g.addColorStop(1, 'rgba(70,32,12,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(0, 0, s, 0, TAU);
          ctx.fill();
        } else {
          ctx.globalAlpha = fade;
          ctx.fillStyle = q.kind === 'milk' ? '#F7EEDF' : q.kind === 'chip' ? '#7A3C1A' : '#22100A';
          ctx.beginPath();
          ctx.ellipse(0, 0, q.s, q.s * (q.kind === 'chip' ? 0.7 : 1), 0, 0, TAU);
          ctx.fill();
          if (q.kind !== 'ground') {
            ctx.fillStyle = q.kind === 'milk' ? 'rgba(255,255,255,.75)' : 'rgba(220,150,100,.5)';
            ctx.beginPath();
            ctx.arc(-q.s * 0.3, -q.s * 0.3, q.s * 0.35, 0, TAU);
            ctx.fill();
          }
        }
        ctx.restore();
      }
    }

    function flash(f: number) {
      if (f < 0 || f > 1.1) return;
      const a = f < 0.06 ? f / 0.06 : Math.exp(-(f - 0.06) * 5.5);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.85);
      g.addColorStop(0, `rgba(255,214,166,${0.5 * a})`);
      g.addColorStop(0.35, `rgba(255,170,100,${0.16 * a})`);
      g.addColorStop(1, 'rgba(255,150,80,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.translate(cx, cy);
      for (const [sx, sy, al] of [
        [W * 0.9 * (1 + f), 3.2, 0.95],
        [W * 0.7 * (1 + f * 0.6), 28, 0.22],
      ]) {
        ctx.save();
        ctx.scale(sx, sy);
        const sg = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        sg.addColorStop(0, `rgba(255,238,212,${al * a})`);
        sg.addColorStop(1, 'rgba(255,200,150,0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(0, 0, 1, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    /* scenes */
    function dark(t: number, dt: number) {
      ctx.drawImage(bg, 0, 0, W, H);
      ambient(t, dt, 1);
      const cr = clamp01((t - TL.crack) / (TL.split - TL.crack));
      const ga = clamp01(t / 0.8) * (0.85 + 0.15 * Math.sin(t * 3)) * (1 + 1.6 * cr);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      glow(cx, cy, bh * 1.6, `rgba(255,128,48,${0.22 * ga})`);
      ctx.restore();

      const pin = clamp01(t / 0.75);
      const s = 0.6 + 0.4 * eBack(pin);
      const rot = -0.34 * (1 - eOut(pin));
      const shake = t > TL.crack ? 2.2 * cr : 0;

      ctx.save();
      ctx.globalAlpha = clamp01(t / 0.3);
      ctx.translate(cx + (R() - 0.5) * shake, cy + (R() - 0.5) * shake * 0.6 + Math.sin(t * 2.4) * 2.5 * (1 - cr));
      ctx.rotate(rot);
      ctx.scale(s, s);
      ctx.drawImage(beanFull, -BW / 2, -BH / 2, BW, BH);
      ctx.restore();

      if (t > TL.crack) {
        const p = clamp01((t - TL.crack) / (TL.split - TL.crack - 0.1));
        const f = eInOut(p) * (Math.max(cy, H - cy) + 80);
        const top = cy - f;
        const bot = cy + f;
        const w = 2.6 + 3 * cr;

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        centerLine(top, bot);
        [
          [18, 0.05],
          [9, 0.1],
          [4, 0.28],
        ].forEach(([lw, a]) => {
          ctx.lineWidth = lw;
          ctx.strokeStyle = `rgba(255,188,120,${a * (1 + cr)})`;
          ctx.stroke();
        });
        ctx.restore();

        sliver(w, top, bot);
        ctx.fillStyle = creamPat;
        ctx.fill();

        if (p < 1) {
          for (let k = 0; k < 2; k++) {
            spark(xAt(top), top);
            spark(xAt(bot), bot);
          }
        }
      }

      drawSparks(dt);
      ctx.drawImage(vig, 0, 0, W, H);
    }

    let burstDone = false;
    function split(t: number, dt: number) {
      if (!burstDone) {
        burstDone = true;
        burst();
      }
      const p = clamp01((t - TL.split) / 1.05);
      const d = W * 0.8 * eIn(p) + 30 * eOut(clamp01(p * 2.4));
      const k = 1 + 0.55 * eIn(p);
      const eo = 3 + 22 * clamp01(d / 90);

      ctx.drawImage(cream, 0, 0, W, H);

      for (const side of [-1, 1]) {
        const path = halfPath(side, eo);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(k, k);
        ctx.translate(-cx, -cy);
        ctx.translate(side * d, 0);

        ctx.save();
        ctx.translate(-side * 6, 0);
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(48,20,6,.1)';
        [26, 15, 7].forEach((lw) => {
          ctx.lineWidth = lw;
          ctx.stroke(path);
        });
        ctx.restore();

        ctx.fillStyle = bgPat;
        ctx.fill(path);
        ctx.strokeStyle = 'rgba(255,196,150,.24)';
        ctx.lineWidth = 1.3;
        ctx.stroke(path);

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(side * 0.22 * eOut(p));
        ctx.drawImage(side < 0 ? beanL : beanR, -BW / 2, -BH / 2, BW, BH);
        ctx.restore();
        ctx.restore();
      }

      ambient(t, dt, 1 - p);
      flash(t - TL.split);
      drawParts(dt);
      ctx.globalAlpha = 0.75 * (1 - p) + 0.1;
      ctx.drawImage(vig, 0, 0, W, H);
      ctx.globalAlpha = 1;
    }

    /* the logo lands where it lives on the page */
    function flight() {
      el?.classList.add('release', 'flying');
      root.classList.add('intro-done');
      root.classList.remove('intro-lock');
      const go = (node: HTMLElement | null, target: HTMLElement | null, base: number) => {
        if (!node || !target) return;
        const r = node.getBoundingClientRect();
        const tr = target.getBoundingClientRect();
        const dx = tr.left + tr.width / 2 - (r.left + r.width / 2);
        const dy = tr.top + tr.height / 2 - (r.top + r.height / 2);
        node.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${(tr.width / base).toFixed(3)})`;
      };
      go(medalEl, document.querySelector('.avatar'), 92);
      go(wmEl, document.querySelector('.wordmark'), 176);
    }

    let t0 = 0;
    let last = 0;
    const st = { hint: false, logo: false, fly: false };

    function frame(now: number) {
      if (finished) return;
      if (!t0) {
        t0 = now;
        last = now;
      }
      const t = (now - t0) / 1000;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';

      if (t < TL.split) {
        dark(t, dt);
      } else {
        split(t, dt);
      }

      ctx.save();
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = t < TL.split ? 0.2 : 0.1;
      ctx.translate(-R() * 128, -R() * 128);
      ctx.fillStyle = grain;
      ctx.fillRect(0, 0, W + 128, H + 128);
      ctx.restore();

      if (t < 0.55) {
        ctx.fillStyle = `rgba(10,4,1,${1 - eOut(t / 0.55)})`;
        ctx.fillRect(0, 0, W, H);
      }

      if (!skipped) {
        if (!st.hint && t > 0.9) {
          st.hint = true;
          el?.classList.add('hint');
        }
        if (!st.logo && t > TL.logo) {
          st.logo = true;
          el?.classList.add('logo');
          onLogoAppeared?.();
        }
        if (!st.fly && t > TL.fly) {
          st.fly = true;
          flight();
        }
      }

      if (t > TL.end) {
        done();
        return;
      }

      raf = requestAnimationFrame(frame);
    }

    const handleClick = () => {
      tryFullscreen();
      if (skipped || st.fly) return;
      skipped = true;
      el?.classList.add('skip', 'release');
      root.classList.remove('intro-lock');
      onLogoAppeared?.();
      sfx.swap();
      setTimeout(done, 380);
    };

    el.addEventListener('click', handleClick);
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      root.classList.remove('intro-lock');
      el?.removeEventListener('click', handleClick);
    };
  }, [onComplete, onLogoAppeared]);

  return (
    <div ref={containerRef} className="intro" id="intro" aria-hidden="true">
      <canvas ref={canvasRef} id="introCanvas" />
      <div className="intro-logo">
        <div ref={medalRef} className="intro-medal" id="introMedal">
          <img src={'/media/emblem.png'} alt="" width="176" height="184" />
        </div>
        <div ref={wmRef} className="intro-wm" id="introWm">
          <i />
          <i className="g" />
          <b className="intro-name">{t('brand')}</b>
        </div>
      </div>
      <p className="intro-hint">{t('skip') || 'Tap to skip'}</p>
    </div>
  );
};
