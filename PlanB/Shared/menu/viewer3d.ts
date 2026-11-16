/*
  A menu item the owner uploaded as one photo, shown in 3D (Admin preview and the guest's menu).
  No 3D library: a small WebGL scene built from the photo's cut-out alone.
  - 'cup'   (photo from the side: a cup, glass, bottle): the outline is spun around its middle into a
            real round body, so the guest can turn it all the way round.
  - 'plate' (photo from above: a plate, a bowl, a board): the cut-out is raised into a relief, thicker
            in the middle, with the photo's light and shade as texture.
  - 'glb'   (built in Admin from 1–4 phone photos around the item): a real model in a .glb file, read
            here by a small parser that understands the files this system writes.
  Returns a function that stops it. Without WebGL it does nothing and returns false, so the caller keeps the photo.
*/

import type { Model3D } from './types.ts'

type V3 = [number, number, number]
type M4 = Float32Array

const persp = (fov: number, asp: number, n: number, f: number): M4 => {
  const t = 1 / Math.tan(fov / 2), m = new Float32Array(16)
  m[0] = t / asp; m[5] = t; m[10] = (f + n) / (n - f); m[11] = -1; m[14] = (2 * f * n) / (n - f)
  return m
}
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
function lookAt(eye: V3, at: V3): M4 {
  const z = norm(sub(eye, at)), x = norm(cross([0, 1, 0], z)), y = cross(z, x)
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1])
}
function mul(a: M4, b: M4): M4 {
  const o = new Float32Array(16)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s }
  return o
}

interface Mesh { pos: number[]; uv: number[]; idx: number[] }

function normals(m: Mesh): Float32Array {
  const n = new Float32Array(m.pos.length)
  const P = (i: number): V3 => [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]]
  for (let t = 0; t < m.idx.length; t += 3) {
    const [a, b, c] = [m.idx[t], m.idx[t + 1], m.idx[t + 2]]
    const f = cross(sub(P(b), P(a)), sub(P(c), P(a)))
    for (const i of [a, b, c]) { n[i * 3] += f[0]; n[i * 3 + 1] += f[1]; n[i * 3 + 2] += f[2] }
  }
  for (let i = 0; i < n.length; i += 3) { const v = norm([n[i], n[i + 1], n[i + 2]]); n[i] = v[0]; n[i + 1] = v[1]; n[i + 2] = v[2] }
  return n
}

function grid(cols: number, rows: number, at: (c: number, r: number) => { p: V3; uv: [number, number] }): Mesh {
  const m: Mesh = { pos: [], uv: [], idx: [] }
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) { const v = at(c, r); m.pos.push(...v.p); m.uv.push(...v.uv) }
  const W = cols + 1
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const i = r * W + c; m.idx.push(i, i + W, i + 1, i + 1, i + W, i + W + 1) }
  return m
}

/** The photo's alpha (and brightness) at a small size, for the outline and the relief. */
function pixels(img: HTMLImageElement, max: number) {
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.max(2, Math.round(img.naturalWidth * s)), h = Math.max(2, Math.round(img.naturalHeight * s))
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const x = c.getContext('2d')!; x.drawImage(img, 0, 0, w, h)
  const d = x.getImageData(0, 0, w, h).data
  const a = new Float32Array(w * h), lum = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) { a[i] = d[i * 4 + 3] / 255; lum[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255 }
  return { w, h, a, lum }
}

/**
 * Spins the side outline into a round body. A cup is the same on both sides of its middle line, so each row
 * takes the wider of its two halves (a bite the background cut took out of one side comes back from the other),
 * and a mug's handle, cut off from the body by a gap, is left out. The picture is mirrored the same way.
 */
function cupMesh(img: HTMLImageElement): { mesh: Mesh; height: number; tex: HTMLCanvasElement } {
  const s = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.max(2, Math.round(img.naturalWidth * s)), h = Math.max(2, Math.round(img.naturalHeight * s))
  const tex = document.createElement('canvas'); tex.width = w; tex.height = h
  const ctx = tex.getContext('2d')!; ctx.drawImage(img, 0, 0, w, h)
  const D = ctx.getImageData(0, 0, w, h), d = D.data
  const on = (x: number, y: number) => d[(y * w + x) * 4 + 3] > 128

  // runs of each row, joined across small gaps (bites); the middle line is the median of the main runs' centres
  const gap = Math.max(2, Math.round(w * 0.06))
  const runs = (y: number) => {
    const out: [number, number][] = []
    for (let x = 0; x < w;) { if (!on(x, y)) { x++; continue } let e = x; while (e < w && on(e, y)) e++; const last = out[out.length - 1]; if (last && x - last[1] <= gap) last[1] = e - 1; else out.push([x, e - 1]); x = e }
    return out
  }
  const rowRuns = Array.from({ length: h }, (_, y) => runs(y))
  const widest = rowRuns.map(rs => rs.reduce<[number, number] | null>((b, r) => (!b || r[1] - r[0] > b[1] - b[0] ? r : b), null))
  const centres = widest.filter((r): r is [number, number] => !!r).map(r => (r[0] + r[1]) / 2).sort((a, b) => a - b)
  const axis = centres.length ? centres[centres.length >> 1] : w / 2
  let half = rowRuns.map(rs => {
    const r = rs.find(q => q[0] <= axis && q[1] >= axis) ?? rs.reduce<[number, number] | null>((b, q) => { const dq = Math.min(Math.abs(q[0] - axis), Math.abs(q[1] - axis)); return !b || dq < Math.min(Math.abs(b[0] - axis), Math.abs(b[1] - axis)) ? q : b }, null)
    return r ? Math.max(axis - r[0], r[1] - axis) : 0
  })
  // a median over nearby rows takes out the bumps where a handle joins the body
  const K = Math.max(2, Math.round(h * 0.02))
  half = half.map((v, y) => { if (!v) return 0; const win = half.slice(Math.max(0, y - K), y + K + 1).filter(Boolean).sort((a, b) => a - b); return win[win.length >> 1] })

  // fill the picture: what is missing on one side of the middle line is copied from the other side
  for (let y = 0; y < h; y++) {
    const r = half[y]
    for (let x = Math.max(0, Math.floor(axis - r)); x <= Math.min(w - 1, Math.ceil(axis + r)); x++) {
      const i = (y * w + x) * 4
      if (d[i + 3] > 128) continue
      const mx = Math.round(2 * axis - x)
      const j = (y * w + Math.min(w - 1, Math.max(0, mx))) * 4
      if (mx >= 0 && mx < w && d[j + 3] > 128) { d[i] = d[j]; d[i + 1] = d[j + 1]; d[i + 2] = d[j + 2]; d[i + 3] = 255 }
    }
    // still empty on both sides: the nearest filled pixel of the row, else the row above
    const x0 = Math.max(0, Math.floor(axis - r)), x1 = Math.min(w - 1, Math.ceil(axis + r))
    for (let x = x0; x <= x1 && r > 0; x++) {
      const i = (y * w + x) * 4
      if (d[i + 3] > 128) continue
      let j = -1
      for (let k = 1; k < w && j < 0; k++) { for (const xx of [x - k, x + k]) if (xx >= x0 && xx <= x1 && d[(y * w + xx) * 4 + 3] > 128) { j = (y * w + xx) * 4; break } if (x - k < x0 && x + k > x1) break }
      if (j < 0 && y > 0) j = i - w * 4
      if (j >= 0) { d[i] = d[j]; d[i + 1] = d[j + 1]; d[i + 2] = d[j + 2]; d[i + 3] = 255 }
    }
  }
  ctx.putImageData(D, 0, 0)

  let top = half.findIndex(v => v > 0), bot = h - 1
  while (bot > 0 && half[bot] === 0) bot--
  if (top < 0) { top = 0; bot = h - 1 }
  // fewer rows than pixels, smoothed so the body is not stepped
  const N = Math.min(120, bot - top), rows: number[] = []
  for (let k = 0; k <= N; k++) { const y = top + Math.round(((bot - top) * k) / N); let sum = 0, n = 0; for (let j = -2; j <= 2; j++) { const v = half[y + j]; if (v) { sum += v; n++ } } rows.push(n ? sum / n : 0) }
  const unit = 2 / w, height = (bot - top + 1) * unit, SEG = 72
  const vOf = (k: number) => (top + ((bot - top) * k) / N + 0.5) / h
  const body = grid(SEG, N, (c, k) => {
    const r = rows[k], th = -Math.PI + (2 * Math.PI * c) / SEG, sn = Math.sin(th)
    return { p: [r * unit * sn, height * (1 - k / N), r * unit * Math.cos(th)], uv: [(axis + r * 0.97 * sn) / w, vOf(k)] }
  })
  // bottom and top: a disc in the colour at the middle of that row
  for (const [k, up] of [[N, false], [0, true]] as const) {
    const r = rows[k] * unit, y = height * (1 - k / N), v = vOf(k), c0 = body.pos.length / 3
    body.pos.push(0, y, 0); body.uv.push(axis / w, v)
    for (let c = 0; c <= SEG; c++) { const th = -Math.PI + (2 * Math.PI * c) / SEG; body.pos.push(r * Math.sin(th), y, r * Math.cos(th)); body.uv.push(axis / w, v) }
    for (let c = 0; c < SEG; c++) up ? body.idx.push(c0, c0 + 1 + c, c0 + 2 + c) : body.idx.push(c0, c0 + 2 + c, c0 + 1 + c)
  }
  return { mesh: body, height, tex }
}

/** Raises the top-down cut-out: a dome from the blurred outline plus a little of the photo's light and shade. */
function plateMesh(img: HTMLImageElement, depth: number): Mesh {
  const { w, h, a, lum } = pixels(img, 160)
  const blur = (src: Float32Array, R: number) => {
    const t = new Float32Array(w * h), o = new Float32Array(w * h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let k = -R; k <= R; k++) s += src[y * w + Math.min(w - 1, Math.max(0, x + k))]; t[y * w + x] = s / (2 * R + 1) }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let k = -R; k <= R; k++) s += t[Math.min(h - 1, Math.max(0, y + k)) * w + x]; o[y * w + x] = s / (2 * R + 1) }
    return o
  }
  const R = Math.max(3, Math.round(Math.max(w, h) / 18)), dome = blur(blur(a, R), R), ht = blur(new Float32Array(w * h).map((_, i) => {
    // 0 at the outline (no wall of smeared picture at the edge), rising smoothly to the middle
    const rise = Math.sqrt(Math.min(1, Math.max(0, (dome[i] - 0.5) * 2)))
    return rise * (0.8 + lum[i] * 0.2)
  }), 1)
  const asp = h / w, C = 140, Rr = Math.round(C * asp)
  return grid(C, Rr, (c, r) => {
    const u = c / C, v = r / Rr, x = Math.min(w - 1, Math.round(u * (w - 1))), y = Math.min(h - 1, Math.round(v * (h - 1)))
    return { p: [u * 2 - 1, 0.04 + ht[y * w + x] * depth, (v * 2 - 1) * asp], uv: [u, v] }
  })
}

const VS = `attribute vec3 p;attribute vec3 n;attribute vec2 t;uniform mat4 M;varying vec3 vn;varying vec2 vt;varying vec3 vp;
void main(){vn=n;vt=t;vp=p;gl_Position=M*vec4(p,1.);}`
const FS = `precision mediump float;uniform sampler2D T;uniform int mode;uniform vec3 eye;varying vec3 vn;varying vec2 vt;varying vec3 vp;
void main(){
 if(mode==2){float d=length(vt*2.-1.);gl_FragColor=vec4(0.,0.,0.,.28*(1.-smoothstep(.2,1.,d)));return;}
 vec4 c=texture2D(T,vt);if(mode==1&&c.a<.5)discard;if(mode==4){if(c.a<.5)discard;gl_FragColor=vec4(c.rgb,1.);return;}if(mode==3&&c.a<.04)discard;
 vec3 N=normalize(vn);if(!gl_FrontFacing)N=-N;vec3 L=normalize(vec3(.5,1.,.7));vec3 V=normalize(eye-vp);
 float df=max(dot(N,L),0.);float sp=pow(max(dot(reflect(-L,N),V),0.),24.)*.18;
 gl_FragColor=vec4(c.rgb*(.55+.6*df)+sp,mode==3?c.a:1.);}`

export interface Viewer3D {
  stop: () => void
  /** how many ingredient pictures loaded (0: nothing to take apart) */
  layers: number
  /** takes the item apart: its ingredients fly out into a ring around it; false puts it back together */
  explode: (on: boolean) => void
}

const picture = (src: string) => new Promise<HTMLImageElement | null>(done => {
  const el = new Image()
  el.crossOrigin = 'anonymous'
  el.onload = () => done(el)
  el.onerror = () => done(null)
  el.src = src
})
/** The ingredient pictures of the model; one that fails to load is left out. */
const layerPics = async (model: Model3D) => (await Promise.all((model.layers ?? []).map(l => picture(l.src)))).filter((x): x is HTMLImageElement => !!x)

/** Draws `model` into `canvas` and lets the guest turn it with a finger or the mouse. */
export function mount3D(canvas: HTMLCanvasElement, model: Model3D, src = model.src): Promise<Viewer3D | false> {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: false })
  if (!gl) return Promise.resolve(false)
  if (model.kind === 'glb') {
    return fetch(src).then(r => { if (!r.ok) throw new Error('fetch'); return r.arrayBuffer() }).then(readGlb)
      .then(async parts => start(gl, canvas, { cup: true, height: parts.height, parts: parts.parts, layers: await layerPics(model) }) as Viewer3D | false).catch(() => false)
  }
  return new Promise(done => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onerror = () => done(false)
    img.onload = async () => {
      const layers = await layerPics(model)
      try {
        const cup = model.kind === 'cup'
        const built = cup ? cupMesh(img) : { mesh: plateMesh(img, model.depth ?? 0.35), height: 0.4, tex: img }
        done(start(gl, canvas, { cup, height: built.height, parts: [{ mesh: built.mesh, tex: built.tex, mode: cup ? 0 : 1 }], layers }))
      } catch { done(false) }
    }
    img.src = src
  })
}

interface Part { mesh: Mesh; tex: TexImageSource; mode: number }
interface Scene { cup: boolean; height: number; parts: Part[]; layers: HTMLImageElement[] }

/**
 * Reads a .glb written by the photo builder (Admin): every mesh has positions, texture coordinates,
 * indices and one picture inside the file. The model is set on the ground, centred, and scaled so its
 * widest point is one unit from the middle, like a spun cup.
 */
async function readGlb(buf: ArrayBuffer): Promise<{ parts: Part[]; height: number }> {
  const dv = new DataView(buf)
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('not glb')
  const jsonLen = dv.getUint32(12, true)
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)))
  const bin = 20 + jsonLen + 8
  const view = (i: number) => { const v = doc.bufferViews[i]; return { at: bin + (v.byteOffset ?? 0), len: v.byteLength as number } }
  const floats = (a: number) => { const acc = doc.accessors[a], v = view(acc.bufferView), n = acc.count * (acc.type === 'VEC3' ? 3 : 2); return Array.from(new Float32Array(buf.slice(v.at + (acc.byteOffset ?? 0), v.at + (acc.byteOffset ?? 0) + n * 4))) }
  const ints = (a: number) => { const acc = doc.accessors[a], v = view(acc.bufferView), at = v.at + (acc.byteOffset ?? 0); return Array.from(acc.componentType === 5125 ? new Uint32Array(buf.slice(at, at + acc.count * 4)) : new Uint16Array(buf.slice(at, at + acc.count * 2))) }
  const picture = async (i: number): Promise<TexImageSource> => {
    const im = doc.images[i], v = view(im.bufferView)
    const url = URL.createObjectURL(new Blob([new Uint8Array(buf, v.at, v.len)], { type: im.mimeType }))
    try {
      return await new Promise<HTMLImageElement>((ok, no) => { const el = new Image(); el.onload = () => ok(el); el.onerror = () => no(new Error('picture')); el.src = url })
    } finally { setTimeout(() => URL.revokeObjectURL(url), 5000) }
  }
  const parts: Part[] = []
  for (const m of doc.meshes as { primitives: { attributes: Record<string, number>; indices: number; material: number }[] }[]) {
    for (const pr of m.primitives) {
      const mat = doc.materials?.[pr.material], ti = mat?.pbrMetallicRoughness?.baseColorTexture?.index
      const t = ti === undefined ? null : doc.textures[ti]
      const src = t ? (t.extensions?.EXT_texture_webp?.source ?? t.source) : undefined
      if (src === undefined) continue
      parts.push({ mesh: { pos: floats(pr.attributes.POSITION), uv: floats(pr.attributes.TEXCOORD_0), idx: ints(pr.indices) }, tex: await picture(src), mode: 3 })
    }
  }
  if (!parts.length) throw new Error('empty glb')
  let minY = Infinity, maxY = -Infinity, far = 0, cx = 0, cz = 0, n = 0
  for (const p of parts) for (let i = 0; i < p.mesh.pos.length; i += 3) { cx += p.mesh.pos[i]; cz += p.mesh.pos[i + 2]; n++; minY = Math.min(minY, p.mesh.pos[i + 1]); maxY = Math.max(maxY, p.mesh.pos[i + 1]) }
  cx /= n; cz /= n
  for (const p of parts) for (let i = 0; i < p.mesh.pos.length; i += 3) far = Math.max(far, Math.hypot(p.mesh.pos[i] - cx, p.mesh.pos[i + 2] - cz))
  const k = 1 / (far || 1)
  for (const p of parts) for (let i = 0; i < p.mesh.pos.length; i += 3) { p.mesh.pos[i] = (p.mesh.pos[i] - cx) * k; p.mesh.pos[i + 1] = (p.mesh.pos[i + 1] - minY) * k; p.mesh.pos[i + 2] = (p.mesh.pos[i + 2] - cz) * k }
  return { parts, height: (maxY - minY) * k }
}

function start(gl: WebGLRenderingContext, canvas: HTMLCanvasElement, scene: Scene): Viewer3D {
  const sh = (type: number, s: string) => { const o = gl.createShader(type)!; gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o) ?? 'shader'); return o }
  const prog = gl.createProgram()!
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link')
  gl.useProgram(prog)
  gl.getExtension('OES_element_index_uint')

  const cup = scene.cup, built = { height: scene.height }
  const texture = (src: TexImageSource) => {
    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src)
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
    return tex
  }

  const size = cup ? Math.max(1, built.height / 2) * 1.25 : 1.3
  const shadow: Mesh = { pos: [-size, 0, -size, size, 0, -size, -size, 0, size, size, 0, size], uv: [0, 0, 1, 0, 0, 1, 1, 1], idx: [0, 2, 1, 1, 2, 3] }

  const loc = { p: gl.getAttribLocation(prog, 'p'), n: gl.getAttribLocation(prog, 'n'), t: gl.getAttribLocation(prog, 't') }
  const U = { M: gl.getUniformLocation(prog, 'M'), mode: gl.getUniformLocation(prog, 'mode'), eye: gl.getUniformLocation(prog, 'eye') }
  const upload = (m: Mesh) => {
    const buf = (data: Float32Array) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b }
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(m.idx), gl.STATIC_DRAW)
    return { p: buf(new Float32Array(m.pos)), n: buf(normals(m)), t: buf(new Float32Array(m.uv)), ib, count: m.idx.length }
  }
  const first = texture(scene.parts[0].tex)
  const objs = [{ g: upload(shadow), mode: 2, tex: first }, ...scene.parts.map((p, i) => ({ g: upload(p.mesh), mode: p.mode, tex: i ? texture(p.tex) : first }))]

  // the ingredients: each a picture standing upright, hidden inside the item until it is taken apart
  const layers = scene.layers.map(img => {
    const w = 0.78, h = Math.min(1.1, w * (img.naturalHeight / Math.max(1, img.naturalWidth)))
    return { g: upload({ pos: [-w / 2, h / 2, 0, w / 2, h / 2, 0, -w / 2, -h / 2, 0, w / 2, -h / 2, 0], uv: [0, 0, 1, 0, 0, 1, 1, 1], idx: [0, 2, 1, 1, 2, 3] }), tex: texture(img) }
  })
  let apart = 0, apartTo = 0

  // turning: drag to spin and tilt, it keeps spinning slowly on its own until touched
  let yaw = 0.5, pitch = cup ? 0.22 : 0.7, dist = cup ? 2.2 + built.height * 1.3 : 4.2, vel = 0.004, drag: { x: number; y: number } | null = null, idle = 0
  const down = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY }; vel = 0; canvas.setPointerCapture(e.pointerId) }
  const move = (e: PointerEvent) => {
    if (!drag) return
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y
    drag = { x: e.clientX, y: e.clientY }
    yaw -= dx * 0.01; vel = -dx * 0.0015
    pitch = Math.min(1.35, Math.max(-0.1, pitch + dy * 0.008))
  }
  const up = () => { drag = null; idle = performance.now() }
  const wheel = (e: WheelEvent) => { e.preventDefault(); dist = Math.min(9, Math.max(1.6, dist * (1 + Math.sign(e.deltaY) * 0.08))) }
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up)
  canvas.addEventListener('wheel', wheel, { passive: false })
  canvas.style.touchAction = 'none'

  gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
  let raf = 0
  const frame = (now: number) => {
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.round(canvas.clientWidth * dpr), H = Math.round(canvas.clientHeight * dpr)
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H }
    if (!drag) { yaw += vel; vel = vel * 0.95 + (now - idle > 1500 ? 0.004 : 0) * 0.05 }
    const at: V3 = [0, cup ? built.height / 2 : 0.1, 0]
    // a tall, narrow screen (a phone) needs the camera further back to fit the item's width
    apart += (apartTo - apart) * 0.09
    const far = dist * Math.max(1, 0.85 / (W / Math.max(1, H))) * (1 + 0.7 * apart)
    const eye: V3 = [at[0] + far * Math.cos(pitch) * Math.sin(yaw), at[1] + far * Math.sin(pitch), at[2] + far * Math.cos(pitch) * Math.cos(yaw)]
    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    const VP = mul(persp(0.7, W / Math.max(1, H), 0.05, 50), lookAt(eye, at))
    gl.uniformMatrix4fv(U.M, false, VP)
    gl.uniform3fv(U.eye, eye)
    for (const o of objs) {
      gl.uniform1i(U.mode, o.mode)
      gl.bindTexture(gl.TEXTURE_2D, o.tex)
      gl.depthMask(o.mode !== 2)
      for (const [k, b, n] of [['p', o.g.p, 3], ['n', o.g.n, 3], ['t', o.g.t, 2]] as const) { const l = loc[k]; if (l < 0) continue; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 0, 0) }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, o.g.ib)
      gl.drawElements(gl.TRIANGLES, o.g.count, gl.UNSIGNED_INT, 0)
    }
    if (apart > 0.01) {
      // a ring around the item, a little above its middle; every picture keeps facing the guest
      const R = 1.75 * apart, s = apart, cy = Math.cos(yaw), sy = Math.sin(yaw), mid = (cup ? built.height / 2 : 0.1) + 0.25
      gl.uniform1i(U.mode, 4); gl.depthMask(true)
      layers.forEach((l, k) => {
        const a = (k / layers.length) * Math.PI * 2 + 0.6
        const model = new Float32Array([s * cy, 0, -s * sy, 0, 0, s, 0, 0, s * sy, 0, s * cy, 0, R * Math.sin(a), mid + (k % 2 ? 0.28 : -0.12) * apart, R * Math.cos(a), 1])
        gl.uniformMatrix4fv(U.M, false, mul(VP, model))
        gl.bindTexture(gl.TEXTURE_2D, l.tex)
        for (const [n, b, c] of [['p', l.g.p, 3], ['n', l.g.n, 3], ['t', l.g.t, 2]] as const) { const at2 = loc[n]; if (at2 < 0) continue; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(at2); gl.vertexAttribPointer(at2, c, gl.FLOAT, false, 0, 0) }
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, l.g.ib)
        gl.drawElements(gl.TRIANGLES, l.g.count, gl.UNSIGNED_INT, 0)
      })
    }
    raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)

  return {
    layers: layers.length,
    explode: on => { apartTo = on ? 1 : 0 },
    stop: () => {
      cancelAnimationFrame(raf)
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up)
      canvas.removeEventListener('wheel', wheel)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }
}
