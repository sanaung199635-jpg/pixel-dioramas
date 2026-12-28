// 五金与接口：全部是真实开孔 + 腔壁 + 触点，不用黑色贴片冒充。统一约定：开口朝 +z，原点在外表面。
import * as THREE from 'three'
import { box, cyl, merge, roundedShape } from './geometry'
import { common, std } from './mats'
import * as T from './tex'
import { lerp } from '../core/util'

export interface RR { w: number; h: number; r: number; x?: number; y?: number }
const ringOf = ({ w, h, r, x = 0, y = 0 }: RR, seg: number) => { const o: [number, number][] = []; [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sy], c) => { for (let k = 0; k <= seg; k++) { const a = (c + k / seg) * Math.PI / 2; o.push([x + sx * (w / 2 - r) + r * Math.cos(a), y + sy * (h / 2 - r) + r * Math.sin(a)]) } }); return o }
export const rrShape = (o: RR) => roundedShape(o.w, o.h, o.r, o.x, o.y)
/** 两条圆角矩形之间的曲面：prof 为 [横向插值 0–1, 高度]，用于外壳过渡面、凹槽壁与倒角 */
export function skirt(o: RR, i: RR, prof: [number, number][], seg = 10) {
  const A = ringOf(o, seg), B = ringOf(i, seg), n = A.length, pos: number[] = [], uv: number[] = [], idx: number[] = []
  prof.forEach(([t, d], k) => { for (let j = 0; j < n; j++) { const x = lerp(A[j][0], B[j][0], t), y = lerp(A[j][1], B[j][1], t); pos.push(x, y, d); uv.push(x, y + d) ; if (k) { const a = (k - 1) * n + j, b = (k - 1) * n + ((j + 1) % n), c = a + n, e = b + n; idx.push(a, b, c, b, e, c) } } })
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g
}
/** 四分之一椭圆：贴着侧面起、平滑落到顶面 */
export const dome = (d0: number, d1: number, n = 10): [number, number][] => Array.from({ length: n + 1 }, (_, k) => { const a = (k / n) * Math.PI / 2; return [1 - Math.cos(a), lerp(d0, d1, Math.sin(a))] })
/** 带倒角口沿与拔模斜度的凹槽壁 */
export const tub = (o: RR, d1: number, d0: number, draft = 0.03, lip = 0.012) => skirt({ ...o }, { ...o, w: o.w - (draft + lip) * 2, h: o.h - (draft + lip) * 2, r: Math.max(0.004, o.r - draft - lip) }, [[0, d1], [lip / (lip + draft) * 0.45, d1 - lip * 0.25], [lip / (lip + draft), d1 - lip], [1, d0]])
export const extr = (s: THREE.Shape, d0: number, d1: number, bevel = 0, seg = 8) => new THREE.ExtrudeGeometry(s, { depth: d1 - d0 - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: seg }).translate(0, 0, d0 + bevel)

/** 十字螺丝：圆头倒角 + 真实十字槽，朝 +z，底面在 z = 0 */
export const screwGeo = (r: number, h = r * 0.55) => { const s = new THREE.Shape().absarc(0, 0, r, 0, Math.PI * 2), a = r * 0.13, b = r * 0.56, p = new THREE.Path([[a, a], [a, b], [-a, b], [-a, a], [-b, a], [-b, -a], [-a, -a], [-a, -b], [a, -b], [a, -a], [b, -a], [b, a]].map(([x, y]) => new THREE.Vector2(x, y))); s.holes.push(p); const g = new THREE.ExtrudeGeometry(s, { depth: h * 0.55, bevelEnabled: true, bevelSize: r * 0.14, bevelThickness: h * 0.45, bevelOffset: -r * 0.14, bevelSegments: 2, curveSegments: 12 }); return merge([g, new THREE.CircleGeometry(r * 0.85, 20).translate(0, 0, h * 0.12)]) }

export type JackKind = 'hdmi' | 'usba' | 'usbc' | 'lan' | 'opt' | 'coax' | 'c7' | 'audio'
const poly = (p: [number, number][]) => new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x, y)))
/** 接口开口轮廓：k 为整体外扩量 */
export function jackShape(kind: JackKind, k = 0): THREE.Shape {
  if (kind === 'hdmi') { const w = 0.0725 + k, h = 0.0275 + k; return poly([[-w, h], [-w, -h * 0.12], [-w + 0.017, -h], [w - 0.017, -h], [w, -h * 0.12], [w, h]]) }
  if (kind === 'usba') return roundedShape(0.128 + k * 2, 0.058 + k * 2, 0.003 + k)
  if (kind === 'usbc') return roundedShape(0.0895 + k * 2, 0.033 + k * 2, 0.0164 + k)
  if (kind === 'lan') { const w = 0.06 + k, h = 0.0475 + k, a = 0.03 + k, b = 0.02 + k; return poly([[-w, -h + 0.02], [-w, h], [w, h], [w, -h + 0.02], [a, -h + 0.02], [a, -h + 0.006], [b, -h + 0.006], [b, -h - 0.008], [-b, -h - 0.008], [-b, -h + 0.006], [-a, -h + 0.006], [-a, -h + 0.02]]) }
  if (kind === 'opt') return poly([[-0.04 - k, -0.046 - k], [-0.04 - k, 0.028 + k], [-0.024 - k, 0.044 + k], [0.024 + k, 0.044 + k], [0.04 + k, 0.028 + k], [0.04 + k, -0.046 - k]])
  if (kind === 'c7') { const s = new THREE.Shape(), r = 0.046 + k; s.absarc(0.043, 0, r, -Math.PI * 0.72, Math.PI * 0.72, false); s.absarc(-0.043, 0, r, Math.PI * 0.28, Math.PI * 1.72, false); s.closePath(); return s }
  return new THREE.Shape().absarc(0, 0, (kind === 'coax' ? 0.036 : 0.018) + k, 0, Math.PI * 2)
}
type Bin = { rim: THREE.BufferGeometry[]; wall: THREE.BufferGeometry[]; floor: THREE.BufferGeometry[]; dark: THREE.BufferGeometry[]; gold: THREE.BufferGeometry[]; pin: THREE.BufferGeometry[]; amber: THREE.BufferGeometry[]; green: THREE.BufferGeometry[] }
/** 收集若干接口，最后按材质合并输出 */
export class Jacks {
  b: Bin = { rim: [], wall: [], floor: [], dark: [], gold: [], pin: [], amber: [], green: [] }
  put(kind: JackKind, m: THREE.Matrix4, D = 0.12) {
    const push = (k: keyof Bin, ...g: THREE.BufferGeometry[]) => g.forEach((x) => this.b[k].push(x.applyMatrix4(m))), t = kind === 'c7' || kind === 'opt' ? 0.016 : kind === 'coax' ? 0.012 : 0.006, ring = (o: number, z0: number, z1: number, bv = 0) => { const s = jackShape(kind, o); s.holes.push(jackShape(kind, 0)); return extr(s, z0, z1, bv, 14) }
    const plastic = kind === 'c7' || kind === 'opt' || kind === 'audio'
    push(plastic ? 'dark' : 'rim', ring(t, -0.02, 0.003, 0.0012)); push('wall', ring(t, -D, -0.02)); push('floor', new THREE.ShapeGeometry(jackShape(kind, 0), 14).translate(0, 0, -D + 0.001))
    const row = (n: number, gap: number, w: number, y: number, z0: number, z1: number, h = 0.003) => Array.from({ length: n }, (_, i) => box(w, h, z1 - z0, (i - (n - 1) / 2) * gap, y, (z0 + z1) / 2))
    if (kind === 'hdmi') { push('dark', box(0.108, 0.011, 0.08, 0, 0.002, -0.058)); push('gold', ...row(10, 0.0105, 0.0048, 0.0082, -0.1, -0.022), ...row(9, 0.0105, 0.0048, -0.0042, -0.1, -0.022)) }
    if (kind === 'usba') { push('dark', box(0.108, 0.016, 0.085, 0, 0.012, -0.058)); push('gold', ...row(4, 0.024, 0.011, 0.003, -0.095, -0.02)); push('rim', box(0.02, 0.004, 0.05, -0.03, -0.027, -0.04), box(0.02, 0.004, 0.05, 0.03, -0.027, -0.04)) }
    if (kind === 'usbc') { push('dark', box(0.067, 0.0072, 0.075, 0, 0, -0.056)); push('gold', ...row(12, 0.005, 0.0026, 0.0042, -0.09, -0.024, 0.0016), ...row(12, 0.005, 0.0026, -0.0042, -0.09, -0.024, 0.0016)) }
    if (kind === 'lan') { push('gold', ...Array.from({ length: 8 }, (_, i) => box(0.0045, 0.0045, 0.085, (i - 3.5) * 0.0102, 0.026, -0.062).rotateX(0.28).translate(0, -0.012, 0))); push('amber', box(0.022, 0.014, 0.008, -0.042, 0.066, 0)); push('green', box(0.022, 0.014, 0.008, 0.042, 0.066, 0)) }
    if (kind === 'opt') push('dark', box(0.076, 0.082, 0.006, 0, -0.001, -0.026), box(0.03, 0.01, 0.006, 0, 0.012, -0.021))
    if (kind === 'c7') push('pin', ...[-0.043, 0.043].map((x) => new THREE.CapsuleGeometry(0.0115, 0.075, 4, 14).rotateX(Math.PI / 2).translate(x, 0, -0.066)))
    if (kind === 'coax') { push('rim', ...Array.from({ length: 7 }, (_, i) => new THREE.TorusGeometry(0.047, 0.0042, 6, 28).translate(0, 0, 0.012 + i * 0.0095)), cyl(0.047, 0.075, 28).rotateX(Math.PI / 2).translate(0, 0, 0.0375).scale(1, 1, 0.999)); push('pin', new THREE.RingGeometry(0.008, 0.036, 28).translate(0, 0, 0.0765)); push('floor', new THREE.CircleGeometry(0.008, 14).translate(0, 0, 0.0766)) }
    if (kind === 'audio') push('gold', new THREE.TorusGeometry(0.0195, 0.0022, 8, 28).translate(0, 0, 0.003))
    return this
  }
  flush(add: (g: THREE.BufferGeometry, m: THREE.Material, o?: { cast?: boolean }) => unknown) {
    const M = common(), X = T.once('jackMats', () => ({ wall: std({ color: '#26272a', roughness: 0.55, metalness: 0.55 }), floor: std({ color: '#040405', roughness: 0.95 }), dark: std({ color: '#111214', roughness: 0.55 }), pin: std({ color: '#c9ccd0', metalness: 1, roughness: 0.25 }), amber: std({ color: '#7a4a10', roughness: 0.3, emissive: '#ff8a1c', emissiveIntensity: 0.25 }), green: std({ color: '#145a28', roughness: 0.3, emissive: '#28ff6a', emissiveIntensity: 0.18 }) })), B = this.b
    for (const [k, m] of [['rim', M.steel], ['wall', X.wall], ['floor', X.floor], ['dark', X.dark], ['gold', M.gold], ['pin', X.pin], ['amber', X.amber], ['green', X.green]] as [keyof Bin, THREE.Material][]) if (B[k].length) add(merge(B[k]), m, { cast: false })
  }
}
