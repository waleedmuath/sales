/*
  Takes the owner's photo of an item and cuts its background away in the browser, ready to become 3D.
  Works best on a plain background (a table, a wall, a sheet of paper). A photo that already has a
  transparent background is kept as it is.
*/

export function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((ok, no) => {
    const url = URL.createObjectURL(file), img = new Image()
    img.onload = () => ok(img)
    img.onerror = () => no(new Error('not an image'))
    img.src = url
  })
}

function canvasOf(img: HTMLImageElement, max: number) {
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s))
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return c
}

/** Floods from the edges: every pixel joined to the border by similar colours is background. `tol` 8–90. */
function cutBackground(c: HTMLCanvasElement, tol: number) {
  const w = c.width, h = c.height, ctx = c.getContext('2d')!, D = ctx.getImageData(0, 0, w, h), p = D.data
  if ([0, w - 1, (h - 1) * w, h * w - 1].every(i => p[i * 4 + 3] < 20)) return c
  const bg = new Uint8Array(w * h), q = new Int32Array(w * h), seedOf = new Int32Array(w * h)
  let qh = 0, qt = 0
  const T = tol * tol * 3, step = (tol * 0.45) ** 2 * 3
  const d2 = (a: number, b: number) => { const x = p[a] - p[b], y = p[a + 1] - p[b + 1], z = p[a + 2] - p[b + 2]; return x * x + y * y + z * z }
  const push = (i: number) => { if (bg[i]) return; bg[i] = 1; seedOf[i] = i; q[qt++] = i }
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x) }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1) }
  while (qh < qt) {
    const i = q[qh++], x = i % w, y = (i / w) | 0, s4 = seedOf[i] * 4
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
      if (j < 0 || bg[j]) continue
      if (d2(j * 4, i * 4) < step && d2(j * 4, s4) < T) { bg[j] = 1; seedOf[j] = seedOf[i]; q[qt++] = j }
    }
  }
  for (let i = 0; i < w * h; i++) {
    if (bg[i]) { p[i * 4 + 3] = 0; continue }
    const x = i % w, y = (i / w) | 0
    const n = (x > 0 && bg[i - 1] ? 1 : 0) + (x < w - 1 && bg[i + 1] ? 1 : 0) + (y > 0 && bg[i - w] ? 1 : 0) + (y < h - 1 && bg[i + w] ? 1 : 0)
    if (n) p[i * 4 + 3] = n > 2 ? 60 : 150
  }
  ctx.putImageData(D, 0, 0)
  return c
}

/** Crops to what is left, with a small margin. */
function trim(c: HTMLCanvasElement) {
  const w = c.width, h = c.height, p = c.getContext('2d')!.getImageData(0, 0, w, h).data
  let x0 = w, y0 = h, x1 = -1, y1 = -1
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (p[(y * w + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  if (x1 < 0) return null
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1, m = Math.round(Math.max(cw, ch) * 0.03)
  const o = document.createElement('canvas'); o.width = cw + 2 * m; o.height = ch + 2 * m
  o.getContext('2d')!.drawImage(c, x0, y0, cw, ch, m, m, cw, ch)
  return o
}

/** The photo with its background removed, as a transparent PNG; null when nothing is left (lower `tol`). */
export async function cutout(img: HTMLImageElement, tol: number): Promise<Blob | null> {
  const c = trim(cutBackground(canvasOf(img, 1000), tol))
  if (!c) return null
  return new Promise(ok => c.toBlob(b => ok(b), 'image/png'))
}
