// 有机曲面建模：有符号距离场 → Surface Nets 网格 → 牛顿投影到精确表面 → 按区域裁切成独立外壳。
import * as THREE from 'three'

export type Sdf = (x: number, y: number, z: number) => number
export const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25 }
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k)
export const sdBox = (x: number, y: number, z: number, hx: number, hy: number, hz: number, r: number) => { const a = Math.abs(x) - hx + r, b = Math.abs(y) - hy + r, c = Math.abs(z) - hz + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - r }
export interface Net { p: Float32Array; n: Float32Array; i: Uint32Array }
/** 网格化。min/max 为包围盒，s 为格距 */
export function mesh(f: Sdf, min: number[], max: number[], s: number): Net {
  const nx = Math.ceil((max[0] - min[0]) / s) + 1, ny = Math.ceil((max[1] - min[1]) / s) + 1, nz = Math.ceil((max[2] - min[2]) / s) + 1
  const v = new Float32Array(nx * ny * nz), I = (i: number, j: number, k: number) => i + nx * (j + ny * k)
  const B = 6, far = s * B * 1.35 // 粗格中心离表面足够远时整块跳过（距离场的变化率不超过约 1）
  for (let k0 = 0; k0 < nz; k0 += B) for (let j0 = 0; j0 < ny; j0 += B) for (let i0 = 0; i0 < nx; i0 += B) {
    const c = f(min[0] + (i0 + B / 2) * s, min[1] + (j0 + B / 2) * s, min[2] + (k0 + B / 2) * s), skip = Math.abs(c) > far
    for (let k = k0; k < Math.min(nz, k0 + B); k++) for (let j = j0; j < Math.min(ny, j0 + B); j++) for (let i = i0; i < Math.min(nx, i0 + B); i++) v[I(i, j, k)] = skip ? c : f(min[0] + i * s, min[1] + j * s, min[2] + k * s)
  }
  const cell = new Int32Array(nx * ny * nz).fill(-1), P: number[] = [], idx: number[] = []
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const c = [v[I(i, j, k)], v[I(i + 1, j, k)], v[I(i, j + 1, k)], v[I(i + 1, j + 1, k)], v[I(i, j, k + 1)], v[I(i + 1, j, k + 1)], v[I(i, j + 1, k + 1)], v[I(i + 1, j + 1, k + 1)]]
    let m = 0
    for (let q = 0; q < 8; q++) if (c[q] < 0) m |= 1 << q
    if (m === 0 || m === 255) continue
    let x = 0, y = 0, z = 0, n = 0
    for (const [a, b] of E) if (c[a] < 0 !== c[b] < 0) { const t = c[a] / (c[a] - c[b]); x += (a & 1) + ((b & 1) - (a & 1)) * t; y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++ }
    cell[I(i, j, k)] = P.length / 3
    P.push(min[0] + (i + x / n) * s, min[1] + (j + y / n) * s, min[2] + (k + z / n) * s)
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? idx.push(a, c, b, b, c, d) : idx.push(a, b, c, b, d, c) }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const o = v[I(i, j, k)] < 0
    if (o !== v[I(i + 1, j, k)] < 0) quad(cell[I(i, j - 1, k - 1)], cell[I(i, j, k - 1)], cell[I(i, j - 1, k)], cell[I(i, j, k)], !o)
    if (o !== v[I(i, j + 1, k)] < 0) quad(cell[I(i - 1, j, k - 1)], cell[I(i, j, k - 1)], cell[I(i - 1, j, k)], cell[I(i, j, k)], o)
    if (o !== v[I(i, j, k + 1)] < 0) quad(cell[I(i - 1, j - 1, k)], cell[I(i, j - 1, k)], cell[I(i - 1, j, k)], cell[I(i, j, k)], !o)
  }
  const p = new Float32Array(P), n = new Float32Array(P.length)
  for (let q = 0; q < p.length; q += 3) for (let it = 0; it < 3; it++) {
    const x = p[q], y = p[q + 1], z = p[q + 2], e = s * 0.12
    const gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e), l = Math.hypot(gx, gy, gz) || 1
    if (it < 2) { const d = f(x, y, z); p[q] -= (gx / l) * d; p[q + 1] -= (gy / l) * d; p[q + 2] -= (gz / l) * d } else { n[q] = gx / l; n[q + 1] = gy / l; n[q + 2] = gz / l }
  }
  return { p, n, i: new Uint32Array(idx) }
}
/** 保留 r>0 的部分，沿边界精确切开；thick>0 时生成内表面与断面，成为有厚度的壳 */
export function clip(net: Net, r: Sdf, thick = 0, k = 1): THREE.BufferGeometry {
  const { p, n, i: ix } = net, P: number[] = [], N: number[] = [], out: number[] = [], rv = new Float32Array(p.length / 3)
  for (let q = 0; q < rv.length; q++) rv[q] = r(p[q * 3], p[q * 3 + 1], p[q * 3 + 2])
  const map = new Int32Array(rv.length).fill(-1), edges = new Map<string, number>(), rim: [number, number][] = []
  const keep = (a: number) => { if (map[a] < 0) { map[a] = P.length / 3; P.push(p[a * 3], p[a * 3 + 1], p[a * 3 + 2]); N.push(n[a * 3], n[a * 3 + 1], n[a * 3 + 2]) } return map[a] }
  const cutE = (a: number, b: number) => {
    const key = a < b ? a + '_' + b : b + '_' + a
    let e = edges.get(key)
    if (e == null) {
      let lo = 0, hi = 1 // 二分求边界，保证切口平滑
      for (let q = 0; q < 7; q++) { const m = (lo + hi) / 2, rr = r(p[a * 3] + (p[b * 3] - p[a * 3]) * m, p[a * 3 + 1] + (p[b * 3 + 1] - p[a * 3 + 1]) * m, p[a * 3 + 2] + (p[b * 3 + 2] - p[a * 3 + 2]) * m); if (rr > 0 === rv[a] > 0) lo = m; else hi = m }
      const t = (lo + hi) / 2; e = P.length / 3; edges.set(key, e)
      for (let c = 0; c < 3; c++) { P.push(p[a * 3 + c] + (p[b * 3 + c] - p[a * 3 + c]) * t); N.push(n[a * 3 + c] + (n[b * 3 + c] - n[a * 3 + c]) * t) }
    }
    return e
  }
  for (let q = 0; q < ix.length; q += 3) {
    const t = [ix[q], ix[q + 1], ix[q + 2]], s = t.map((a) => rv[a] > 0), c = +s[0] + +s[1] + +s[2]
    if (c === 0) continue
    if (c === 3) { out.push(keep(t[0]), keep(t[1]), keep(t[2])); continue }
    const o = c === 1 ? s.indexOf(true) : s.indexOf(false), a = t[o], b = t[(o + 1) % 3], d = t[(o + 2) % 3], e1 = cutE(a, b), e2 = cutE(a, d)
    if (c === 1) { out.push(keep(a), e1, e2); rim.push([e1, e2]) } else { out.push(e1, keep(b), keep(d), e1, keep(d), e2); rim.push([e2, e1]) }
  }
  if (thick > 0) {
    const m = P.length / 3, tri = out.length
    for (let q = 0; q < m; q++) { P.push(P[q * 3] - N[q * 3] * thick, P[q * 3 + 1] - N[q * 3 + 1] * thick, P[q * 3 + 2] - N[q * 3 + 2] * thick); N.push(-N[q * 3], -N[q * 3 + 1], -N[q * 3 + 2]) }
    for (let q = 0; q < tri; q += 3) out.push(out[q] + m, out[q + 2] + m, out[q + 1] + m)
    for (const [a, b] of rim) {
      const g = P.length / 3, ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], dx = P[b * 3] - ax, dy = P[b * 3 + 1] - ay, dz = P[b * 3 + 2] - az, nx = N[a * 3], ny = N[a * 3 + 1], nz = N[a * 3 + 2]
      let cx = ny * dz - nz * dy, cy = nz * dx - nx * dz, cz = nx * dy - ny * dx; const l = Math.hypot(cx, cy, cz) || 1; cx /= l; cy /= l; cz /= l
      for (const v of [a, b, a + m, b + m]) { P.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); N.push(-cx, -cy, -cz) }
      out.push(g, g + 2, g + 1, g + 1, g + 2, g + 3)
    }
  }
  const G = new THREE.BufferGeometry(), uv = new Float32Array((P.length / 3) * 2)
  for (let q = 0; q < P.length / 3; q++) { uv[q * 2] = P[q * 3] * k; uv[q * 2 + 1] = P[q * 3 + 2] * k }
  G.setAttribute('position', new THREE.Float32BufferAttribute(P.map((x) => x * k), 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); G.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); G.setIndex(out)
  return G
}

/** 把曲面沿 r>0 切成独立外壳，并在切口处加工出真实的圆角：r 视为到切口的距离，圆角半径为 b，随后向内形成 thick 厚的断面。
 *  返回外表面（含圆角与断面）和内表面；后者只在拆解时需要。 */
export function shell(net: Net, r: Sdf, o: { b: number; thick: number; k?: number; push?: (x: number, y: number, z: number) => number }) {
  const k = o.k ?? 1, b = o.b; let P = Array.from(net.p), N = Array.from(net.n), T = Array.from(net.i), R: number[] = []
  const grad = (x: number, y: number, z: number) => { const e = 0.06; return [(r(x + e, y, z) - r(x - e, y, z)) / (2 * e), (r(x, y + e, z) - r(x, y - e, z)) / (2 * e), (r(x, y, z + e) - r(x, y, z - e)) / (2 * e)] }
  /** 沿曲面切向的真实距离 */
  const dist = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => { const v = r(x, y, z); if (Math.abs(v) > 6 * b + 3) return v; const g = grad(x, y, z), d = g[0] * nx + g[1] * ny + g[2] * nz, l = Math.hypot(g[0] - nx * d, g[1] - ny * d, g[2] - nz * d); return v / Math.max(l, 0.35) }
  for (let i = 0; i < P.length; i += 3) R.push(dist(P[i], P[i + 1], P[i + 2], N[i], N[i + 1], N[i + 2]))
  for (const iso of [0, b * 0.076, b * 0.293, b * 0.617, b]) { // 圆弧上 90° 67° 45° 22° 0°
    const edge = new Map<number, number>(), out: number[] = [], nv = P.length / 3
    const cut = (a: number, c: number) => { const key = a < c ? a * nv + c : c * nv + a; let e = edge.get(key); if (e != null) return e; let lo = 0, hi = 1; const ra = R[a] > iso, L = (m: number, j: number) => P[a * 3 + j] + (P[c * 3 + j] - P[a * 3 + j]) * m, M = (m: number, j: number) => N[a * 3 + j] + (N[c * 3 + j] - N[a * 3 + j]) * m; for (let q = 0; q < 9; q++) { const m = (lo + hi) / 2; if (dist(L(m, 0), L(m, 1), L(m, 2), M(m, 0), M(m, 1), M(m, 2)) > iso === ra) lo = m; else hi = m } const m = (lo + hi) / 2, n = [M(m, 0), M(m, 1), M(m, 2)], l = Math.hypot(n[0], n[1], n[2]) || 1; e = P.length / 3; P.push(L(m, 0), L(m, 1), L(m, 2)); N.push(n[0] / l, n[1] / l, n[2] / l); R.push(iso); edge.set(key, e); return e }
    const eps = b * 0.004
    for (let q = 0; q < T.length; q += 3) {
      const t = [T[q], T[q + 1], T[q + 2]], s = t.map((a) => (Math.abs(R[a] - iso) < eps ? 0 : R[a] > iso ? 1 : -1)), pos = s.includes(1), neg = s.includes(-1)
      if (iso === 0 && !pos) continue; if (!pos || !neg) { out.push(...t); continue }
      const z = s.indexOf(0); if (z >= 0) { const a = t[z], c = t[(z + 1) % 3], d = t[(z + 2) % 3], e = cut(c, d); if (iso !== 0 || s[(z + 1) % 3] > 0) out.push(a, c, e); if (iso !== 0 || s[(z + 2) % 3] > 0) out.push(a, e, d); continue }
      const o1 = s.filter((x) => x > 0).length === 1 ? s.indexOf(1) : s.indexOf(-1), a = t[o1], c = t[(o1 + 1) % 3], d = t[(o1 + 2) % 3], e1 = cut(a, c), e2 = cut(a, d), up = s[o1] > 0
      if (iso !== 0 || up) out.push(a, e1, e2); if (iso !== 0 || !up) out.push(e1, c, d, e1, d, e2)
    }
    T = out
  }
  // 边界边：只属于一个三角形、且两端都在切口上
  const cnt = new Map<number, [number, number]>(), nv = P.length / 3; for (let q = 0; q < T.length; q += 3) for (let j = 0; j < 3; j++) { const a = T[q + j], c = T[q + ((j + 1) % 3)]; if (R[a] > b * 0.01 || R[c] > b * 0.01) continue; const key = a < c ? a * nv + c : c * nv + a; if (cnt.has(key)) cnt.delete(key); else cnt.set(key, [a, c]) }
  const Q: number[] = [], M: number[] = [], base = P.slice(), out3 = new Float32Array(nv * 3)
  for (let i = 0; i < nv; i++) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2], t = Math.min(1, Math.max(0, R[i] / b)); let dep = o.push ? o.push(x, y, z) : 0, mx = nx, my = ny, mz = nz
    if (t < 1) { const g = grad(x, y, z), d = g[0] * nx + g[1] * ny + g[2] * nz; let ox = -(g[0] - nx * d), oy = -(g[1] - ny * d), oz = -(g[2] - nz * d); const l = Math.hypot(ox, oy, oz) || 1; ox /= l; oy /= l; oz /= l; out3.set([ox, oy, oz], i * 3); const si = 1 - t, co = Math.sqrt(Math.max(0, 1 - si * si)); dep += b * (1 - co); mx = nx * co + ox * si; my = ny * co + oy * si; mz = nz * co + oz * si }
    Q.push(x - nx * dep, y - ny * dep, z - nz * dep); M.push(mx, my, mz) }
  if (o.thick > 0) for (const [a, c] of cnt.values()) { const g = Q.length / 3; for (const v of [a, c]) for (const h of [0, o.thick]) { Q.push(Q[v * 3] - N[v * 3] * h, Q[v * 3 + 1] - N[v * 3 + 1] * h, Q[v * 3 + 2] - N[v * 3 + 2] * h); M.push(out3[v * 3], out3[v * 3 + 1], out3[v * 3 + 2]) } T.push(g, g + 1, g + 2, g + 2, g + 1, g + 3) }
  const build = (p: number[], n: number[], ix: number[]) => { const map = new Map<number, number>(), pp: number[] = [], nn: number[] = [], uv: number[] = [], id: number[] = []; for (const v of ix) { let e = map.get(v); if (e == null) { e = pp.length / 3; map.set(v, e); const l = Math.hypot(n[v * 3], n[v * 3 + 1], n[v * 3 + 2]) || 1; pp.push(p[v * 3] * k, p[v * 3 + 1] * k, p[v * 3 + 2] * k); nn.push(n[v * 3] / l, n[v * 3 + 1] / l, n[v * 3 + 2] / l); uv.push(p[v * 3] * k, p[v * 3 + 2] * k) } id.push(e) } const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); G.setIndex(id); return G }
  const inner: number[] = [], ti: number[] = [], ni: number[] = []; if (o.thick > 0) { for (let i = 0; i < nv; i++) { inner.push(base[i * 3] - N[i * 3] * o.thick, base[i * 3 + 1] - N[i * 3 + 1] * o.thick, base[i * 3 + 2] - N[i * 3 + 2] * o.thick); ni.push(-N[i * 3], -N[i * 3 + 1], -N[i * 3 + 2]) } for (let q = 0; q < T.length; q += 3) if (T[q] < nv && T[q + 1] < nv && T[q + 2] < nv) ti.push(T[q], T[q + 2], T[q + 1]) }
  return { outer: build(Q, M, T), inner: o.thick > 0 ? build(inner, ni, ti) : null }
}
/** 三次样条（自然边界），用于让截面参数沿长度方向二阶连续 */
export function spline(x: number[], y: number[]) {
  const n = x.length, u = new Array(n).fill(0), m = new Array(n).fill(0); for (let i = 1; i < n - 1; i++) { const s = (x[i] - x[i - 1]) / (x[i + 1] - x[i - 1]), p = s * m[i - 1] + 2; m[i] = (s - 1) / p; u[i] = ((6 * ((y[i + 1] - y[i]) / (x[i + 1] - x[i]) - (y[i] - y[i - 1]) / (x[i] - x[i - 1]))) / (x[i + 1] - x[i - 1]) - s * u[i - 1]) / p } for (let i = n - 2; i >= 0; i--) m[i] = m[i] * m[i + 1] + u[i]; m[0] = m[n - 1] = 0
  return (v: number) => { let i = 1; while (i < n - 1 && v > x[i]) i++; const h = x[i] - x[i - 1], a = (x[i] - v) / h, b = (v - x[i - 1]) / h; return a * y[i - 1] + b * y[i] + (((a * a * a - a) * m[i - 1] + (b * b * b - b) * m[i]) * h * h) / 6 }
}
