export const reduceMotion = (): boolean =>
  typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* the gold double ring that marks where the profile page grows from */
export function ringBurst(x: number, y: number) {
  if (reduceMotion()) return;
  ['burst', 'burst b2'].forEach(c => {
    const s = document.createElement('span');
    s.className = c;
    s.style.left = x + 'px';
    s.style.top = y + 'px';
    document.body.appendChild(s);
    setTimeout(() => s.remove(), 1100);
  });
}

/* circle that covers the whole viewport when grown from (x, y) */
export function revealOrigin(el?: Element | null) {
  const W = window.innerWidth;
  const H = window.innerHeight;
  let x = W / 2;
  let y = H / 2;
  if (el) {
    const r = el.getBoundingClientRect();
    x = r.left + r.width / 2;
    y = r.top + r.height / 2;
  }
  return { x, y, r: Math.ceil(Math.hypot(Math.max(x, W - x), Math.max(y, H - y)) + 24) };
}

/* CSS cubic-bezier as a function, for sampling eased motion into keyframes */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sy = (t: number) => ((ay * t + by) * t + cy) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  return (x: number): number => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const err = sx(t) - x;
      if (Math.abs(err) < 1e-6) break;
      const d = dx(t);
      if (Math.abs(d) < 1e-6) break;
      t -= err / d;
    }
    t = Math.min(1, Math.max(0, t));
    return sy(t);
  };
}
