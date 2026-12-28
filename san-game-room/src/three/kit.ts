// 房间搭建工具：按“部件 → 材质”收集几何体，最后各自合并成一个网格，减少绘制调用。
// 板材一律带倒角，并按需要细分：细分的顶点用来存放烘焙好的间接光。
import * as THREE from 'three'
import { merge } from './geometry'

export interface BoxOpt { /** 倒角宽度 */ b?: number; /** 木纹方向：0=x 1=y 2=z，默认沿最长边 */ g?: 0 | 1 | 2; /** 细分间距 */ s?: number }
const frac = (x: number) => x - Math.floor(x)
/** 倒角长方体。UV 为真实尺度（1 = 10 厘米），U 沿木纹；每块板有自己的纹理偏移，相邻两块不会出现同样的花纹。
 *  倒角面两侧沿用相邻面的法线，着色上是连续的小圆角。 */
export function bx(w: number, h: number, d: number, x = 0, y = 0, z = 0, o: BoxOpt = {}) {
  const S = [w, h, d], min = Math.min(w, h, d), b = Math.min(o.b ?? 0.035, min * 0.24), step = o.s ?? 0.9, g = o.g ?? (w >= h && w >= d ? 0 : h >= d ? 1 : 2), n = S.map((l) => Math.max(1, Math.min(90, Math.ceil((l - 2 * b) / step)))), I = S.map((l) => l / 2 - b)
  const P: number[] = [], N: number[] = [], U: number[] = [], X: number[] = [], seed = [frac(Math.sin(x * 12.9 + y * 78.2 + z * 37.7) * 43758.5) * 10, frac(Math.sin(x * 39.3 + y * 11.1 + z * 83.2) * 24634.6) * 10]
  const uvOf = (p: number[], ax: number): [number, number] => { const [a, c] = [0, 1, 2].filter((k) => k !== ax), u = a === g || (c !== g && S[a] >= S[c]) ? a : c, v = u === a ? c : a; return [p[u] + seed[0] + ax * 3.1, p[v] + seed[1] + ax * 1.7] }
  const push = (p: number[], nn: number[], uv: [number, number]) => { P.push(p[0] + x, p[1] + y, p[2] + z); N.push(...nn); U.push(...uv); return P.length / 3 - 1 }
  const tri = (a: number, c: number, e: number, nn: number[]) => { const q = (i: number, j: number) => P[i * 3 + j], u = [0, 1, 2].map((j) => q(c, j) - q(a, j)), v = [0, 1, 2].map((j) => q(e, j) - q(a, j)); (u[1] * v[2] - u[2] * v[1]) * nn[0] + (u[2] * v[0] - u[0] * v[2]) * nn[1] + (u[0] * v[1] - u[1] * v[0]) * nn[2] > 0 ? X.push(a, c, e) : X.push(a, e, c) }
  for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) { // 六个面
    const [a, c] = [0, 1, 2].filter((k) => k !== ax), nn = [0, 0, 0]; nn[ax] = s; const at: number[][] = []
    for (let i = 0; i <= n[a]; i++) { at.push([]); for (let j = 0; j <= n[c]; j++) { const p = [0, 0, 0]; p[ax] = (s * S[ax]) / 2; p[a] = -I[a] + (2 * I[a] * i) / n[a]; p[c] = -I[c] + (2 * I[c] * j) / n[c]; at[i].push(push(p, nn, uvOf(p, ax))) } }
    for (let i = 0; i < n[a]; i++) for (let j = 0; j < n[c]; j++) { tri(at[i][j], at[i + 1][j], at[i + 1][j + 1], nn); tri(at[i][j], at[i + 1][j + 1], at[i][j + 1], nn) }
  }
  for (let ax = 0; ax < 3; ax++) { const [a, c] = [0, 1, 2].filter((k) => k !== ax); for (const sa of [-1, 1]) for (const sc of [-1, 1]) { // 十二条倒角
    const na = [0, 0, 0], nc = [0, 0, 0]; na[a] = sa; nc[c] = sc; const mid = [0, 0, 0]; mid[a] = sa; mid[c] = sc; let pa = -1, pc = -1
    for (let i = 0; i <= n[ax]; i++) { const p = [0, 0, 0], q = [0, 0, 0]; p[ax] = q[ax] = -I[ax] + (2 * I[ax] * i) / n[ax]; p[a] = (sa * S[a]) / 2; p[c] = sc * I[c]; q[a] = sa * I[a]; q[c] = (sc * S[c]) / 2; const uv = uvOf(p, a), i0 = push(p, na, uv), i1 = push(q, nc, [uv[0] + (a === g ? 0 : 0.01), uv[1] + b * 1.4]); if (i) { tri(pa, i0, i1, mid); tri(pa, i1, pc, mid) } pa = i0; pc = i1 }
  } }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) { const s = [sx, sy, sz], id = [0, 1, 2].map((k) => { const p = s.map((v, j) => (j === k ? (v * S[j]) / 2 : v * I[j])), nn = [0, 0, 0]; nn[k] = s[k]; return push(p, nn, uvOf(p, k)) }); tri(id[0], id[1], id[2], s) }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); G.setIndex(X); return G
}
/** 细分平面，UV 为真实尺度 */
export function sheet(w: number, h: number, s = 0.6) { const g = new THREE.PlaneGeometry(w, h, Math.ceil(w / s), Math.ceil(h / s)), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) + w / 2, p.getY(i) + h / 2); return g }
/** 木地板：每一列取自扫描贴图里不同的一列，并沿木纹方向错位，整个房间看不出重复 */
export function planks(x0: number, x1: number, z0: number, z1: number, tile: number, cols: number, seed = 5) {
  const w = tile / cols, n = Math.ceil((x1 - x0) / w), L = z1 - z0, m = Math.ceil(L / 0.5), P: number[] = [], N: number[] = [], U: number[] = [], X: number[] = []; let s = seed; const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }; let prev = -1
  for (let c = 0; c < n; c++) {
    let src = Math.floor(r() * cols); if (src === (prev + 1) % cols) src = (src + 3) % cols; prev = src; const off = r() * tile, a = x0 + c * w, b = Math.min(x1, a + w), o = P.length / 3
    for (let j = 0; j <= m; j++) for (let i = 0; i <= 4; i++) { const x = a + ((b - a) * i) / 4, z = z0 + (L * j) / m; P.push(x, 0, z); N.push(0, 1, 0); U.push(src * w + (x - a), z + off) }
    for (let j = 0; j < m; j++) for (let i = 0; i < 4; i++) { const k = o + j * 5 + i; X.push(k, k + 5, k + 1, k + 1, k + 5, k + 6) }
  }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); G.setIndex(X); return G
}
/** 亚麻窗帘：顶部打褶收紧，向下逐渐散开，每个褶深浅不一，下摆有卷边。法线朝 +x（室内） */
export function curtain(len: number, h: number, amp: number, waves: number, seed = 1) {
  const n = waves * 18, m = 26, P: number[] = [], U: number[] = [], I: number[] = [], rr = (i: number) => frac(Math.sin(i * 91.7 + seed * 17.3) * 43758.5), dep = Array.from({ length: waves + 2 }, (_, i) => 0.72 + rr(i) * 0.5), ph = Array.from({ length: waves + 2 }, (_, i) => (rr(i + 40) - 0.5) * 0.5); let arc = 0, px = 0, pz = 0
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * waves, k = Math.min(waves, Math.floor(t)), f = t - k, e = f * f * (3 - 2 * f), D = dep[k] * (1 - e) + dep[k + 1] * e, q = ph[k] * (1 - e) + ph[k + 1] * e
    for (let j = 0; j <= m; j++) {
      const y = j / m, low = 1 - y, a = t * Math.PI * 2 + q * low * 1.6 + Math.sin(y * 5 + k) * 0.1 * low, s = Math.sin(a), X = (Math.sign(s) * Math.pow(Math.abs(s), 0.82) * D * (0.72 + 0.42 * low) + Math.sin(a * 0.5 + seed) * 0.16 * low + Math.sin(a * 2 + 1.3) * 0.07 * low) * amp, Z = (t / waves - 0.5) * len * (1 + 0.05 * low) + Math.cos(a) * 0.1 * amp
      P.push(X, y * h, Z); if (j === 0) { if (i) arc += Math.hypot(X - px, Z - pz); px = X; pz = Z } U.push(arc, y * h)
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j; I.push(a, a + 1, a + m + 1, a + 1, a + m + 2, a + m + 1) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g
}
/** 旋转体：控制点之间自动圆滑，折角处用重复的点保留 */
export function lathe(pts: [number, number][], seg = 48) { return new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), seg) }
export type V3 = [number, number, number]
/** 部件出现方式：开场第 [t0,t1] 秒（以 48 秒为 0）从偏移 from 归位 */
export interface Appear { t: [number, number]; from: V3; scale?: V3; spin?: number }
export class Kit {
  parts = new Map<string, { group: THREE.Group; mats: Map<THREE.Material, THREE.BufferGeometry[]>; ap: Appear; cast: boolean }>()
  cur = ''
  constructor(public root: THREE.Group) {}
  part(name: string, ap: Appear, parent: THREE.Object3D = this.root, cast = true) { const group = new THREE.Group(); group.name = name; parent.add(group); this.parts.set(name, { group, mats: new Map(), ap, cast }); this.cur = name; return group }
  add(m: THREE.Material, ...g: THREE.BufferGeometry[]) { const p = this.parts.get(this.cur)!; p.mats.has(m) ? p.mats.get(m)!.push(...g) : p.mats.set(m, g); return this }
  mesh(geo: THREE.BufferGeometry, m: THREE.Material, o: { p?: V3; r?: V3; cast?: boolean; ro?: number } = {}) { const x = new THREE.Mesh(geo, m); if (o.p) x.position.set(...o.p); if (o.r) x.rotation.set(...o.r); x.castShadow = o.cast ?? true; x.receiveShadow = true; if (o.ro) x.renderOrder = o.ro; this.parts.get(this.cur)!.group.add(x); return x }
  many(geo: THREE.BufferGeometry, m: THREE.Material, list: { p: V3; r?: V3; s?: V3 }[], cast = true) { const x = new THREE.InstancedMesh(geo, m, list.length), d = new THREE.Object3D(); list.forEach((o, i) => { d.position.set(...o.p); d.rotation.set(...(o.r ?? [0, 0, 0])); d.scale.set(...(o.s ?? [1, 1, 1])); d.updateMatrix(); x.setMatrixAt(i, d.matrix) }); x.castShadow = cast; x.receiveShadow = true; this.parts.get(this.cur)!.group.add(x); return x }
  build() {
    this.parts.forEach((p) => { p.mats.forEach((g, m) => { const x = new THREE.Mesh(g.length > 1 ? merge(g) : g[0], m), basic = (m as any).isMeshBasicMaterial || m.transparent; x.castShadow = p.cast && !basic; x.receiveShadow = !basic; p.group.add(x) }); p.mats.clear() })
  }
}
