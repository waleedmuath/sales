import { cubicBezier } from '../../utils/motion';

/* Flutter's Hero for the web: elements carrying the same data-hero tag on the outgoing and the
   incoming page fly between their places, along MaterialRectArcTween's arc with fastOutSlowIn,
   in an overlay above both pages. */
export type Box = { x: number; y: number; w: number; h: number };
export interface HeroSnap {
  el: HTMLElement;
  box: Box;
  text: boolean;
  font: number; // text heroes grow or shrink between their two font sizes
}

const fastOutSlowIn = cubicBezier(0.4, 0, 0.2, 1);

/* the painted picture inside an object-fit: contain image, transforms included */
function imageBox(img: HTMLImageElement): Box {
  const r = img.getBoundingClientRect();
  const nw = Number(img.dataset.w) || img.naturalWidth || r.width;
  const nh = Number(img.dataset.h) || img.naturalHeight || r.height;
  const s = Math.min(r.width / nw, r.height / nh);
  const w = nw * s;
  const h = nh * s;
  return { x: r.left + (r.width - w) / 2, y: r.top + (r.height - h) / 2, w, h };
}

/* the ink of a text element, not its (possibly much wider) block box */
function textBox(el: HTMLElement): Box {
  const range = document.createRange();
  range.selectNodeContents(el);
  const t = range.getBoundingClientRect();
  const r = t.width && t.height ? t : el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}

export function snapshotHeroes(page: HTMLElement, clip: DOMRect): Map<string, HeroSnap> {
  const out = new Map<string, HeroSnap>();
  page.querySelectorAll<HTMLElement>('[data-hero]').forEach(el => {
    const tag = el.dataset.hero;
    if (!tag || getComputedStyle(el).visibility === 'hidden') return;
    const text = !(el instanceof HTMLImageElement);
    const box = text ? textBox(el) : imageBox(el as HTMLImageElement);
    if (box.w < 2 || box.h < 2) return;
    // only heroes the user can actually see take off, like Flutter's lazily built pages
    if (box.x + box.w < clip.left || box.x > clip.right || box.y + box.h < clip.top || box.y > clip.bottom) return;
    out.set(tag, { el, box, text, font: text ? parseFloat(getComputedStyle(el).fontSize) || 16 : 0 });
  });
  return out;
}

/* ---------- MaterialPointArcTween / MaterialRectArcTween, ported from Flutter ---------- */
type Pt = { x: number; y: number };

function pointArc(b: Pt, e: Pt): (t: number) => Pt {
  const dx = e.x - b.x;
  const dy = e.y - b.y;
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  const line = (t: number) => ({ x: b.x + dx * t, y: b.y + dy * t });
  if (adx <= 2 || ady <= 2) return line;
  const dist = Math.hypot(dx, dy);
  let radius: number;
  let cx: number;
  let cy: number;
  let a0: number;
  let a1: number;
  const sweep = () => 2 * Math.asin(Math.min(1, dist / (2 * radius)));
  if (adx < ady) {
    radius = (dist * dist) / adx / 2;
    cx = e.x + radius * Math.sign(b.x - e.x);
    cy = e.y;
    if (b.x < e.x) {
      a0 = sweep() * Math.sign(b.y - e.y);
      a1 = 0;
    } else {
      a0 = Math.PI + sweep() * Math.sign(e.y - b.y);
      a1 = Math.PI;
    }
  } else {
    radius = (dist * dist) / ady / 2;
    cx = b.x;
    cy = b.y + Math.sign(e.y - b.y) * radius;
    if (b.y < e.y) {
      a0 = -Math.PI / 2;
      a1 = a0 + sweep() * Math.sign(e.x - b.x);
    } else {
      a0 = Math.PI / 2;
      a1 = a0 + sweep() * Math.sign(b.x - e.x);
    }
  }
  return t => {
    if (t <= 0) return b;
    if (t >= 1) return e;
    const a = a0 + (a1 - a0) * t;
    return { x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius };
  };
}

type Corner = 'tl' | 'tr' | 'bl' | 'br';
const corner = (r: Box, c: Corner): Pt => ({
  x: c === 'tl' || c === 'bl' ? r.x : r.x + r.w,
  y: c === 'tl' || c === 'tr' ? r.y : r.y + r.h
});
const DIAGONALS: Array<[Corner, Corner]> = [['tl', 'br'], ['br', 'tl'], ['tr', 'bl'], ['bl', 'tr']];

function rectArc(b: Box, e: Box): (t: number) => Box {
  const vx = e.x + e.w / 2 - (b.x + b.w / 2);
  const vy = e.y + e.h / 2 - (b.y + b.h / 2);
  let best = DIAGONALS[0];
  let bestSupport = -Infinity;
  for (const d of DIAGONALS) {
    const p = corner(b, d[0]);
    const q = corner(b, d[1]);
    const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const support = (vx * (q.x - p.x)) / len + (vy * (q.y - p.y)) / len;
    if (support > bestSupport) {
      bestSupport = support;
      best = d;
    }
  }
  const startArc = pointArc(corner(b, best[0]), corner(e, best[0]));
  const endArc = pointArc(corner(b, best[1]), corner(e, best[1]));
  return t => {
    const p = startArc(t);
    const q = endArc(t);
    return { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.abs(q.x - p.x), h: Math.abs(q.y - p.y) };
  };
}

export function flyHeroes(overlay: HTMLElement, from: Map<string, HeroSnap>, to: Map<string, HeroSnap>, duration: number): Promise<void> {
  if (duration <= 0) return Promise.resolve();
  const o = overlay.getBoundingClientRect();
  const steps = Math.max(12, Math.round(duration / 14));
  const flights: Promise<unknown>[] = [];
  const shuttles: HTMLElement[] = [];
  const hidden: HTMLElement[] = [];

  from.forEach((a, tag) => {
    const b = to.get(tag);
    if (!b || a.text !== b.text) return;
    const arc = rectArc(a.box, b.box);
    const base = b.box;
    let shuttle: HTMLElement;
    let origin = '0 0';
    if (b.text) {
      const r = b.el.getBoundingClientRect();
      shuttle = b.el.cloneNode(true) as HTMLElement;
      shuttle.removeAttribute('data-hero');
      Object.assign(shuttle.style, {
        position: 'absolute',
        left: `${r.left - o.left}px`,
        top: `${r.top - o.top}px`,
        width: `${r.width}px`,
        height: `${r.height}px`,
        margin: '0'
      });
      // scale about the middle of the words so they stay centred on the arc
      origin = `${base.x + base.w / 2 - r.left}px ${base.y + base.h / 2 - r.top}px`;
    } else {
      const img = document.createElement('img');
      img.src = (b.el as HTMLImageElement).currentSrc || (b.el as HTMLImageElement).src;
      img.alt = '';
      img.className = 'cm-shuttle';
      Object.assign(img.style, {
        left: `${base.x - o.left}px`,
        top: `${base.y - o.top}px`,
        width: `${base.w}px`,
        height: `${base.h}px`
      });
      shuttle = img;
    }
    shuttle.style.transformOrigin = origin;
    shuttle.style.pointerEvents = 'none';

    const k0 = b.text ? a.font / b.font : 1;
    const frames: Keyframe[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const e = fastOutSlowIn(t);
      const r = arc(e);
      let k: number;
      let tx: number;
      let ty: number;
      if (b.text) {
        k = k0 + (1 - k0) * e;
        tx = r.x + r.w / 2 - (base.x + base.w / 2);
        ty = r.y + r.h / 2 - (base.y + base.h / 2);
      } else {
        k = Math.sqrt((r.w * r.h) / (base.w * base.h));
        tx = r.x + r.w / 2 - (base.x + (base.w * k) / 2);
        ty = r.y + r.h / 2 - (base.y + (base.h * k) / 2);
      }
      frames.push({ offset: t, transform: `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px) scale(${k.toFixed(4)})` });
    }

    a.el.style.visibility = 'hidden';
    b.el.style.visibility = 'hidden';
    hidden.push(a.el, b.el);
    overlay.appendChild(shuttle);
    shuttles.push(shuttle);
    flights.push(shuttle.animate(frames, { duration, easing: 'linear', fill: 'both' }).finished.catch(() => {}));
  });

  return Promise.all(flights).then(() => {
    hidden.forEach(el => { el.style.visibility = ''; });
    shuttles.forEach(s => s.remove());
  });
}
