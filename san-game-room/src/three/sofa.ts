// 沙发：按真实软体家具的做法建模。坐垫是带围边与滚边的方垫，靠垫是鼓芯垫，抱枕是对缝枕；
// 褶皱来自四角受力、边缘抽紧与坐压回弹，缝线、滚边、金属脚、搭毯都是真实几何。
import * as THREE from 'three'
import { cyl, merge } from './geometry'
import { common, std } from './mats'
import { scan, textile } from './surface'
import { bx, type Kit } from './kit'
import type { EnvId } from '../core/store'
import { clamp, lerp, rng, smooth } from '../core/util'

const V3 = THREE.Vector3
/* ———— 噪声 ———— */
const hash = (x: number, y: number, z: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s) }
const noise = (x: number, y: number, z: number) => { const a = Math.floor(x), b = Math.floor(y), c = Math.floor(z), f = smooth(x - a), g = smooth(y - b), h = smooth(z - c); let r = 0; for (let i = 0; i < 8; i++) r += hash(a + (i & 1), b + ((i >> 1) & 1), c + (i >> 2)) * (i & 1 ? f : 1 - f) * ((i >> 1) & 1 ? g : 1 - g) * (i >> 2 ? h : 1 - h); return r - 0.5 }

/* ———— 面料：全部来自扫描件，按真实纱线尺寸平铺 ———— */
const vc = <M extends THREE.Material>(m: M) => { m.vertexColors = true; return m }
export const cloth = (s: 'sofa' | 'knit' | 'wool' | 'boucle' | 'linen', color: string, k = 1, sheen = 0.45, n = 1) => vc(textile(s, color, { k, sheen, n, rough: 0.9 }))
const leather = (color: string) => vc(scan('leather', { to: color, mono: true, rough: 0.46, n: 1.1, phys: { clearcoat: 0.12, clearcoatRoughness: 0.45 } }))

/* ———— 软垫 ———— */
interface Soft { w: number; h: number; d: number; r: number; /** 顶面 / 侧面鼓起 */ puff: number; side?: number; /** 褶皱强度 */ wr: number; seed: number; sag?: number; seg?: [number, number, number]; /** 侧面自上而下的遮蔽 */ ao?: number }
type Place = (p: THREE.Vector3, n: THREE.Vector3) => THREE.Vector3
function shape(o: Soft): Place {
  const { w, h, d, puff, wr, seed, sag = 0, side = puff * 0.35 } = o
  return (p, n) => {
    const u = clamp(1 - (2 * p.x / w) ** 2), v = clamp(1 - (2 * p.z / d) ** 2), t = clamp(1 - (2 * p.y / h) ** 2), ay = Math.abs(n.y), ex = Math.max(0, w / 2 - Math.abs(p.x)), ez = Math.max(0, d / 2 - Math.abs(p.z)), ey = Math.max(0, h / 2 - Math.abs(p.y))
    let k = ay * puff * Math.pow(u * v, 0.62) + (1 - ay) * side * Math.pow(t, 0.7) * Math.pow(Math.abs(n.x) > Math.abs(n.z) ? v : u, 0.4)
    // 大块起伏、坐压
    k += noise(p.x * 0.42 + seed, p.y * 0.42, p.z * 0.42) * 0.17 * wr + noise(p.x * 1.15 + seed * 3, p.y * 1.1, p.z * 1.15) * 0.06 * wr
    if (n.y > 0.4 && sag) k -= sag * Math.exp(-((p.x / (w * 0.3)) ** 2) - (((p.z + d * 0.06) / (d * 0.3)) ** 2))
    // 四角受力褶：由角向内放射
    const f1 = ay > 0.5 ? [ex, ez] : Math.abs(n.x) > Math.abs(n.z) ? [ez, ey] : [ex, ey], rc = Math.hypot(f1[0], f1[1]), th = Math.atan2(f1[1], f1[0]), sg = Math.sign(p.x) * 1.7 + Math.sign(p.z) * 2.9 + seed
    k += Math.sin(th * 9 + sg + rc * 1.3) * Math.exp(-rc / 0.95) * smooth(clamp(rc / 0.4)) * 0.07 * wr
    // 贴着滚边的抽褶
    const e = Math.min(f1[0], f1[1]), al = f1[0] < f1[1] ? (ay > 0.5 ? p.z : Math.abs(n.x) > Math.abs(n.z) ? p.y : p.y) : ay > 0.5 ? p.x : Math.abs(n.x) > Math.abs(n.z) ? p.z : p.x
    k += Math.sin(al * 5.2 + noise(al * 0.9, seed, 3) * 9) * Math.exp(-Math.abs(e - 0.22) / 0.26) * 0.02 * wr * (0.5 + noise(al * 0.5, seed, 8))
    return new V3().copy(p).addScaledVector(n, k)
  }
}
const round = (w: number, h: number, d: number, r: number, v: THREE.Vector3, n: THREE.Vector3) => { const i = new V3(clamp(v.x, -w / 2 + r, w / 2 - r), clamp(v.y, -h / 2 + r, h / 2 - r), clamp(v.z, -d / 2 + r, d / 2 - r)); n.copy(v).sub(i); if (n.lengthSq() < 1e-9) return; n.normalize(); v.copy(i).addScaledVector(n, r) }
/** 合并同位置顶点的法线，避免六个面交界处出现硬折 */
function weld(g: THREE.BufferGeometry) {
  g.computeVertexNormals(); const p = g.attributes.position, n = g.attributes.normal, m = new Map<string, number[]>(), q = new V3(), v = new V3()
  for (let a = 0; a < p.count; a++) { const key = `${Math.round(p.getX(a) * 500)},${Math.round(p.getY(a) * 500)},${Math.round(p.getZ(a) * 500)}`; m.has(key) ? m.get(key)!.push(a) : m.set(key, [a]) }
  m.forEach((l) => { if (l.length < 2) return; q.set(0, 0, 0); l.forEach((a) => q.add(v.fromBufferAttribute(n, a))); q.normalize(); l.forEach((a) => n.setXYZ(a, q.x, q.y, q.z)) }); return g
}
const paint = (g: THREE.BufferGeometry, f: (x: number, y: number, z: number) => number) => { const p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const k = f(p.getX(i), p.getY(i), p.getZ(i)); c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = k } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g }
/** 方垫本体 */
function pad(o: Soft) {
  const { w, h, d, r, ao = 0.5, seed } = o, [nx, ny, nz] = o.seg ?? [Math.round(clamp(w * 6, 14, 60)), Math.round(clamp(h * 6, 8, 34)), Math.round(clamp(d * 6, 14, 60))], g = new THREE.BoxGeometry(2, 2, 2, nx, ny, nz), p = g.attributes.position, uv = g.attributes.uv, v = new V3(), n = new V3(), put = shape(o)
  const sp = (t: number, half: number) => { const a = Math.abs(t), e = r / half; return Math.sign(t) * half * (a < 0.72 ? (a / 0.72) * (1 - e) : 1 - e + ((a - 0.72) / 0.28) * e) } // 圆角处加密
  for (let a = 0; a < p.count; a++) {
    v.set(sp(p.getX(a), w / 2), sp(p.getY(a), h / 2), sp(p.getZ(a), d / 2)); round(w, h, d, r, v, n); const q = put(v, n); p.setXYZ(a, q.x, q.y, q.z)
    const f = Math.floor(a / 1); void f; const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z); ay >= ax && ay >= az ? uv.setXY(a, v.x, v.z) : ax > az ? uv.setXY(a, v.z, v.y) : uv.setXY(a, v.x, v.y)
  }
  weld(g); const nn = g.attributes.normal; let i = 0
  return paint(g, (x, y, z) => { const ny2 = nn.getY(i++), s = clamp((y + h / 2) / h), side = 1 - Math.abs(ny2); return (1 - side * ao * 0.3 * Math.pow(1 - s, 0.8)) * (1 + noise(x * 0.35 + seed, y * 0.3, z * 0.35) * 0.16) })
}
/** 沿垫子边缘的滚边：与本体用同一个变形函数，始终贴合 */
function piping(o: Soft, axis: 'y' | 'z', sg: 1 | -1, rad = 0.05) {
  const { w, h, d, r } = o, put = shape(o), [a, b] = axis === 'y' ? [w, d] : [w, h], pts: THREE.Vector3[] = [], n = new V3(), s45 = Math.SQRT1_2
  for (let c = 0; c < 4; c++) { const [sx, sy] = [[1, 1], [-1, 1], [-1, -1], [1, -1]][c]; for (let k = 0; k <= 6; k++) { const t = (c % 2 ? 1 - k / 6 : k / 6) * Math.PI / 2, cx = Math.cos(t) * sx, cy = Math.sin(t) * sy, px = sx * (a / 2 - r) + cx * r * s45, py = sy * (b / 2 - r) + cy * r * s45; axis === 'y' ? n.set(cx * s45, sg * s45, cy * s45) : n.set(cx * s45, cy * s45, sg * s45); pts.push(put(axis === 'y' ? new V3(px, sg * (h / 2 - r + r * s45), py) : new V3(px, py, sg * (d / 2 - r + r * s45)), n)) }
    const nx = [[-1, 1], [-1, -1], [1, -1], [1, 1]][c], from = [sx, sy], len = c % 2 ? b - 2 * r : a - 2 * r, m = Math.max(3, Math.round(len * 1.6)); for (let k = 1; k < m; k++) { const t = k / m, px = lerp(from[0] * (a / 2 - r), nx[0] * (a / 2 - r), t) + (c % 2 ? sx * r * s45 : 0), py = lerp(from[1] * (b / 2 - r), nx[1] * (b / 2 - r), t) + (c % 2 ? 0 : sy * r * s45); axis === 'y' ? n.set(c % 2 ? sx * s45 : 0, sg * s45, c % 2 ? 0 : sy * s45) : n.set(c % 2 ? sx * s45 : 0, c % 2 ? 0 : sy * s45, sg * s45); pts.push(put(axis === 'y' ? new V3(px, sg * (h / 2 - r + r * s45), py) : new V3(px, py, sg * (d / 2 - r + r * s45)), n)) }
  }
  const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal'), L = curve.getLength(), g = new THREE.TubeGeometry(curve, Math.round(L * 5), rad, 7, true), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * L, uv.getY(i) * rad * 6.3)
  return { g: paint(g, () => 0.86), curve, L }
}
/** 对缝抱枕：边缘收到一条线，四角翘尖，面料向角部放射起褶 */
function pillow(w: number, h: number, t: number, seed: number) {
  const N = 40, pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], edge: THREE.Vector3[] = []
  const at = (u: number, v: number, sd: number) => { const x = (w / 2) * u * (1 - 0.075 * (1 - v * v)), y = (h / 2) * v * (1 - 0.075 * (1 - u * u)), e = Math.pow(Math.max(0, (1 - u ** 4) * (1 - v ** 4)), 0.5), rc = Math.hypot(1 - Math.abs(u), 1 - Math.abs(v)), th = Math.atan2(1 - Math.abs(v), 1 - Math.abs(u)), se = seed + sd * 2 + Math.sign(u) + Math.sign(v) * 2; let z = e * t / 2; z += (Math.sin(th * 11 + se) * Math.exp(-rc / 0.32) * 0.09 + noise(x * 0.7 + seed, y * 0.7, sd) * 0.2 + noise(x * 1.9 + seed, y * 1.9, sd + 4) * 0.07) * Math.min(1, e * 2.2); return new V3(x, y, z * sd) }
  for (const sd of [1, -1]) { const o = pos.length / 3; for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const f = (k: number) => { const a = (k / N) * 2 - 1; return Math.sign(a) * (1 - Math.pow(1 - Math.abs(a), 1.5)) }, p = at(f(i), f(j), sd); pos.push(p.x, p.y, p.z); uv.push(p.x, p.y); const e = Math.min(1 - Math.abs(f(i)), 1 - Math.abs(f(j))), c = 0.72 + 0.28 * smooth(clamp(e * 5)); col.push(c, c, c) } for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = o + j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1; sd > 0 ? idx.push(a, b, c, b, d, c) : idx.push(a, c, b, b, c, d) } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals()
  for (let c = 0; c < 4; c++) for (let k = 0; k < 14; k++) { const q = (k / 14) * 2 - 1; edge.push(at([q, 1, -q, -1][c], [-1, q, 1, -q][c], 1).setZ(0)) }
  return merge([g, paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge, true, 'centripetal'), 150, 0.05, 7, true), () => 0.85)])
}
/** 搭毯：沿扶手轮廓铺开，带纵向垂褶与流苏 */
function throwOver(path: [number, number][], width: number, seed: number) {
  const c = new THREE.CatmullRomCurve3(path.map(([x, y]) => new V3(x, y, 0)), false, 'centripetal'), M = 80, N = 64, pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], L = c.getLength(), ends: THREE.Vector3[][] = [[], []]
  for (let j = 0; j <= M; j++) { const t = j / M, p = c.getPointAt(t), q = c.getTangentAt(t), nx = -q.y, ny = q.x; for (let i = 0; i <= N; i++) { const z = (i / N - 0.5) * width, hang = 0.35 + 0.65 * Math.abs(q.y), a = z * 3.1 + noise(z * 0.7, seed, t * 1.6) * 5, k = 0.17 + (0.5 + 0.5 * Math.sin(a)) * 0.12 * hang + noise(z * 1.3, t * 4, seed) * 0.07, s = 1 - 0.05 * hang + noise(t * 3, seed, 1) * 0.05; pos.push(p.x + nx * k, p.y + ny * k, z * s + noise(t * 2.2, 5, seed) * 0.25); uv.push(z, t * L); const v = 0.8 + 0.2 * (0.5 + 0.5 * Math.sin(a)); col.push(v, v, v); if (j === 0 || j === M) ends[j ? 1 : 0].push(new V3(pos[pos.length - 3], pos[pos.length - 2], pos[pos.length - 1])) } }
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + 1, d = a + N + 1, e = d + 1; idx.push(a, b, d, b, e, d) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return { g, end: ends[1] }
}

type Weave = 'sofa' | 'knit' | 'wool' | 'boucle' | 'linen'
const TONE: Record<EnvId, { kind: Weave; body: string; p: [string, string]; p2: Weave; rug: string }> = { bangkok: { kind: 'sofa', body: '#6f6a63', p: ['#54575e', '#8a6349'], p2: 'wool', rug: '#a89f90' }, white: { kind: 'boucle', body: '#c3beb5', p: ['#8d9096', '#5e6b80'], p2: 'knit', rug: '#8f9299' }, cyber: { kind: 'knit', body: '#37383d', p: ['#4a4c54', '#7d5540'], p2: 'knit', rug: '#47484d' }, wood: { kind: 'boucle', body: '#b09a7a', p: ['#8f4a2c', '#c9b791'], p2: 'linen', rug: '#d2c4a8' } }
export function buildSofa(kit: Kit, id: EnvId, sz: number) {
  const M = common(), C = TONE[id], hideM = id === 'cyber', body = hideM ? leather(C.body) : cloth(C.kind, C.body, 1, 0.45), trim = hideM ? leather('#141519') : cloth(C.kind, '#' + new THREE.Color(C.body).multiplyScalar(0.82).getHexString(), 1, 0.3), stitch = std({ color: hideM ? '#6b6e78' : new THREE.Color(C.body).lerp(new THREE.Color('#fff'), 0.14).getStyle(), roughness: 0.7 }), st: { p: [number, number, number]; r: [number, number, number] }[] = []
  const put = (o: Soft, m: THREE.Matrix4, pipes: ['y' | 'z', 1 | -1][] = [], sew = true) => {
    kit.add(body, pad(o).applyMatrix4(m))
    for (const [ax, sg] of pipes) {
      const q = piping(o, ax, sg); kit.add(trim, q.g.applyMatrix4(m)); if (!sew) continue
      const n = Math.round(q.L / 0.11), f = shape(o), e = new THREE.Euler(), mm = new THREE.Matrix4(), on = new V3() // 滚边内侧一行明线：落点按软垫真实曲面求出，不会埋进布里
      for (let i = 0; i < n; i++) { const p = q.curve.getPointAt(i / n), t = q.curve.getTangentAt(i / n), inw = ax === 'y' ? new V3(-t.z, 0, t.x) : new V3(-t.y, t.x, 0); inw.normalize(); const c = p.clone().setComponent(ax === 'y' ? 1 : 2, 0).normalize(); if (inw.dot(c) > 0) inw.negate(); const at = p.clone().addScaledVector(inw, 0.115); at.setComponent(ax === 'y' ? 1 : 2, (sg * (ax === 'y' ? o.h : o.d)) / 2); round(o.w, o.h, o.d, o.r, at, on); at.copy(f(at, on)).addScaledVector(on, 0.004).applyMatrix4(m); const d = t.clone().transformDirection(m); e.setFromRotationMatrix(mm.makeBasis(d, new V3().crossVectors(new V3(0.31, 0.77, 0.55), d).normalize(), new V3().crossVectors(d, new V3().crossVectors(new V3(0.31, 0.77, 0.55), d).normalize()).normalize())); st.push({ p: [at.x, at.y, at.z], r: [e.x, e.y, e.z] }) }
    }
  }
  const mat = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new V3(1, 1, 1))
  /* 骨架：底框、后背、扶手 */
  put({ w: 25.4, h: 1.7, d: 9.3, r: 0.16, puff: 0.02, wr: 0.22, seed: 1, seg: [90, 10, 20], ao: 0.35 }, mat(0, 2.05, sz))
  put({ w: 25.2, h: 5.6, d: 1.9, r: 0.42, puff: 0.05, wr: 0.42, seed: 2, seg: [90, 26, 12], ao: 0.3 }, mat(0, 5, sz + 4.55), [['y', 1]], false)
  for (const x of [-12.1, 12.1]) put({ w: 2.5, h: 4.9, d: 10.1, r: 0.34, puff: 0.09, wr: 0.42, seed: 3 + x, seg: [18, 28, 56], ao: 0.3 }, mat(x, 3.95, sz - 0.05), [['z', -1], ['z', 1]])
  /* 坐垫：前沿略高，中部坐压 */
  ;[-7.18, 0, 7.18].forEach((x, i) => {
    put({ w: 7.14, h: 1.95, d: 7.9, r: 0.24, puff: 0.3, side: 0.1, wr: 1, seed: 11 + i * 5, sag: [0.2, 0.09, 0.24][i], ao: 0.55 }, mat(x + [0.02, 0, -0.03][i], 3.88, sz - 0.72, -0.012, [0.004, 0, -0.006][i]), [['y', 1], ['y', -1]])
    put({ w: 7.06, h: 4.7, d: 1.75, r: 0.42, puff: 0.18, side: 0.5, wr: 1.7, seed: 31 + i * 7, seg: [44, 32, 16], ao: 0.32 }, mat(x, 7.02 + [0, -0.06, 0.05][i], sz + 2.75, -0.17, [0.015, 0, -0.02][i], [0.008, 0, -0.012][i]), [['z', -1]], false)
  })
  /* 脚踏 */
  put({ w: 7.5, h: 1.5, d: 7.2, r: 0.16, puff: 0.02, wr: 0.25, seed: 51, ao: 0.35 }, mat(-8.8, 1.5, sz - 9)); put({ w: 7.45, h: 1.55, d: 7.15, r: 0.24, puff: 0.26, side: 0.09, wr: 0.9, seed: 57, sag: 0.06, ao: 0.5 }, mat(-8.8, 3.02, sz - 9), [['y', 1], ['y', -1]])
  kit.many(new THREE.CapsuleGeometry(0.0095, 0.062, 2, 5).rotateZ(Math.PI / 2), stitch, st, false)
  /* 抱枕 */
  const pm = [cloth('knit', C.p[0], 0.8, 0.5), cloth(C.p2, C.p[1], 0.9, 0.5)]; for (const [x, z, m, ry, rz, s, k] of [[-9.55, 1.35, 0, 0.42, 0.13, 4.4, 1], [-7.2, 0.95, 1, 0.12, -0.2, 3.5, 2], [9.3, 1.3, 1, -0.46, -0.1, 4.3, 3]] as const) kit.add(pm[m], pillow(s, s, 1.75, k * 9).applyMatrix4(mat(x, 4.95 + s * 0.45, sz + z, -0.3, ry, rz)))
  /* 搭毯：从坐垫越过右侧扶手垂到外侧 */
  { const b = throwOver([[8.6, 5.02], [9.8, 5.0], [10.66, 5.12], [10.84, 5.6], [10.9, 6.1], [11.25, 6.46], [12.1, 6.52], [13.0, 6.44], [13.38, 6.0], [13.42, 5.0], [13.42, 3.7], [13.44, 2.55]], 4.6, 3), rm = cloth('knit', C.rug, 1.1, 0.6, 1.2); rm.side = THREE.DoubleSide; kit.add(rm, b.g.translate(0, 0, sz - 1.2)); const fr: { p: [number, number, number]; r: [number, number, number]; s: [number, number, number] }[] = [], r = rng(8); for (let i = 0; i <= 64; i++) { const p = b.end[i]; fr.push({ p: [p.x, p.y - 0.2, p.z + sz - 1.2], r: [(r() - 0.5) * 0.3, 0, (r() - 0.5) * 0.14], s: [1, 0.85 + r() * 0.3, 1] }) } kit.many(new THREE.CylinderGeometry(0.02, 0.03, 0.44, 6), std({ color: C.rug, roughness: 1 }), fr) }
  /* 底布与金属脚 */
  kit.add(M.blackMatte, bx(24.6, 0.05, 8.8, 0, 1.19, sz), bx(7, 0.05, 6.7, -8.8, 0.74, sz - 9))
  const legM = id === 'wood' ? scan('oak', { to: '#6b4429', rot: true }) : scan('brushed', { to: id === 'white' ? '#a9acb0' : '#4a4b4f', rough: 0.36 })
  const leg = (x: number, z: number, h: number) => { kit.add(legM, new THREE.CylinderGeometry(0.19, 0.115, h, 22).translate(x, h / 2 + 0.03, z), cyl(0.34, 0.05, 24, x, h + 0.02, z)); kit.add(M.rubber, cyl(0.125, 0.04, 18, x, 0.02, z)) }
  for (const x of [-11.8, 0, 11.8]) for (const z of [sz - 4.1, sz + 4.4]) leg(x, z, 1.17); for (const x of [-11.9, -5.7]) for (const z of [sz - 12, sz - 6]) leg(x, z, 0.72)
}
