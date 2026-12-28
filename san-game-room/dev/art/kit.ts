// 封面微缩模型的造型工具：圆角积木、黏土人偶、体素、浮雕数字。所有几何最后合并成一份交给路径追踪。
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js'
import { FontLoader } from 'three/examples/jsm/loaders/FontLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import helv from 'three-r155/examples/fonts/helvetiker_bold.typeface.json'
import { mesh, smin, type Sdf } from '../../src/three/sdf'
import { rng } from '../../src/core/util'

export type V = [number, number, number]
/** 材质：c 颜色，r 粗糙度，m 金属，e 自发光强度，n 表面细微起伏（0 = 光滑） */
export interface M { c: string; r?: number; m?: 1; e?: number; n?: number }
const v3 = (a: V) => new THREE.Vector3(...a)
export const at = (p: V, r: V = [0, 0, 0], s: number | V = 1) => new THREE.Matrix4().compose(v3(p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r, 'YXZ')), typeof s === 'number' ? new THREE.Vector3(s, s, s) : v3(s))

export class Set3 {
  list: THREE.BufferGeometry[] = []
  /** 当前变换，方便整组摆放 */
  base = new THREE.Matrix4()
  group(m: THREE.Matrix4, f: () => void) { const o = this.base; this.base = o.clone().multiply(m); f(); this.base = o; return this }
  add(g: THREE.BufferGeometry, m: M, x?: THREE.Matrix4) {
    let a = g.index ? g.toNonIndexed() : g.clone(); if (!a.attributes.normal) a.computeVertexNormals()
    for (const k of Object.keys(a.attributes)) if (k !== 'position' && k !== 'normal') a.deleteAttribute(k)
    const t = x ? this.base.clone().multiply(x) : this.base; a.applyMatrix4(t); if (t.determinant() < 0) { const p = a.attributes.position.array as Float32Array, n = a.attributes.normal.array as Float32Array; for (const q of [p, n]) for (let i = 0; i < q.length; i += 9) for (let k = 0; k < 3; k++) { const s = q[i + 3 + k]; q[i + 3 + k] = q[i + 6 + k]; q[i + 6 + k] = s } }
    const n = a.attributes.position.count, c = new THREE.Color(m.c), A = new Float32Array(n * 4), E = new Float32Array(n * 4), r = Math.max(0.06, m.r ?? 0.62) + (m.m ? 2 : 0), e = m.e ?? 0
    for (let i = 0; i < n; i++) { A.set([c.r, c.g, c.b, r], i * 4); E.set([c.r * e, c.g * e, c.b * e, m.n ?? 1], i * 4) }
    a.setAttribute('alb', new THREE.BufferAttribute(A, 4)); a.setAttribute('emi', new THREE.BufferAttribute(E, 4)); this.list.push(a); return this
  }
  box(w: number, h: number, d: number, m: M, p: V = [0, 0, 0], r: V = [0, 0, 0], b = 0.06) { return this.add(new RoundedBoxGeometry(w, h, d, 4, Math.min(b, Math.min(w, h, d) * 0.49)), m, at(p, r)) }
  ball(r: number, m: M, p: V, s: number | V = 1) { return this.add(new THREE.SphereGeometry(r, 48, 32), m, at(p, [0, 0, 0], s)) }
  /** 两点之间的胶囊，可收细 */
  cap(a: V, b: V, r: number, m: M, r2 = r) { const A = v3(a), B = v3(b), d = B.clone().sub(A), l = d.length(), g = new THREE.CylinderGeometry(r2, r, l, 28, 1, true), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); this.add(g, m, new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1))); this.ball(r, m, a); return this.ball(r2, m, b) }
  /** 圆柱，边缘带倒角 */
  cyl(r: number, h: number, m: M, p: V = [0, 0, 0], rot: V = [0, 0, 0], r2 = r, b = 0.04, seg = 56) { const k = Math.min(b, h * 0.45, Math.min(r, r2) * 0.9), P: [number, number][] = [[0, 0], [r - k, 0]]; for (let i = 1; i <= 5; i++) { const t = (i / 5) * Math.PI / 2; P.push([r - k + Math.sin(t) * k, k - Math.cos(t) * k]) } for (let i = 0; i <= 5; i++) { const t = (i / 5) * Math.PI / 2; P.push([r2 - k + Math.cos(t) * k, h - k + Math.sin(t) * k]) } P.push([0, h]); return this.lathe(P, m, p, rot, seg) }
  lathe(P: [number, number][], m: M, p: V = [0, 0, 0], rot: V = [0, 0, 0], seg = 56) { return this.add(new THREE.LatheGeometry(P.map(([a, b]) => new THREE.Vector2(a, b)), seg), m, at(p, rot)) }
  ring(R: number, r: number, m: M, p: V = [0, 0, 0], rot: V = [0, 0, 0], arc = Math.PI * 2) { return this.add(new THREE.TorusGeometry(R, r, 24, 120, arc), m, at(p, rot)) }
  /** 有机形体 */
  clay(f: Sdf, lo: V, hi: V, m: M, s = 0.045) { const n = mesh(f, lo, hi, s), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(n.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n.n, 3)); g.setIndex(new THREE.BufferAttribute(n.i, 1)); return this.add(g, m) }
  /** 体素图案：每个字符一个小方块，层厚 d 格 */
  vox(rows: string[], pal: Record<string, M | undefined>, s: number, p: V = [0, 0, 0], rot: V = [0, 0, 0], d = 1) {
    const g = new RoundedBoxGeometry(s * 0.985, s * 0.985, s * d * 0.985, 2, s * 0.09), W = Math.max(...rows.map((r) => r.length)), base = at(p, rot)
    rows.forEach((row, j) => [...row].forEach((c, i) => { const m = pal[c]; if (m) this.add(g, m, base.clone().multiply(new THREE.Matrix4().makeTranslation((i - (W - 1) / 2) * s, (rows.length - 1 - j + 0.5) * s, 0))) })); return this
  }
  text(t: string, h: number, m: M, p: V, rot: V = [0, 0, 0], d = 0.05) { const g = new TextGeometry(t, { font: FONT, size: h, depth: d, curveSegments: 10, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2 }); g.computeBoundingBox(); const b = g.boundingBox!; g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, 0); return this.add(g, m, at(p, rot)) }
  /** 影棚无缝背景：地面平滑卷起成背景墙 */
  sweep(m: M, z = -7, R = 6) { const P: [number, number][] = [[26, 0], [z, 0]]; for (let i = 1; i <= 28; i++) { const t = (i / 28) * Math.PI / 2; P.push([z - Math.sin(t) * R, R - Math.cos(t) * R]) } P.push([z - R, 46]); const v: number[] = [], n: number[] = [], X = 70; for (let i = 0; i < P.length - 1; i++) { const [a, b] = [P[i], P[i + 1]], nn = (k: number): V => { const q = P[Math.max(0, k - 1)], w = P[Math.min(P.length - 1, k + 1)], dz = w[0] - q[0], dy = w[1] - q[1], l = Math.hypot(dz, dy); return [0, -dz / l, dy / l] }, na = i === 0 ? [0, 1, 0] as V : nn(i), nb = nn(i + 1); const Q: [V, V][] = [[[-X, a[1], a[0]], na], [[X, a[1], a[0]], na], [[X, b[1], b[0]], nb], [[-X, a[1], a[0]], na], [[X, b[1], b[0]], nb], [[-X, b[1], b[0]], nb]]; for (const [p, q] of Q) { v.push(...p); n.push(...q) } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); return this.add(g, m) }
  build() { return mergeGeometries(this.list)! }
}
const FONT = new FontLoader().parse(helv as any)
export const R = rng
/** 圆锥状胶囊的距离：a→b，半径 r1→r2 */
export const seg = (a: V, b: V, r1: number, r2 = r1): Sdf => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = dx * dx + dy * dy + dz * dz || 1e-6; return (x, y, z) => { const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / L)); return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - (r1 + (r2 - r1) * t) } }
export const ell = (c: V, r: V): Sdf => (x, y, z) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k = Math.hypot(a, b, d), g = Math.hypot(a / r[0], b / r[1], d / r[2]); return k < 1e-6 ? -Math.min(...r) : (k * (k - 1)) / g }
export const blend = (k: number, ...f: Sdf[]): Sdf => (x, y, z) => f.reduce((d, g) => smin(d, g(x, y, z), k), 1e3)
export const bound = (pts: V[], pad: number): [V, V] => [[0, 1, 2].map((k) => Math.min(...pts.map((p) => p[k])) - pad) as V, [0, 1, 2].map((k) => Math.max(...pts.map((p) => p[k])) + pad) as V]

/** 黏土人偶（设计师玩具的比例：大头、短身）。关节坐标自己定 */
export interface Pose { head: V; chest: V; hip: V; sl: V; el: V; hl: V; sr: V; er: V; hr: V; kl: V; fl: V; kr: V; fr: V; /** 脚尖朝向 */ tl?: V; tr?: V; look?: V }
export function doll(S: Set3, p: Pose, c: { skin: M; top: M; low: M; shoe: M; hair?: M; sock?: M; glove?: M }, k = 1) {
  const mid = (a: V, b: V, t: number): V => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t) as V, r = (n: number) => n * k
  const top = blend(r(0.16), seg(p.chest, p.hip, r(0.44), r(0.36)), seg(p.sl, p.el, r(0.2), r(0.165)), seg(p.sr, p.er, r(0.2), r(0.165)), seg(p.chest, p.sl, r(0.3), r(0.2)), seg(p.chest, p.sr, r(0.3), r(0.2))); S.clay(top, ...bound([p.chest, p.hip, p.sl, p.el, p.sr, p.er], r(0.6)), c.top, r(0.045))
  const L = mid(p.hip, p.kl, 0.12), Rr = mid(p.hip, p.kr, 0.12), kl = mid(p.hip, p.kl, 0.8), kr = mid(p.hip, p.kr, 0.8); L[0] -= r(0.14); Rr[0] += r(0.14)
  S.clay(blend(r(0.12), seg(mid(p.hip, p.chest, 0.04), p.hip, r(0.36)), seg(L, kl, r(0.27), r(0.235)), seg(Rr, kr, r(0.27), r(0.235))), ...bound([p.hip, kl, kr], r(0.55)), c.low, r(0.045))
  for (const [kn, f] of [[p.kl, p.fl], [p.kr, p.fr]] as [V, V][]) { S.clay(blend(r(0.05), seg(mid(p.hip, kn, 0.7), kn, r(0.18), r(0.165)), seg(kn, f, r(0.17), r(0.12))), ...bound([mid(p.hip, kn, 0.7), kn, f], r(0.3)), c.skin, r(0.045)); if (c.sock) S.cap(mid(kn, f, 0.35), f, r(0.178), c.sock, r(0.14)) }
  for (const [f, t] of [[p.fl, p.tl ?? [0.3, 0, 0.1]], [p.fr, p.tr ?? [0.3, 0, 0.1]]] as [V, V][]) S.clay(blend(r(0.1), seg(f, [f[0], f[1] - r(0.06), f[2]], r(0.17)), seg([f[0], f[1] - r(0.08), f[2]], [f[0] + t[0] * k, f[1] + (t[1] - 0.1) * k, f[2] + t[2] * k], r(0.165), r(0.15))), ...bound([f, [f[0] + t[0] * k, f[1] + t[1] * k, f[2] + t[2] * k]], r(0.4)), c.shoe, r(0.04))
  for (const [e, h] of [[p.el, p.hl], [p.er, p.hr]] as [V, V][]) { S.cap(mid(p.chest, e, 0.92), h, r(0.135), c.skin, r(0.11)); S.ball(r(0.175), c.glove ?? c.skin, h) }
  const lk = v3(p.look ?? [0, 0, 1]).normalize(), H = p.head; S.cap(p.chest, mid(p.chest, H, 0.8), r(0.17), c.skin); S.ball(r(0.52), c.skin, H, [0.96, 1.04, 0.96])
  const side = new THREE.Vector3(0, 1, 0).cross(lk).normalize(); for (const s of [-1, 1]) S.ball(r(0.052), { c: '#1b1613', r: 0.25, n: 0 }, [H[0] + lk.x * r(0.485) + side.x * s * r(0.17), H[1] + r(0.02) + lk.y * r(0.45), H[2] + lk.z * r(0.485) + side.z * s * r(0.17)], [1, 1.35, 1])
  S.ball(r(0.07), c.skin, [H[0] + lk.x * r(0.52), H[1] - r(0.07), H[2] + lk.z * r(0.52)])
  if (c.hair) { // 头发：贴头的一层 + 几缕向前上方扬起的发束，边缘不齐
    const f = new THREE.Vector3(lk.x, 0, lk.z).normalize(), P = (a: number, b: number, d: number): V => [H[0] + f.x * r(a) + side.x * r(d), H[1] + r(b), H[2] + f.z * r(a) + side.z * r(d)], cap: Sdf = (x, y, z) => { const a = (x - H[0]) * f.x + (z - H[2]) * f.z, d = (x - H[0]) * side.x + (z - H[2]) * side.z, hy = y - H[1]; return Math.max(Math.hypot(a * 0.98 + r(0.05), hy * 0.97 - r(0.05), d * 0.98) - r(0.565), -(hy - a * 0.95 + r(0.2) + r(0.03) * Math.sin(d * 19 / k))) * 0.8 }
    const lock = [[0.26, 0.42, -0.26], [0.32, 0.48, 0.0], [0.26, 0.42, 0.27], [0.02, 0.52, -0.16], [0.02, 0.52, 0.18], [-0.24, 0.44, 0.02]].map(([a, b, d], i) => seg(P(a, b, d), P(a + 0.2, b + 0.13 + (i % 2) * 0.05, d + 0.1), r(0.15), r(0.045))); S.clay(blend(r(0.06), cap, ...lock), ...bound([P(0, 0.2, 0)], r(0.95)), c.hair, r(0.032))
  }
}
