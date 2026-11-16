// Salas: a real 3D model of a round dish (cup, mug, bottle, bowl, plate) from 1 to 4 side photos and an optional top photo.
// Everything runs in the owner's browser, free: no upload, no paid service. Generated from photo3d/src/core.js, edit that file.
// Background removal uses U2-Net small (u2netp, Apache 2.0) on onnxruntime-web; both are downloaded on first use only (about 16 MB).
(function () {
  // the folder this file was loaded from holds the cut-out model and its runtime too
  const BASE = (document.currentScript && document.currentScript.src || '').replace(/[^/]*$/, '');
// photo3d core: 4 side photos (front, right, back, left) [+ optional top photo] -> textured 3D mesh.
// Pure JS, no dependencies. Images are {data: Uint8ClampedArray RGBA, width, height}.
//
// Method: silhouette -> body of revolution (lathe) fused from the 4 outlines,
// asymmetric part (mug handle) rebuilt as an inflated 2D shape, colours projected
// from the photo that faces each surface point.

const HN = 220; // normalised object height in rows

// ---------- background removal ----------
// tol: number, or 0/undefined = automatic (estimated from how even the background is)
function makeMask(img, tol = 0, keepShadow = false) {
  const { data, width: w, height: h } = img;
  const n = w * h;
  const mask = new Uint8Array(n);
  const dist = new Float32Array(n);
  let transparent = 0;
  for (let i = 0; i < n; i++) if (data[i * 4 + 3] < 128) transparent++;
  if (transparent > n * 0.02) {
    for (let i = 0; i < n; i++) mask[i] = data[i * 4 + 3] >= 128 ? 1 : 0;
  } else {
    // background model: per row, interpolate between the colour at the left and right edge
    const edge = Math.max(3, Math.round(w * 0.02));
    for (let y = 0; y < h; y++) {
      const l = [0, 0, 0], r = [0, 0, 0];
      for (let x = 0; x < edge; x++) {
        const a = (y * w + x) * 4, b = (y * w + (w - 1 - x)) * 4;
        for (let c = 0; c < 3; c++) { l[c] += data[a + c]; r[c] += data[b + c]; }
      }
      for (let c = 0; c < 3; c++) { l[c] /= edge; r[c] /= edge; }
      for (let x = 0; x < w; x++) {
        const t = x / (w - 1), p = (y * w + x) * 4;
        const br = l[0] + (r[0] - l[0]) * t, bg = l[1] + (r[1] - l[1]) * t, bb = l[2] + (r[2] - l[2]) * t;
        const dr = data[p] - br, dg = data[p + 1] - bg, db = data[p + 2] - bb;
        if (!keepShadow) {
          // a shadow is the background colour, only darker: all three channels drop by the same factor
          const q0 = (data[p] + 4) / (br + 4), q1 = (data[p + 1] + 4) / (bg + 4), q2 = (data[p + 2] + 4) / (bb + 4);
          const hi = Math.max(q0, q1, q2), lo = Math.min(q0, q1, q2);
          if (hi < 1.0 && lo > 0.42 && hi - lo < 0.05) { dist[y * w + x] = 0; continue; }
        }
        let dY = 0.299 * dr + 0.587 * dg + 0.114 * db;
        const dCb = db - dY, dCr = dr - dY;
        if (dY < 0) dY *= 0.55; // darker than background = probably a shadow, be lenient
        dist[y * w + x] = Math.sqrt(dY * dY + 0.5 * (dCb * dCb + dCr * dCr));
      }
    }
    if (!tol) {
      // how noisy is the background? look at the top strip, which should contain no object
      const strip = [], rows = Math.max(2, Math.round(h * 0.03));
      for (let y = 0; y < rows; y++) for (let x = 0; x < w; x += 2) strip.push(dist[y * w + x]);
      strip.sort((p, q) => p - q);
      tol = Math.min(60, Math.max(11, strip[Math.floor(strip.length * 0.97)] * 2.5 + 7));
    }
    for (let i = 0; i < n; i++) mask[i] = dist[i] > tol ? 1 : 0;
    // top and bottom edges are background by definition
    for (let x = 0; x < w; x++) { mask[x] = 0; mask[(h - 1) * w + x] = 0; }
  }
  keepBig(mask, w, h, 0.02);
  closeGaps(mask, w, h, Math.max(2, Math.round(Math.max(w, h) * 0.012)));
  keepLargest(mask, w, h, 1);
  fillSmallHoles(mask, w, h, Math.round(n * 0.0008));
  return mask;
}

// mask from a probability map (for example the output of a background-removal network), any resolution
function maskFromProb(prob, pw, ph, w, h, thr = 0.5) {
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(ph - 1.001, Math.max(0, (y + 0.5) / h * ph - 0.5)), y0 = fy | 0, ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(pw - 1.001, Math.max(0, (x + 0.5) / w * pw - 0.5)), x0 = fx | 0, tx = fx - x0, i = y0 * pw + x0;
      const v = (prob[i] * (1 - tx) + prob[i + 1] * tx) * (1 - ty) + (prob[i + pw] * (1 - tx) + prob[i + pw + 1] * tx) * ty;
      mask[y * w + x] = v > thr ? 1 : 0;
    }
  }
  keepLargest(mask, w, h, 1);
  fillSmallHoles(mask, w, h, Math.round(w * h * 0.002));
  return mask;
}

function components(mask, w, h, val) {
  const label = new Int32Array(w * h);
  const sizes = [0];
  const stack = new Int32Array(w * h);
  let cur = 0;
  for (let s = 0; s < w * h; s++) {
    if (mask[s] !== val || label[s]) continue;
    cur++; let sp = 0, size = 0; stack[sp++] = s; label[s] = cur;
    while (sp) {
      const p = stack[--sp]; size++;
      const x = p % w, y = (p - x) / w;
      if (x > 0 && mask[p - 1] === val && !label[p - 1]) { label[p - 1] = cur; stack[sp++] = p - 1; }
      if (x < w - 1 && mask[p + 1] === val && !label[p + 1]) { label[p + 1] = cur; stack[sp++] = p + 1; }
      if (y > 0 && mask[p - w] === val && !label[p - w]) { label[p - w] = cur; stack[sp++] = p - w; }
      if (y < h - 1 && mask[p + w] === val && !label[p + w]) { label[p + w] = cur; stack[sp++] = p + w; }
    }
    sizes.push(size);
  }
  return { label, sizes };
}
function keepLargest(mask, w, h, val) {
  const { label, sizes } = components(mask, w, h, val);
  let best = 0;
  for (let i = 1; i < sizes.length; i++) if (sizes[i] > (sizes[best] || 0)) best = i;
  for (let i = 0; i < w * h; i++) if (mask[i] === val && label[i] !== best) mask[i] = val ? 0 : 1;
}
// morphological closing: bridges thin gaps where the object happens to match the background
function closeGaps(mask, w, h, k) {
  const inv = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) inv[i] = mask[i] ? 0 : 1;
  const d1 = distanceTransform(inv, w, h, true);
  const dil = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) dil[i] = d1[i] <= k ? 1 : 0;
  const d2 = distanceTransform(dil, w, h, true);
  for (let i = 0; i < w * h; i++) if (!mask[i] && dil[i] && d2[i] > k) mask[i] = 1;
}
function keepBig(mask, w, h, frac) { // drop components much smaller than the largest one
  const { label, sizes } = components(mask, w, h, 1);
  let big = 0; for (let i = 1; i < sizes.length; i++) big = Math.max(big, sizes[i]);
  for (let i = 0; i < w * h; i++) if (mask[i] && sizes[label[i]] < big * frac) mask[i] = 0;
}
function fillSmallHoles(mask, w, h, minSize) { // never fills background that touches the image border
  const { label, sizes } = components(mask, w, h, 0);
  const edge = new Uint8Array(sizes.length);
  for (let x = 0; x < w; x++) { edge[label[x]] = 1; edge[label[(h - 1) * w + x]] = 1; }
  for (let y = 0; y < h; y++) { edge[label[y * w]] = 1; edge[label[y * w + w - 1]] = 1; }
  for (let i = 0; i < w * h; i++) if (mask[i] === 0 && !edge[label[i]] && sizes[label[i]] < minSize) mask[i] = 1;
}

// chamfer distance transform (distance to nearest 0 pixel), in pixels
function distanceTransform(mask, w, h, open = false) {
  const d = new Float32Array(w * h), INF = 1e9, A = 1, B = 1.4142, E = open ? INF : 1;
  for (let i = 0; i < w * h; i++) d[i] = mask[i] ? INF : 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (!d[i]) continue;
    let v = d[i];
    if (x > 0) v = Math.min(v, d[i - 1] + A); else v = Math.min(v, E);
    if (y > 0) {
      v = Math.min(v, d[i - w] + A);
      if (x > 0) v = Math.min(v, d[i - w - 1] + B);
      if (x < w - 1) v = Math.min(v, d[i - w + 1] + B);
    } else v = Math.min(v, E);
    d[i] = v;
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x; if (!d[i]) continue;
    let v = d[i];
    if (x < w - 1) v = Math.min(v, d[i + 1] + A); else v = Math.min(v, E);
    if (y < h - 1) {
      v = Math.min(v, d[i + w] + A);
      if (x < w - 1) v = Math.min(v, d[i + w + 1] + B);
      if (x > 0) v = Math.min(v, d[i + w - 1] + B);
    } else v = Math.min(v, E);
    d[i] = v;
  }
  return d;
}

// ---------- per-view outline ----------
// Each side photo is treated as an orthographic view, tilted down by an angle e that is read from
// how much the bottom outline curves (a camera above the cup sees the base as an ellipse).
function analyzeView(img, mask) {
  const w = img.width, h = img.height;
  let y0 = -1, y1 = -1, maxW = 0;
  const L = new Int32Array(h).fill(-1), R = new Int32Array(h).fill(-1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) if (mask[y * w + x]) { L[y] = x; break; }
    if (L[y] < 0) continue;
    for (let x = w - 1; x >= 0; x--) if (mask[y * w + x]) { R[y] = x; break; }
    if (y0 < 0) y0 = y; y1 = y; maxW = Math.max(maxW, R[y] - L[y] + 1);
  }
  if (y0 < 0 || y1 - y0 < 10) throw new Error('no-object');
  // thin things sticking out of the top (a straw) are not part of the body
  let yb = y0;
  while (yb < y1 && (L[yb] < 0 || R[yb] - L[yb] + 1 < maxW * 0.25)) yb++;
  const span = y1 - yb + 1;
  const half = (y) => (L[y] < 0 ? 0 : (R[y] - L[y] + 1) / 2);
  // axis of rotation: centre of the lower part of the body
  const mids = [];
  for (let y = Math.round(yb + span * 0.6); y < Math.round(yb + span * 0.97); y++) if (L[y] >= 0) mids.push((L[y] + R[y] + 1) / 2);
  mids.sort((p, q) => p - q);
  const axis = mids.length ? mids[mids.length >> 1] : (L[y1] + R[y1] + 1) / 2;
  // tilt from the bottom curve: bottom(x) = yL + hb*sinE*sqrt(1 - (dx/hb)^2)
  const bottom = new Float32Array(w).fill(-1);
  for (let x = 0; x < w; x++) for (let y = y1; y >= yb; y--) if (mask[y * w + x]) { bottom[x] = y + 1; break; }
  let hb = half(Math.round(y1 - span * 0.08)) || half(y1), sinE = 0, yL = y1 + 1;
  for (let it = 0; it < 3 && hb > 4; it++) {
    let n = 0, st = 0, sy = 0, stt = 0, sty = 0;
    for (let x = Math.ceil(axis - hb * 0.85); x <= Math.floor(axis + hb * 0.85); x++) {
      if (x < 0 || x >= w || bottom[x] < 0) continue;
      const dx = (x + 0.5 - axis) / hb, t = Math.sqrt(Math.max(0, 1 - dx * dx));
      n++; st += t; sy += bottom[x]; stt += t * t; sty += t * bottom[x];
    }
    const den = n * stt - st * st;
    if (n < 8 || Math.abs(den) < 1e-6) break;
    const k = (n * sty - st * sy) / den, c0 = (sy - k * st) / n;
    sinE = Math.min(0.8, Math.max(0, k / hb));
    yL = c0 + (k - hb * sinE); // keep the lowest point where the fit put it
    const hb2 = half(Math.min(y1, Math.max(yb, Math.round(yL - 0.5))));
    if (hb2 > 4) hb = hb2;
  }
  yL = Math.min(y1 + 1, (bottom[Math.round(axis)] > 0 ? bottom[Math.round(axis)] : y1 + 1) - hb * sinE);
  const eB = Math.asin(sinE);
  // top: same fit on the upper outline. A dome lid bulges more than a rim, so never more tilt than at the base.
  let rTop = 0;
  for (let y = yb; y <= Math.round(yb + span * 0.15); y++) rTop = Math.max(rTop, half(y));
  let eT = eB;
  {
    const topY = new Float32Array(w).fill(-1);
    for (let x = 0; x < w; x++) for (let y = yb; y <= y1; y++) if (mask[y * w + x]) { topY[x] = y; break; }
    let n = 0, st = 0, sy = 0, stt = 0, sty = 0;
    for (let x = Math.ceil(axis - rTop * 0.85); x <= Math.floor(axis + rTop * 0.85); x++) {
      if (x < 0 || x >= w || topY[x] < 0) continue;
      const dx = (x + 0.5 - axis) / rTop, t = Math.sqrt(Math.max(0, 1 - dx * dx));
      n++; st += t; sy += topY[x]; stt += t * t; sty += t * topY[x];
    }
    const den = n * stt - st * st;
    if (n >= 8 && Math.abs(den) > 1e-6 && rTop > 4) {
      const k = -(n * sty - st * sy) / den; // the top outline rises towards the middle
      eT = Math.min(eB, Math.asin(Math.min(0.8, Math.max(0, k / rTop))));
    }
  }
  const D = eT - eB;
  const mc = Math.abs(D) < 1e-4 ? Math.cos(eB) : (Math.sin(eT) - Math.sin(eB)) / D;
  const yTop = yb + rTop * Math.sin(eT);
  const Hpx = Math.max(10, (yL - yTop) / mc), s = HN / Hpx;
  const vw = { img, mask, w, h, y0: yb, y1, hk: span, s, axis, yL, eB, D, Hpx, tilt: eB, tiltTop: eT };
  const a = new Float32Array(HN), b = new Float32Array(HN);
  for (let i = 0; i < HN; i++) {
    const y = Math.min(y1, Math.max(yb, Math.round(yL - liftPx(vw, (HN - i - 0.5) / s) - 0.5)));
    if (L[y] < 0) { a[i] = b[i] = 0; continue; }
    a[i] = Math.max(0, (axis - L[y]) * s); b[i] = Math.max(0, (R[y] + 1 - axis) * s);
  }
  vw.a = a; vw.b = b;
  return vw;
}
// tilt at height Y (pixels along the object), and how far up the image a point on the axis at that height sits
const tiltAt = (vw, Y) => vw.eB + vw.D * Y / vw.Hpx;
function liftPx(vw, Y) {
  if (Math.abs(vw.D) < 1e-4) return Y * Math.cos(vw.eB);
  return vw.Hpx / vw.D * (Math.sin(vw.eB + vw.D * Y / vw.Hpx) - Math.sin(vw.eB));
}
// image position of a surface point (radius rr, angle th, height y) seen by view vw at azimuth phi
function proj(vw, rr, th, y, phi) {
  const sn = Math.sin(th - phi), cs = Math.cos(th - phi), Y = y / vw.s;
  return [vw.axis + rr * sn / vw.s, vw.yL - liftPx(vw, Y) + rr * cs * Math.sin(tiltAt(vw, Y)) / vw.s];
}
// image row -> profile height (0 at the base, HN at the top)
function profY(vw, row) {
  const C = vw.yL - row;
  if (Math.abs(vw.D) < 1e-4) return C / Math.cos(vw.eB) * vw.s;
  const sv = Math.min(1, Math.max(-1, Math.sin(vw.eB) + C * vw.D / vw.Hpx));
  return (Math.asin(sv) - vw.eB) * vw.Hpx / vw.D * vw.s;
}

function smooth(arr, k) {
  const out = new Float32Array(arr.length);
  for (let i = 0; i < arr.length; i++) {
    let sum = 0, cnt = 0;
    for (let j = -k; j <= k; j++) { const q = i + j; if (q >= 0 && q < arr.length) { sum += arr[q]; cnt++; } }
    out[i] = sum / cnt;
  }
  return out;
}

function sample(img, x, y, out) {
  const w = img.width, h = img.height;
  x = Math.min(w - 1.001, Math.max(0, x)); y = Math.min(h - 1.001, Math.max(0, y));
  const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, d = img.data;
  const p = (y0 * w + x0) * 4, q = p + w * 4;
  for (let c = 0; c < 3; c++) {
    out[c] = (d[p + c] * (1 - fx) + d[p + 4 + c] * fx) * (1 - fy) + (d[q + c] * (1 - fx) + d[q + 4 + c] * fx) * fy;
  }
}

// see-through look for clear cups: light pixels (background seen through plastic) become transparent
function glassAlpha(tex) {
  const d = tex.data;
  for (let i = 0; i < d.length; i += 4) {
    const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const t = Math.min(1, Math.max(0, (l - 70) / 130)), sm = t * t * (3 - 2 * t);
    d[i + 3] = Math.round(255 * (1 - 0.72 * sm));
  }
}

// ---------- main ----------
// sides: [front, right, back, left]; any of them may be null, at least one is needed.
// opts: {top, tol, keepShadow, masks, topMask, diameterCm, heightCm, capColor, noHandle, glass, texW, texH, seg, rowStep}
function reconstruct(sides, opts = {}) {
  const tol = opts.tol ?? 0;
  const PHI = [0, Math.PI / 2, Math.PI, Math.PI * 1.5];
  const views = sides.map((img, k) => (img ? analyzeView(img, opts.masks?.[k] || makeMask(img, tol, opts.keepShadow)) : null));
  const have = [0, 1, 2, 3].filter((k) => views[k]);
  if (!have.length) throw new Error('no-views');

  // body radius per row: a low middle value of the half-widths, so a handle seen in profile is ignored
  let r = new Float32Array(HN);
  for (let i = 0; i < HN; i++) {
    const v = [];
    for (const k of have) v.push(views[k].a[i], views[k].b[i]);
    v.sort((x, y) => x - y);
    const n = v.length;
    r[i] = n <= 2 ? v[0] : n <= 4 ? (v[0] + v[1]) / 2 : (v[(n >> 1) - 1] + v[n >> 1]) / 2;
  }
  { // median filter, then light smoothing; keep the very ends sharp
    const m = new Float32Array(HN);
    for (let i = 0; i < HN; i++) {
      const win = []; for (let j = -3; j <= 3; j++) win.push(r[Math.min(HN - 1, Math.max(0, i + j))]);
      win.sort((x, y) => x - y); m[i] = win[3];
    }
    const rs = smooth(smooth(m, 2), 2);
    for (let i = 0; i < HN; i++) r[i] = i < 3 || i >= HN - 3 ? m[i] : rs[i];
  }
  let rmax = 0; for (let i = 0; i < HN; i++) rmax = Math.max(rmax, r[i]);
  const scale = opts.diameterCm ? (opts.diameterCm / 100) / (2 * rmax) : ((opts.heightCm ?? 10) / 100) / HN;
  const maxSin = Math.max(...have.map((k) => Math.sin(views[k].tiltTop)));

  // ----- profile path: top cap -> wall -> bottom cap -----
  const path = [];
  const CAPT = 10, CAPB = 4, ROWSTEP = opts.rowStep ?? 2;
  for (let t = 0; t < CAPT; t++) path.push({ r: r[0] * t / CAPT, y: HN });
  for (let i = 0; i < HN; i += ROWSTEP) path.push({ r: r[i], y: HN - i - (i === 0 ? 0 : 0.5) });
  path.push({ r: r[HN - 1], y: 0 });
  for (let t = CAPB - 1; t >= 0; t--) path.push({ r: r[HN - 1] * t / CAPB, y: 0 });
  const NP = path.length;
  const arc = new Float32Array(NP);
  for (let j = 1; j < NP; j++) arc[j] = arc[j - 1] + Math.hypot(path[j].r - path[j - 1].r, path[j].y - path[j - 1].y);
  const total = arc[NP - 1];
  for (let j = 0; j < NP; j++) {
    const p = path[Math.max(0, j - 1)], q = path[Math.min(NP - 1, j + 1)];
    let nr = -(q.y - p.y), ny = q.r - p.r; const len = Math.hypot(nr, ny) || 1;
    path[j].nr = nr / len; path[j].ny = ny / len; path[j].v = arc[j] / total;
  }
  path[0].nr = 0; path[0].ny = 1; path[NP - 1].nr = 0; path[NP - 1].ny = -1;

  // ----- body mesh -----
  const SEG = opts.seg ?? 72, ring = SEG + 1;
  const pos = new Float32Array(NP * ring * 3), nor = new Float32Array(NP * ring * 3), uv = new Float32Array(NP * ring * 2);
  for (let j = 0; j < NP; j++) for (let k = 0; k <= SEG; k++) {
    const th = k / SEG * Math.PI * 2, sn = Math.sin(th), cs = Math.cos(th), o = (j * ring + k);
    pos[o * 3] = path[j].r * sn * scale; pos[o * 3 + 1] = path[j].y * scale; pos[o * 3 + 2] = path[j].r * cs * scale;
    nor[o * 3] = path[j].nr * sn; nor[o * 3 + 1] = path[j].ny; nor[o * 3 + 2] = path[j].nr * cs;
    uv[o * 2] = k / SEG; uv[o * 2 + 1] = path[j].v;
  }
  const idx = new Uint32Array((NP - 1) * SEG * 6); let ii = 0;
  for (let j = 0; j < NP - 1; j++) for (let k = 0; k < SEG; k++) {
    const a = j * ring + k, b = a + 1, c = a + ring, d = c + 1;
    idx[ii++] = a; idx[ii++] = c; idx[ii++] = b; idx[ii++] = b; idx[ii++] = c; idx[ii++] = d;
  }

  // ----- top photo (optional) -----
  let top = null;
  if (opts.top) {
    const tm = opts.topMask || makeMask(opts.top, tol, opts.keepShadow);
    fillSmallHoles(tm, opts.top.width, opts.top.height, Infinity); // seen from above the object is solid
    const dt = distanceTransform(tm, opts.top.width, opts.top.height);
    let best = 0; for (let i = 0; i < dt.length; i++) if (dt[i] > best) best = dt[i];
    let sx = 0, sy = 0, sn = 0; const tw = opts.top.width;
    for (let i = 0; i < dt.length; i++) if (dt[i] > best * 0.93) { sx += i % tw; sy += (i / tw) | 0; sn++; }
    top = { img: opts.top, cx: sx / sn + 0.5, cy: sy / sn + 0.5, R: best, mask: tm };
  }

  // flat colours for the caps, used where no photo sees them
  const col = [0, 0, 0];
  const band = (y, rr) => {
    const acc = [0, 0, 0]; let n = 0;
    for (const k of have) for (let t = -0.5; t <= 0.5; t += 0.125) {
      const [px, py] = proj(views[k], rr * Math.abs(t) * 2, PHI[k] + (t < 0 ? -Math.PI / 2 : Math.PI / 2), y, PHI[k]);
      sample(views[k].img, px, py, col);
      acc[0] += col[0]; acc[1] += col[1]; acc[2] += col[2]; n++;
    }
    return acc.map((x) => x / n);
  };
  const capTop = opts.capColor || band(HN * 0.97, r[Math.round(HN * 0.03)] * 0.9);
  const capBot = band(HN * 0.03, r[Math.round(HN * 0.97)] * 0.9);
  const capTopW = top ? 8 : 8 * Math.max(0.03, 1 - 3 * maxSin);

  // ----- body texture atlas -----
  const TW = opts.texW ?? 1024, TH = opts.texH ?? 512;
  const tex = new Uint8ClampedArray(TW * TH * 4);
  let seg = 0;
  for (let ty = 0; ty < TH; ty++) {
    const sv = (ty + 0.5) / TH;
    while (seg < NP - 2 && path[seg + 1].v < sv) seg++;
    const p = path[seg], q = path[seg + 1];
    const f = Math.min(1, Math.max(0, (sv - p.v) / Math.max(1e-6, q.v - p.v)));
    const pr = p.r + (q.r - p.r) * f, py = p.y + (q.y - p.y) * f;
    let nr = p.nr + (q.nr - p.nr) * f, ny = p.ny + (q.ny - p.ny) * f;
    const nl = Math.hypot(nr, ny) || 1; nr /= nl; ny /= nl;
    const yUse = Math.min(HN - 1.2, Math.max(1.2, py)); // stay inside the outline
    const rUse = Math.min(pr, Math.max(0, r[Math.min(HN - 1, Math.round(HN - yUse))] - 1.5)) * 0.985;
    for (let tx = 0; tx < TW; tx++) {
      const th = (tx + 0.5) / TW * Math.PI * 2;
      let R = 0, G = 0, B = 0, W = 0;
      for (const k of have) {
        const vw = views[k], e = tiltAt(vw, yUse / vw.s);
        const c = nr * Math.cos(th - PHI[k]) * Math.cos(e) + ny * Math.sin(e);
        if (c <= 0.05) continue;
        const wgt = c * c * c * c;
        const [px, pyy] = proj(vw, rUse, th, yUse, PHI[k]);
        sample(vw.img, px, pyy, col);
        R += col[0] * wgt; G += col[1] * wgt; B += col[2] * wgt; W += wgt;
      }
      if (ny > 0.3) {
        const wgt = ((ny - 0.3) / 0.7) ** 2 * capTopW;
        if (top) {
          const kk = top.R / rmax * 0.97;
          sample(top.img, top.cx + pr * Math.sin(th) * kk, top.cy + pr * Math.cos(th) * kk, col);
          R += col[0] * wgt; G += col[1] * wgt; B += col[2] * wgt;
        } else { R += capTop[0] * wgt; G += capTop[1] * wgt; B += capTop[2] * wgt; }
        W += wgt;
      } else if (ny < -0.3 && py < HN * 0.08) { // the base: no side photo sees it
        const wgt = ((-ny - 0.3) / 0.7) ** 2 * 8;
        R += capBot[0] * wgt; G += capBot[1] * wgt; B += capBot[2] * wgt; W += wgt;
      }
      if (W < 1e-4) { // no photo faces this point: borrow from the nearest photo
        for (const k of have) {
          let d = Math.abs(((th - PHI[k]) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
          const wgt = Math.exp(-3 * d);
          const [px, pyy] = proj(views[k], rUse, th, yUse, PHI[k]);
          sample(views[k].img, px, pyy, col);
          R += col[0] * wgt; G += col[1] * wgt; B += col[2] * wgt; W += wgt;
        }
      }
      const o = (ty * TW + tx) * 4;
      if (W > 0) { tex[o] = R / W; tex[o + 1] = G / W; tex[o + 2] = B / W; }
      else { tex[o] = capBot[0]; tex[o + 1] = capBot[1]; tex[o + 2] = capBot[2]; }
      tex[o + 3] = 255;
    }
  }

  const meshes = [{ name: 'body', positions: pos, normals: nor, uvs: uv, indices: idx, texture: { data: tex, width: TW, height: TH } }];

  // ----- handle (asymmetric part) -----
  const handle = opts.noHandle ? null : buildHandle(views, r, rmax, scale, PHI);
  if (handle) meshes.push(handle);
  if (opts.glass) for (const m of meshes) glassAlpha(m.texture);

  return { meshes, masks: views.map((v) => (v ? v.mask : null)), topMask: top?.mask || null, profile: r, hasHandle: !!handle,
    tilt: have.map((k) => [views[k].tilt, views[k].tiltTop]), size: { height: HN * scale, diameter: 2 * rmax * scale } };
}

function buildHandle(views, r, rmax, scale, PHI) {
  // which view / side shows the biggest bulge beyond the body radius?
  const thr = Math.max(3, rmax * 0.07);
  let best = null;
  for (let k = 0; k < 4; k++) for (const side of [-1, 1]) {
    if (!views[k]) continue;
    const e = side < 0 ? views[k].a : views[k].b;
    let area = 0, rows = 0;
    for (let i = 0; i < HN; i++) { const x = e[i] - r[i] - thr; if (x > 0) { area += x; rows++; } }
    if (!best || area > best.area) best = { k, side, area, rows };
  }
  if (!best || best.rows < HN * 0.08 || best.area < HN * rmax * 0.012) return null;
  const vw = views[best.k], { w, h, s, axis, mask } = vw, side = best.side;
  const inset = Math.max(2, rmax * 0.06);
  const rowOf = (y) => Math.min(HN - 1, Math.max(0, Math.floor(HN - profY(vw, y))));
  // wide region (reaches into the body) for thickness, narrow region for the mesh
  const wide = new Uint8Array(w * h), reg = new Uint8Array(w * h);
  for (let y = vw.y0; y <= vw.y1; y++) {
    const ri = r[rowOf(y)];
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      const off = (x + 0.5 - axis) * s * side;
      if (off > ri * 0.55) wide[y * w + x] = 1;
      if (off > ri - inset) reg[y * w + x] = 1;
    }
  }
  // drop slivers along the body edge: keep only pixels connected to a real bulge
  const core = new Uint8Array(w * h);
  for (let y = vw.y0; y <= vw.y1; y++) {
    const ri = r[rowOf(y)];
    for (let x = 0; x < w; x++) if (reg[y * w + x] && (x + 0.5 - axis) * s * side > ri + thr) core[y * w + x] = 1;
  }
  { // keep only what is close to the bulge, so the strip along the body edge is not meshed
    const inv = new Uint8Array(w * h); let n = 0;
    for (let i = 0; i < w * h; i++) { inv[i] = core[i] ? 0 : 1; n += core[i]; }
    if (n < 20) return null;
    const dc = distanceTransform(inv, w, h), reach = (thr + inset) / s + 2;
    for (let i = 0; i < w * h; i++) if (reg[i] && dc[i] > reach) reg[i] = 0;
  }
  keepBig(reg, w, h, 0.25);
  const dt = distanceTransform(wide, w, h);
  let T = 0; for (let i = 0; i < w * h; i++) if (reg[i] && core[i]) T = Math.max(T, dt[i]);
  if (T < 1.5) return null;
  T = Math.min(T, rmax / s * 0.45);

  // rounded thickness per pixel, smoothed so the surface has no stair steps
  let hf = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) if (wide[i]) { const d = Math.min(T, dt[i]); hf[i] = Math.sqrt(Math.max(0, T * T - (T - d) * (T - d))); }
  for (let pass = 0, np = Math.min(12, Math.max(3, Math.round(T * 0.7))); pass < np; pass++) {
    const nx = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x; if (!wide[i]) continue;
      nx[i] = (hf[i] * 4 + hf[i - 1] + hf[i + 1] + hf[i - w] + hf[i + w]) / 8;
    }
    hf = nx;
  }
  const g = Math.max(1, Math.round(vw.hk / 170)); // grid step in pixels
  const gw = Math.ceil(w / g) + 1, gh = Math.ceil(h / g) + 1;
  const cellIn = (cx, cy) => {
    if (cx < 0 || cy < 0) return 0;
    const x = Math.min(w - 1, cx * g + (g >> 1)), y = Math.min(h - 1, cy * g + (g >> 1));
    return cx * g < w && cy * g < h ? reg[y * w + x] : 0;
  };
  const cellWide = (cx, cy) => {
    if (cx < 0 || cy < 0 || cx * g >= w || cy * g >= h) return 0;
    return wide[Math.min(h - 1, cy * g + (g >> 1)) * w + Math.min(w - 1, cx * g + (g >> 1))];
  };
  const vid = new Int32Array(gw * gh).fill(-1);
  const P = [], N = [], UV = [], I = [];
  const right = [Math.cos(PHI[best.k]), 0, -Math.sin(PHI[best.k])], cam = [Math.sin(PHI[best.k]), 0, Math.cos(PHI[best.k])];
  const vert = (gx, gy) => {
    const key = gy * gw + gx; if (vid[key] >= 0) return vid[key];
    // thickness: 0 on the silhouette border, round in the middle
    let hgt = 0;
    if (cellWide(gx - 1, gy - 1) && cellWide(gx, gy - 1) && cellWide(gx - 1, gy) && cellWide(gx, gy)) {
      const x = Math.min(w - 1, gx * g), y = Math.min(h - 1, gy * g);
      hgt = (hf[y * w + x] + hf[y * w + Math.max(0, x - 1)] + hf[Math.max(0, y - 1) * w + x] + hf[Math.max(0, y - 1) * w + Math.max(0, x - 1)]) / 4 * s;
    }
    const u = (gx * g - axis) * s, yy = profY(vw, gy * g);
    const ri = r[rowOf(Math.min(vw.y1, Math.max(vw.y0, gy * g)))], off = u * side;
    if (off < ri) hgt = Math.min(hgt, Math.sqrt(Math.max(0, ri * ri - off * off)) * 0.85); // stay inside the body where they join
    const id = P.length / 3;
    for (const sg of [1, -1]) {
      P.push((u * right[0] + sg * hgt * cam[0]) * scale, yy * scale, (u * right[2] + sg * hgt * cam[2]) * scale);
      N.push(0, 0, 0); UV.push(gx * g / w, gy * g / h);
    }
    vid[key] = id; return id;
  };
  for (let cy = 0; cy < gh - 1; cy++) for (let cx = 0; cx < gw - 1; cx++) {
    if (!cellIn(cx, cy)) continue;
    const a = vert(cx, cy), b = vert(cx + 1, cy), c = vert(cx, cy + 1), d = vert(cx + 1, cy + 1);
    I.push(a, c, b, b, c, d);             // front (towards camera)
    I.push(a + 1, b + 1, c + 1, b + 1, d + 1, c + 1); // back
  }
  if (!I.length) return null;
  const pos = new Float32Array(P), nor = new Float32Array(N);
  // soften the pixel stair-steps of the outline: a few rounds of neighbour averaging on the grid
  for (let pass = 0; pass < 3; pass++) {
    const src = new Float32Array(pos);
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
      const id = vid[gy * gw + gx]; if (id < 0) continue;
      const nb = [];
      if (gx > 0 && vid[gy * gw + gx - 1] >= 0) nb.push(vid[gy * gw + gx - 1]);
      if (gx < gw - 1 && vid[gy * gw + gx + 1] >= 0) nb.push(vid[gy * gw + gx + 1]);
      if (gy > 0 && vid[(gy - 1) * gw + gx] >= 0) nb.push(vid[(gy - 1) * gw + gx]);
      if (gy < gh - 1 && vid[(gy + 1) * gw + gx] >= 0) nb.push(vid[(gy + 1) * gw + gx]);
      if (nb.length < 2) continue;
      for (const sd of [0, 1]) for (let c = 0; c < 3; c++) {
        let a = 0; for (const q of nb) a += src[(q + sd) * 3 + c];
        pos[(id + sd) * 3 + c] = src[(id + sd) * 3 + c] * 0.5 + a / nb.length * 0.5;
      }
    }
  }
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const o of [a, b, c]) { nor[o] += nx; nor[o + 1] += ny; nor[o + 2] += nz; }
  }
  for (let i = 0; i < nor.length; i += 3) {
    const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1; nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l;
  }
  // texture = the photo, with object colours bled over the outline so no background shows on the edges
  const tx = new Uint8ClampedArray(vw.img.data);
  let valid = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; valid[i] = mask[i] && mask[i - 1] && mask[i + 1] && mask[i - w] && mask[i + w] && mask[i - w - 1] && mask[i + w + 1] && mask[i - w + 1] && mask[i + w - 1] ? 1 : 0;
  }
  for (let pass = 0; pass < 6; pass++) {
    const nv = new Uint8Array(valid);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x; if (valid[i]) continue;
      let R = 0, G = 0, B = 0, n = 0;
      for (const j of [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1]) if (valid[j]) { R += tx[j * 4]; G += tx[j * 4 + 1]; B += tx[j * 4 + 2]; n++; }
      if (n) { tx[i * 4] = R / n; tx[i * 4 + 1] = G / n; tx[i * 4 + 2] = B / n; nv[i] = 1; }
    }
    valid = nv;
  }
  for (let i = 0; i < w * h; i++) tx[i * 4 + 3] = 255;
  return { name: 'handle', positions: pos, normals: nor, uvs: new Float32Array(UV), indices: new Uint32Array(I),
    texture: { data: tx, width: w, height: h }, view: best.k };
}

// ---------- GLB writer ----------
// meshes: [{positions, normals, uvs, indices, png: Uint8Array}], opts {glass}
function writeGLB(meshes, opts = {}) {
  const chunks = []; let offset = 0;
  const views = [], accessors = [], images = [], textures = [], materials = [], gmeshes = [], nodes = [];
  const add = (arr, target) => {
    const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    const pad = (4 - (bytes.length % 4)) % 4;
    views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, ...(target ? { target } : {}) });
    chunks.push(bytes); if (pad) chunks.push(new Uint8Array(pad));
    offset += bytes.length + pad; return views.length - 1;
  };
  meshes.forEach((m, mi) => {
    const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
    for (let i = 0; i < m.positions.length; i += 3) for (let c = 0; c < 3; c++) {
      min[c] = Math.min(min[c], m.positions[i + c]); max[c] = Math.max(max[c], m.positions[i + c]);
    }
    const n = m.positions.length / 3;
    const aP = accessors.push({ bufferView: add(m.positions, 34962), componentType: 5126, count: n, type: 'VEC3', min, max }) - 1;
    const aN = accessors.push({ bufferView: add(m.normals, 34962), componentType: 5126, count: n, type: 'VEC3' }) - 1;
    const aU = accessors.push({ bufferView: add(m.uvs, 34962), componentType: 5126, count: n, type: 'VEC2' }) - 1;
    let maxI = 0; for (let i = 0; i < m.indices.length; i++) if (m.indices[i] > maxI) maxI = m.indices[i];
    const ind = maxI < 65535 ? Uint16Array.from(m.indices) : m.indices;
    const aI = accessors.push({ bufferView: add(ind, 34963), componentType: ind instanceof Uint16Array ? 5123 : 5125, count: ind.length, type: 'SCALAR' }) - 1;
    images.push({ bufferView: add(m.png), mimeType: m.mime || 'image/png' });
    textures.push(m.mime === 'image/webp' ? { sampler: 0, extensions: { EXT_texture_webp: { source: mi } } } : { source: mi, sampler: 0 });
    materials.push({
      name: m.name || 'mat' + mi, doubleSided: true,
      pbrMetallicRoughness: { baseColorTexture: { index: mi }, baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: opts.glass ? 0.08 : 0.55 },
      ...(opts.glass ? { alphaMode: 'BLEND' } : {}),
    });
    gmeshes.push({ name: m.name, primitives: [{ attributes: { POSITION: aP, NORMAL: aN, TEXCOORD_0: aU }, indices: aI, material: mi }] });
    nodes.push({ mesh: mi, name: m.name });
  });
  const json = {
    asset: { version: '2.0', generator: 'salas-photo3d' }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes,
    meshes: gmeshes, materials, textures, images, samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 33071 }],
    accessors, bufferViews: views, buffers: [{ byteLength: offset }],
  };
  if (meshes.some((m) => m.mime === 'image/webp')) json.extensionsUsed = json.extensionsRequired = ['EXT_texture_webp'];
  let jb = new TextEncoder().encode(JSON.stringify(json));
  const jpad = (4 - (jb.length % 4)) % 4;
  const totalLen = 12 + 8 + jb.length + jpad + 8 + offset;
  const out = new Uint8Array(totalLen), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, totalLen, true);
  dv.setUint32(12, jb.length + jpad, true); dv.setUint32(16, 0x4e4f534a, true);
  out.set(jb, 20); for (let i = 0; i < jpad; i++) out[20 + jb.length + i] = 0x20;
  let o = 20 + jb.length + jpad;
  dv.setUint32(o, offset, true); dv.setUint32(o + 4, 0x004e4942, true); o += 8;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}


  const SEG = 320, MAXPX = 900, ORDER = ['front', 'right', 'back', 'left'];
  const loadJS = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('load ' + src)); document.head.append(s); });
  const getText = src => fetch(src).then(r => { if (!r.ok) throw new Error('fetch ' + src); return r.text(); });
  const getBytes = src => fetch(src).then(r => { if (!r.ok) throw new Error('fetch ' + src); return r.arrayBuffer(); }).then(b => new Uint8Array(b));
  const b64bytes = s => { const bin = atob(s), u8 = new Uint8Array(bin.length); for (let j = 0; j < bin.length; j++) u8[j] = bin.charCodeAt(j); return u8; };
  function bytesB64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }

  /* ---------- AI background removal ---------- */
  let segP = null;
  function getSeg() {
    return segP ||= (async () => {
      if (typeof ort === 'undefined') await loadJS(BASE + 'ort.min.js');
      if (typeof ort === 'undefined') throw new Error('no-runtime');
      ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false;
      const model = b64bytes((await getText(BASE + 'u2netp.txt')).trim());
      try {
        const url = URL.createObjectURL(new Blob([await getBytes(BASE + 'ort-wasm-simd.wasm')], { type: 'application/wasm' }));
        ort.env.wasm.wasmPaths = { 'ort-wasm-simd.wasm': url, 'ort-wasm.wasm': url };
        return await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
      } catch (e) {
        console.warn('photo3d: wasm failed, trying webgl', e);
        return await ort.InferenceSession.create(model, { executionProviders: ['webgl'] });
      }
    })().catch(e => { segP = null; throw e; });
  }
  const probs = new WeakMap();
  async function probOf(img) {
    if (probs.has(img)) return probs.get(img);
    const session = await getSeg();
    const t = document.createElement('canvas'); t.width = img.width; t.height = img.height; t.getContext('2d').putImageData(img, 0, 0);
    const c = document.createElement('canvas'); c.width = c.height = SEG; const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high'; g.drawImage(t, 0, 0, SEG, SEG);
    const d = g.getImageData(0, 0, SEG, SEG).data, N = SEG * SEG, x = new Float32Array(3 * N);
    let mx = 1; for (let i = 0; i < d.length; i++) if ((i & 3) !== 3 && d[i] > mx) mx = d[i];
    for (let p = 0; p < N; p++) { x[p] = (d[p * 4] / mx - .485) / .229; x[N + p] = (d[p * 4 + 1] / mx - .456) / .224; x[2 * N + p] = (d[p * 4 + 2] / mx - .406) / .225; }
    const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, SEG, SEG]) });
    const o = out[session.outputNames[0]].data;
    let lo = Infinity, hi = -Infinity; for (let i = 0; i < N; i++) { if (o[i] < lo) lo = o[i]; if (o[i] > hi) hi = o[i]; }
    const pr = new Float32Array(N); for (let i = 0; i < N; i++) pr[i] = (o[i] - lo) / (hi - lo || 1);
    probs.set(img, pr); return pr;
  }
  const hasAlpha = img => { let n = 0; for (let i = 3; i < img.data.length; i += 4) if (img.data[i] < 128) n++; return n > img.data.length / 4 * .02; };

  /* ---------- images ---------- */
  async function imageData(file) {
    let src;
    try { src = await createImageBitmap(file); } catch (e) {
      src = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('not-image')); im.src = r.result; }; r.onerror = () => no(new Error('not-image')); r.readAsDataURL(file); });
    }
    const W = src.width || src.naturalWidth, H = src.height || src.naturalHeight, k = Math.min(1, MAXPX / Math.max(W, H));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(W * k)); c.height = Math.max(1, Math.round(H * k));
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0, c.width, c.height);
    return g.getImageData(0, 0, c.width, c.height);
  }
  // the photo with everything outside the mask made transparent (mask null = keep as is)
  function cutout(img, mask) {
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const out = new ImageData(new Uint8ClampedArray(img.data), img.width, img.height);
    if (mask) for (let i = 0; i < mask.length; i++) if (!mask[i]) out.data[i * 4 + 3] = 0;
    c.getContext('2d').putImageData(out, 0, 0); return c;
  }
  const toBlob = (c, type, q) => new Promise(r => c.toBlob(r, type, q));
  async function encodeTex(t, glass, q, half) {
    let c = document.createElement('canvas'); c.width = t.width; c.height = t.height;
    c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(t.data), t.width, t.height), 0, 0);
    if (half) { const h = document.createElement('canvas'); h.width = t.width >> 1; h.height = t.height >> 1; h.getContext('2d').drawImage(c, 0, 0, h.width, h.height); c = h; }
    let b = null;
    if (glass) { b = await toBlob(c, 'image/webp', q); if (!b || b.type !== 'image/webp') b = await toBlob(c, 'image/png'); }
    else b = await toBlob(c, 'image/jpeg', q);
    return { png: new Uint8Array(await b.arrayBuffer()), mime: b.type };
  }

  /* ---------- the whole job ---------- */
  // photos: {front, right, back, left, top} as File/Blob (front is required)
  // o: {diameterCm, glass, noHandle, ai (default true), thr, maxChars, onStatus(step)}  step: 'read' | 'load' | 'cut' | 'shape' | 'pack'
  async function build(photos, o = {}) {
    const say = o.onStatus || (() => {});
    say('read');
    const imgs = {};
    for (const k of [...ORDER, 'top']) if (photos[k]) imgs[k] = photos[k] instanceof ImageData ? photos[k] : await imageData(photos[k]);
    if (!imgs.front) throw new Error('need-front');
    const ids = [...ORDER, 'top'].filter(k => imgs[k]);
    let mask = {}, ai = false;
    if (o.ai !== false) {
      try {
        say(segP ? 'cut' : 'load'); await getSeg(); say('cut');
        for (const k of ids) if (!hasAlpha(imgs[k])) mask[k] = maskFromProb(await probOf(imgs[k]), SEG, SEG, imgs[k].width, imgs[k].height, o.thr ?? .5);
        ai = true;
      } catch (e) { console.warn('photo3d: AI cut-out unavailable, using the background colour', e); mask = {}; }
    }
    say('shape');
    await new Promise(r => setTimeout(r, 30));
    const res = reconstruct(ORDER.map(k => imgs[k] || null), {
      top: imgs.top || null, masks: ORDER.map(k => mask[k] || null), topMask: mask.top || null,
      diameterCm: o.diameterCm || 8.5, noHandle: !!o.noHandle, glass: !!o.glass, seg: 48, rowStep: 3,
    });
    say('pack');
    const max = o.maxChars || 1.1e6;
    let glb = null, url = '';
    for (const [q, half] of [[.82, false], [.68, false], [.7, true], [.55, true]]) {
      const meshes = [];
      for (const m of res.meshes) meshes.push({ ...m, ...(await encodeTex(m.texture, !!o.glass, q, half)) });
      glb = writeGLB(meshes, { glass: !!o.glass }); url = 'data:model/gltf-binary;base64,' + bytesB64(glb);
      if (url.length <= max) break;
    }
    if (url.length > max) throw new Error('too-big');
    const masks = {}; ORDER.forEach((k, n) => { if (imgs[k]) masks[k] = res.masks[n]; }); if (imgs.top) masks.top = res.topMask;
    return { url, bytes: glb.length, ai, size: res.size, hasHandle: res.hasHandle, sides: ORDER.filter(k => imgs[k]).length, top: !!imgs.top,
      cutout: cutout(imgs.front, masks.front), masks, imgs };
  }

  window.Photo3D = { build, imageData, cutout, warm: () => getSeg().then(() => true, () => false) };
})();
