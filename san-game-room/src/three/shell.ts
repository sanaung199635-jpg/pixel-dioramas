// 注塑薄壳生成器：任意曲面上的一块面板，带圆角棱边、向内翻边、真实壁厚与解析法线（闭合网格，可做布尔运算）。
import * as THREE from 'three'

/** 角：a = 沿 x 方向半轴，b = 沿 y 方向半轴，m = 超椭圆指数（2 为椭圆，越大越方） */
export interface Corner { a: number; b: number; m?: number }
export interface Sheet {
  W: number; H: number
  /** 左下、右下、右上、左上 */
  c: [Corner, Corner, Corner, Corner]
  /** 平面坐标 → 空间位置（外表面） */
  at(px: number, py: number, out: THREE.Vector3): THREE.Vector3
  /** 外法线 = sign × (∂P/∂x × ∂P/∂y) */
  sign: 1 | -1
  /** 沿 x 加密的区间 [x0, x1, 步长]：小半径折弯处需要更多截面 */
  dense?: [number, number, number]
}
export interface RimPt { x: number; y: number; nx: number; ny: number }

/** 逆时针外轮廓 */
export function outline(W: number, H: number, c: Sheet['c'], step = 0.05, arc = 14, dense?: Sheet['dense']): RimPt[] {
  const out: RimPt[] = []
  const line = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number) => { if (dense && x0 !== x1) { const d = Math.sign(x1 - x0), L = Math.abs(x1 - x0); for (let q = step; q < L - 0.004;) { const x = x0 + d * q; out.push({ x, y: y0, nx, ny }); q += x > dense[0] && x < dense[1] ? dense[2] : Math.min(step, Math.max(dense[2], Math.min(Math.abs(x - dense[0]), Math.abs(x - dense[1])) * 0.6)) } return }
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / step)); for (let i = 1; i < n; i++) out.push({ x: x0 + ((x1 - x0) * i) / n, y: y0 + ((y1 - y0) * i) / n, nx, ny }) }
  const bend = (k: Corner, cx: number, cy: number, a0: number) => {
    const m = k.m ?? 2.2, n = Math.max(arc, Math.round((k.a + k.b) / step * 1.3))
    for (let i = 0; i <= n; i++) {
      const t = a0 + (i / n) * Math.PI / 2, co = Math.cos(t), si = Math.sin(t), ac = Math.abs(co) < 1e-9 ? 0 : Math.abs(co), as = Math.abs(si) < 1e-9 ? 0 : Math.abs(si)
      let nx = (Math.sign(co) * Math.pow(ac, 2 - 2 / m)) / k.a, ny = (Math.sign(si) * Math.pow(as, 2 - 2 / m)) / k.b; const l = Math.hypot(nx, ny); nx /= l; ny /= l
      out.push({ x: cx + Math.sign(co) * k.a * Math.pow(ac, 2 / m), y: cy + Math.sign(si) * k.b * Math.pow(as, 2 / m), nx, ny })
    }
  }
  const [bl, br, tr, tl] = c
  line(bl.a, 0, W - br.a, 0, 0, -1); bend(br, W - br.a, br.b, -Math.PI / 2)
  line(W, br.b, W, H - tr.b, 1, 0); bend(tr, W - tr.a, H - tr.b, 0)
  line(W - tr.a, H, tl.a, H, 0, 1); bend(tl, tl.a, H - tl.b, Math.PI / 2)
  line(0, H - tl.b, 0, bl.b, -1, 0); bend(bl, bl.a, bl.b, Math.PI)
  return out
}

const E = 0.002, a_ = new THREE.Vector3(), b_ = new THREE.Vector3()
/** 曲面在 (x,y) 处的位置、外法线与两个切向 */
export function frameAt(s: Sheet, x: number, y: number, P: THREE.Vector3, N: THREE.Vector3, X: THREE.Vector3, Y: THREE.Vector3) {
  s.at(x + E, y, a_); s.at(x - E, y, b_); X.copy(a_).sub(b_).divideScalar(2 * E)
  s.at(x, y + E, a_); s.at(x, y - E, b_); Y.copy(a_).sub(b_).divideScalar(2 * E)
  N.crossVectors(X, Y).multiplyScalar(s.sign).normalize(); s.at(x, y, P)
}

export interface ShellOpt { r?: number; wall?: number; flange?: number; th?: number; rings?: number[]; inner?: number; step?: number ; /** 某一段边缘的翻边额外加深量 */ wallAt?: (nx: number, ny: number) => number }
/** 一块面板：外表面 → 圆角棱 → 翻边 → 内表面 */
export function shellGeo(s: Sheet, o: ShellOpt = {}) {
  const { r = 0.012, wall = 0.042, flange = 0.02, th = 0.022, inner = 9, step = 0.05 } = o, rim = outline(s.W, s.H, s.c, step, 14, s.dense), n = rim.length
  const rings = o.rings ?? Array.from({ length: 26 }, (_, i) => 1 - Math.pow(1 - (i + 1) / 26, 1.35)).reverse() // 1 = 中轴，→0 = 边缘
  const horiz = s.W > s.H, half = Math.min(s.W, s.H) / 2
  const mid = (p: RimPt) => horiz ? [Math.max(half, Math.min(s.W - half, p.x)), s.H / 2] : [s.W / 2, Math.max(half, Math.min(s.H - half, p.y))]
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = []
  const P = new THREE.Vector3(), N = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), T = new THREE.Vector3(), v = new THREE.Vector3()
  let rows = 0
  /** i=向内收缩，t=向中轴插值，d=沿法线向内的深度，ang=法线朝向（0 外、90 侧、180 内、-90 朝内侧） */
  const ring = (i: number, t: number, d: number, ang: number, deep = 0) => {
    const ca = Math.cos(ang), sa = Math.sin(ang)
    for (const p of rim) {
      let x = p.x - p.nx * i, y = p.y - p.ny * i
      if (t > 0) { const [mx, my] = mid(p); x += (mx - x) * t; y += (my - y) * t }
      frameAt(s, x, y, P, N, X, Y)
      T.copy(X).multiplyScalar(p.nx).addScaledVector(Y, p.ny); T.addScaledVector(N, -T.dot(N)).normalize()
      P.addScaledVector(N, -d - deep * (o.wallAt ? o.wallAt(p.nx, p.ny) : 0)); v.copy(N).multiplyScalar(ca).addScaledVector(T, sa)
      pos.push(P.x, P.y, P.z); nor.push(v.x, v.y, v.z); uv.push(x, y)
    }
    rows++
  }
  const Q = Math.PI / 2, i0 = r * 1.6
  rings.forEach((t) => ring(i0, t, 0, 0)); ring(i0, 0, 0, 0)
  for (let k = 0; k <= 5; k++) { const a = (k / 5) * Q; ring(r * (1 - Math.sin(a)), 0, r * (1 - Math.cos(a)), a) }
  const r2 = Math.min(0.006, flange * 0.3)
  for (let k = 0; k <= 3; k++) { const a = (k / 3) * Q; ring(r2 * (1 - Math.cos(a)), 0, wall - r2 + r2 * Math.sin(a), Q + a, 1) }
  ring(flange, 0, wall, Math.PI, 1); ring(flange, 0, wall, -Q, 1); ring(flange, 0, th, -Q); ring(flange, 0, th, Math.PI)
  for (let k = 1; k <= inner; k++) ring(flange, k / inner, th, Math.PI)
  for (let j = 0; j < rows - 1; j++) for (let k = 0; k < n; k++) {
    const A = j * n + k, B = j * n + ((k + 1) % n), C = A + n, D = B + n
    // 选法线变化更小的对角线，避免曲率大的地方出现锯齿状明暗
    const dn = (i: number, j: number) => nor[i * 3] * nor[j * 3] + nor[i * 3 + 1] * nor[j * 3 + 1] + nor[i * 3 + 2] * nor[j * 3 + 2], ds = (i: number, j: number) => Math.hypot(pos[i * 3] - pos[j * 3], pos[i * 3 + 1] - pos[j * 3 + 1], pos[i * 3 + 2] - pos[j * 3 + 2])
    const bc = (1 - dn(B, C)) * 4 + ds(B, C) < (1 - dn(A, D)) * 4 + ds(A, D), t = bc ? [A, C, B, B, C, D] : [A, C, D, A, D, B]
    if (s.sign > 0) idx.push(...t); else idx.push(t[0], t[2], t[1], t[3], t[5], t[4])
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx)
  return g
}

/** 贴合曲面的矩形片（标识、压印文字），off > 0 表示浮在表面外 */
export function patchGeo(s: Sheet, x0: number, x1: number, y0: number, y1: number, off = 0.0012, flip = false, nx = 10, ny = 10) {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], P = new THREE.Vector3(), N = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), sd = off < 0 ? -1 : 1
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const u = i / nx, v = j / ny; frameAt(s, x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, P, N, X, Y); P.addScaledVector(N, off); pos.push(P.x, P.y, P.z); nor.push(N.x * sd, N.y * sd, N.z * sd); uv.push(flip ? 1 - u : u, v) }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const A = j * (nx + 1) + i, B = A + 1, C = A + nx + 1, D = C + 1; if (s.sign * sd > 0) idx.push(A, B, C, B, D, C); else idx.push(A, C, B, B, C, D) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g
}

/** 沿曲面内侧走的加强筋：path 给出平面坐标，d0→d1 为深度区间，w 为半宽 */
export function ribGeo(s: Sheet, path: [number, number][], d0: number, d1: number, w: number) {
  const pos: number[] = [], P = new THREE.Vector3(), N = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), T = new THREE.Vector3(), S = new THREE.Vector3(), sec: THREE.Vector3[][] = []
  path.forEach(([x, y], i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)]; frameAt(s, x, y, P, N, X, Y)
    T.copy(X).multiplyScalar(b[0] - a[0]).addScaledVector(Y, b[1] - a[1]).normalize(); S.crossVectors(T, N).normalize()
    sec.push([[-w, d0], [-w * 0.72, d1], [w * 0.72, d1], [w, d0]].map(([q, d]) => P.clone().addScaledVector(S, q).addScaledVector(N, -d)))
  })
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => { for (const q of [a, b, c, b, d, c]) pos.push(q.x, q.y, q.z) }
  for (let i = 0; i < sec.length - 1; i++) for (let k = 0; k < 3; k++) quad(sec[i][k], sec[i][k + 1], sec[i + 1][k], sec[i + 1][k + 1])
  const e = sec.length - 1; quad(sec[0][0], sec[0][3], sec[0][1], sec[0][2]); quad(sec[e][0], sec[e][1], sec[e][3], sec[e][2])
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2)); g.computeVertexNormals(); return g
}

/** 沿一条 zy 平面折线扫掠的细长条（格栅叶片、灯带），截面 = x 方向宽 w、法向从 h0 到 h1，边缘带小倒角 */
export function sweepGeo(pts: { y: number; z: number; ny: number; nz: number }[], x: number, w: number, h0: number, h1: number, b = 0.003, closed = false) {
  const sec = [[-w / 2, h0], [-w / 2, h1 - b], [-w / 2 + b, h1], [w / 2 - b, h1], [w / 2, h1 - b], [w / 2, h0]], pos: number[] = [], uv: number[] = [], n = pts.length, at = (i: number, k: number) => { const p = pts[i % n], [q, h] = sec[k]; return [x + q, p.y + p.ny * h, p.z + p.nz * h] }
  const push = (i: number, k: number) => { pos.push(...at(i, k)); uv.push(i / (n - 1), k / 5) }
  const m = closed ? n : n - 1
  for (let i = 0; i < m; i++) for (let k = 0; k < 6; k++) { const k2 = (k + 1) % 6; push(i, k); push(i + 1, k); push(i, k2); push(i, k2); push(i + 1, k); push(i + 1, k2) }
  if (!closed) for (const i of [0, n - 1]) for (let k = 1; k < 5; k++) { const o = i ? [0, k + 1, k] : [0, k, k + 1]; o.forEach((q) => push(i, q)) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g
}
