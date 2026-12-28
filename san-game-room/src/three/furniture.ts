// 房间里的家具与摆件。全部按真实做法建模：板材有厚度与倒角，灯带藏在灯槽里，音箱有网罩与悬边，杯子有圈足与杯沿。
import * as THREE from 'three'
import { cyl, merge, slab } from './geometry'
import { common, glow, phys, std } from './mats'
import { bx, lathe, type Kit, type V3 } from './kit'
import { molded, scan, textile, thin } from './surface'
import { geo } from './assets'
import * as T from './tex'
import { V } from './part'
import { lerp, rng } from '../core/util'

/** 朝向 +z 的圆角薄板（slab 默认朝上） */
export const face = (w: number, h: number, t: number, r: number, x: number, y: number, z: number, rt = 0.04) => slab({ w, d: h, r, y0: 0, y1: t, rt, seg: 8 }).rotateX(Math.PI / 2).translate(x, y, z)
/** 任意截面沿曲线扫掠的圆杆 */
export const rod = (pts: THREE.Vector3[], r: number, seg = 48, rad = 16) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), seg, r, rad)
/** 细分的圆柱，便于存放间接光 */
export const post = (r: number, h: number, x: number, y: number, z: number, seg = 28) => new THREE.CylinderGeometry(r, r, h, seg, Math.max(1, Math.ceil(h / 0.8))).translate(x, y, z)

/** 灯带：color 为光色，show 为肉眼看到的亮度，lux 为实际照明强度（烘焙时使用） */
export const led = (color: string, show: number, lux: number) => { const m = glow(color, show); m.userData.lux = lux; return m }

export interface Look {
  wood: THREE.Material; woodDark: THREE.Material; front: THREE.Material; metal: THREE.Material; accent: THREE.Material; top: THREE.Material; box: THREE.Material; pot: THREE.Material; paper: THREE.Material; dark: THREE.Material; grille: THREE.Material; marble: THREE.Material
}

/** 悬浮电视柜：45° 拼角的箱体、竖纹格栅门、内嵌拉手、退后的底座与藏在底下的灯带 */
export function cabinet(kit: Kit, L: Look, o: { fluted: boolean; under: THREE.Material; niche: THREE.Material; cw?: number }) {
  const TY = 4.5, cw = o.cw ?? 27, z0 = -23.75, zf = -18.72, d = zf - z0, zc = (z0 + zf) / 2, y0 = 1.05, inX = 4.4
  kit.add(L.top, bx(cw, 0.26, d + 0.12, 0, TY - 0.13, zc + 0.02, { b: 0.05, s: 0.5 }))
  kit.add(L.wood, bx(cw - 0.1, 0.24, d, 0, y0 + 0.12, zc, { s: 0.6 }), bx(0.26, TY - y0 - 0.52, d, -cw / 2 + 0.18, (TY + y0) / 2, zc, { g: 1, s: 0.6 }), bx(0.26, TY - y0 - 0.52, d, cw / 2 - 0.18, (TY + y0) / 2, zc, { g: 1, s: 0.6 }), bx(0.24, TY - y0 - 0.5, d - 0.3, -inX, (TY + y0) / 2, zc - 0.12, { g: 1, s: 0.5 }), bx(0.24, TY - y0 - 0.5, d - 0.3, inX, (TY + y0) / 2, zc - 0.12, { g: 1, s: 0.5 }), bx(inX * 2, TY - y0 - 0.5, 0.12, 0, (TY + y0) / 2, z0 + 0.2, { s: 0.5 }), ...[-1, 1].map((k) => bx(cw / 2 - inX - 0.36, TY - y0 - 0.5, 0.12, k * (cw / 4 + inX / 2 - 0.02), (TY + y0) / 2, z0 + 0.2, { s: 0.9 })), bx(inX * 2 - 0.26, 0.16, d - 1.1, 0, 2.92, zc - 0.5, { s: 0.5 }))
  const dw = (cw / 2 - inX - 0.4) / 2, dh = TY - y0 - 0.62, dy = (TY + y0) / 2 - 0.02
  for (const s of [-1, 1]) for (let k = 0; k < 2; k++) {
    const x = s * (inX + 0.2 + dw * (k + 0.5)); kit.add(L.front, bx(dw - 0.07, dh, 0.2, x, dy, zf - 0.16, { g: 1, s: 0.6 }))
    if (o.fluted) { const n = Math.floor((dw - 0.12) / 0.24), g: THREE.BufferGeometry[] = []; for (let i = 0; i < n; i++) g.push(bx(0.15, dh - 0.02, 0.15, x + (i - (n - 1) / 2) * 0.24, dy, zf - 0.005, { b: 0.034, g: 1, s: 0.75 })); kit.add(L.front, ...g) }
    // 半嵌入的横向拉手：两只立柱撑起一根扁条
    const hx = x, hy = TY - 0.62; kit.add(L.accent, bx(1.9, 0.075, 0.1, hx, hy, zf + 0.27, { b: 0.02 }), bx(0.07, 0.07, 0.24, hx - 0.8, hy, zf + 0.13, { b: 0.015 }), bx(0.07, 0.07, 0.24, hx + 0.8, hy, zf + 0.13, { b: 0.015 }))
  }
  kit.add(L.dark, bx(cw - 3.4, y0 - 0.02, d - 1.7, 0, (y0 - 0.02) / 2, zc - 0.5, { s: 1 }), bx(cw - 1.2, 0.05, 0.16, 0, y0 - 0.02, zf - 0.86, { b: 0.01, s: 2 })); kit.add(o.under, bx(cw - 1.6, 0.04, 0.08, 0, y0 - 0.06, zf - 0.86, { b: 0.008, s: 0.4 }))
  kit.add(o.niche, bx(inX * 2 - 0.9, 0.035, 0.07, 0, TY - 0.3, z0 + 0.5, { b: 0.006, s: 0.4 }))
}
/** 立体声功放：拉丝面板、旋钮、散热孔 */
export function amp(kit: Kit, L: Look, x: number, y: number, z: number) {
  kit.add(L.dark, bx(4.3, 0.92, 2.9, x, y + 0.58, z, { b: 0.04 })); kit.add(L.metal, bx(4.36, 0.96, 0.1, x, y + 0.58, z + 1.5, { b: 0.025 }))
  const M = common(), kn = lathe([[0, 0.24], [0.17, 0.24], [0.2, 0.215], [0.21, 0.02], [0.225, 0]], 40).rotateX(Math.PI / 2); kit.add(L.accent, kn.clone().translate(x + 1.62, y + 0.6, z + 1.55), kn.clone().scale(0.55, 0.55, 0.8).translate(x + 0.95, y + 0.6, z + 1.55), kn.clone().scale(0.55, 0.55, 0.8).translate(x + 0.55, y + 0.6, z + 1.55))
  kit.add(M.black, bx(1.7, 0.34, 0.03, x - 0.85, y + 0.62, z + 1.56, { b: 0.008 })); for (const a of [-1.8, 1.8]) for (const b of [-1.1, 1.1]) kit.add(M.rubber, cyl(0.16, 0.12, 20, x + a, y + 0.06, z + b))
}
/** 精装书：封面、书脊弧面与略微内缩的书芯分开建模 */
export function book(w: number, h: number, t: number, cover: THREE.Material, paper: THREE.Material, m: THREE.Matrix4): [THREE.Material, THREE.BufferGeometry[]][] {
  const c = 0.028, a = [bx(w, c, h, 0, t - c / 2, 0, { b: 0.008, s: 2 }), bx(w, c, h, 0, c / 2, 0, { b: 0.008, s: 2 }), bx(c, t, h, -w / 2 + c / 2, t / 2, 0, { b: 0.012, s: 2 })], p = bx(w - 0.09, t - 2 * c, h - 0.1, -0.012, t / 2, 0, { b: 0.004, s: 2 })
  return [[cover, a.map((g) => g.applyMatrix4(m))], [paper, [p.applyMatrix4(m)]]]
}
export const at = (x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1))
/** 一排立着的书 */
export function shelfBooks(kit: Kit, L: Look, x0: number, x1: number, y: number, z: number, d: number, seed: number, tones: string[], along: 'x' | 'z' = 'x') {
  const r = rng(seed); let x = x0; while (x < x1 - 0.2) { const t = 0.16 + r() * 0.3, h = 1.45 + r() * 0.75, dd = d * (0.82 + r() * 0.18); if (x + t > x1) break; const lean = r() < 0.12 ? 0.07 : 0, m = along === 'x' ? at(x + t, y + h / 2, z + (d - dd) / 2, 0).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2 + lean)).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)) : at(z + (d - dd) / 2, y + h / 2, x, 0).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2 + lean)); const mat = cover(tones[Math.floor(r() * tones.length)]); for (const [mt, g] of along === 'x' ? book(dd, h, t, mat, L.paper, m.multiply(new THREE.Matrix4().makeTranslation(0, 0, 0))) : book(dd, h, t, mat, L.paper, m)) kit.add(mt, ...g); x += t + 0.012 }
}
const covers = new Map<string, THREE.Material>()
const cover = (c: string) => { let m = covers.get(c); if (!m) { m = textile('knit', c, { k: 0.35, n: 0.5, rough: 0.75, sheen: 0.15 }); covers.set(c, m) } return m }
/** 换房间时清掉缓存的封面材质 */
export const freshCovers = () => covers.clear()

/** 扬声器单元：压铸盆架、橡胶悬边、编织振膜与防尘帽 */
function driver(kit: Kit, x: number, y: number, z: number, r: number, cone: THREE.Material, ring: THREE.Material) {
  const M = common(), put = (g: THREE.BufferGeometry) => g.rotateX(Math.PI / 2).translate(x, y, z)
  kit.add(ring, put(lathe([[r * 1.16, -0.02], [r * 1.16, 0.035], [r * 1.13, 0.055], [r * 1.02, 0.05], [r * 0.99, 0.01]], 64)))
  kit.add(M.rubber, put(new THREE.TorusGeometry(r * 0.88, r * 0.1, 14, 64).rotateX(Math.PI / 2).scale(1, 0.75, 1).translate(0, 0.0, 0)))
  kit.add(cone, put(lathe([[r * 0.24, -r * 0.42], [r * 0.4, -r * 0.33], [r * 0.62, -r * 0.17], [r * 0.8, -r * 0.02]], 64))); kit.add(cone, new THREE.SphereGeometry(r * 0.27, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.55).translate(x, y, z - r * 0.42))
  for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3 + 0.3; kit.add(M.steelDark, cyl(0.022, 0.02, 10).rotateX(Math.PI / 2).translate(x + Math.cos(a) * r * 1.08, y + Math.sin(a) * r * 1.08, z + 0.056)) }
}
/** 落地音箱：上段露出中高音单元，下段是可拆的织物网罩 */
export function speaker(kit: Kit, L: Look, x: number, z: number) {
  const M = common(), zf = z + 1.62
  kit.add(L.box, slab({ w: 2.35, d: 3.2, r: 0.16, y0: 0.42, y1: 10.8, rt: 0.09, rb: 0.05, seg: 6 }).translate(x, 0, z)); kit.add(L.metal, slab({ w: 2.95, d: 3.7, r: 0.22, y0: 0.14, y1: 0.36, rt: 0.05, rb: 0.03 }).translate(x, 0, z)); for (const a of [-1.2, 1.2]) for (const b of [-1.55, 1.55]) kit.add(L.accent, lathe([[0, 0], [0.03, 0], [0.13, 0.12], [0.15, 0.16], [0.15, 0.42], [0.1, 0.46], [0, 0.46]], 24).translate(x + a, 0, z + b))
  kit.add(L.dark, face(2.12, 10, 0.05, 0.12, x, 5.6, zf - 0.03, 0.02)); kit.add(L.grille, face(2.06, 5.7, 0.2, 0.14, x, 3.62, zf, 0.08))
  const cone = std({ color: '#17181a', roughness: 0.62, map: T.fabricMaps().map, normalMap: T.fabricMaps().normal }); driver(kit, x, 7.55, zf + 0.03, 0.72, cone, L.metal)
  kit.add(M.black, lathe([[0.5, 0.05], [0.46, 0.055], [0.3, 0.0], [0.15, -0.07]], 56).rotateX(Math.PI / 2).translate(x, 9.35, zf + 0.03)); kit.add(L.accent, new THREE.SphereGeometry(0.135, 28, 14).scale(1, 1, 0.6).translate(x, 9.35, zf - 0.03)); kit.add(L.accent, bx(0.5, 0.05, 0.02, x, 1.05, zf + 0.205, { b: 0.006 }))
}
export function subwoofer(kit: Kit, L: Look, x: number, z: number) {
  const M = common(); kit.add(L.box, slab({ w: 3.9, d: 3.9, r: 0.3, y0: 0.32, y1: 4.35, rt: 0.12, rb: 0.08, seg: 8 }).translate(x, 0, z)); kit.add(L.grille, face(3.62, 3.72, 0.22, 0.24, x, 2.34, z + 1.94, 0.09)); for (const a of [-1.4, 1.4]) for (const b of [-1.4, 1.4]) kit.add(M.rubber, cyl(0.24, 0.34, 24, x + a, 0.17, z + b))
}

/** 黑玻璃茶几：12 毫米钢化玻璃、磨光边、拉丝金属方管架 */
export function glassTable(kit: Kit, L: Look, glass: THREE.Material, z: number, y = 3.65) {
  kit.add(glass, slab({ w: 12, d: 6, r: 0.42, y0: y - 0.13, y1: y, rt: 0.022, rb: 0.022, seg: 8, arc: 3 }).translate(0, 0, z)); const t = 0.2, hx = 5.1, hz = 2.35, o = { b: 0.022, s: 0.8 }
  for (const x of [-hx, hx]) { kit.add(L.metal, bx(t, y - 0.33, t, x, (y - 0.33) / 2, z - hz, o), bx(t, y - 0.33, t, x, (y - 0.33) / 2, z + hz, o), bx(t, t, hz * 2 - t, x, 0.27, z, o), bx(t, t, hz * 2 + t, x, y - 0.24, z, o)) } for (const a of [-hz, hz]) kit.add(L.metal, bx(hx * 2 - t, t * 0.7, t * 0.7, 0, y - 0.23, z + a, o))
  for (const x of [-hx, hx]) for (const a of [-hz, hz]) kit.add(common().rubber, cyl(0.13, 0.03, 20, x, y - 0.142, z + a))
}
/** 陶瓷马克杯：圈足、微收的杯身、圆润杯沿与扁圆把手 */
export function mug(kit: Kit, glaze: THREE.Material, x: number, y: number, z: number, ry: number, fill = true) {
  const m = at(x, y, z, ry), p: [number, number][] = [[0, 0.02], [0.24, 0.02], [0.26, 0], [0.3, 0], [0.32, 0.02], [0.38, 0.07], [0.412, 0.16], [0.42, 0.5], [0.425, 0.93], [0.418, 0.955], [0.4, 0.965], [0.383, 0.955], [0.376, 0.93], [0.37, 0.5], [0.36, 0.18], [0.32, 0.1], [0.2, 0.075], [0, 0.07]]
  const h = rod([V(0.4, 0.78, 0), V(0.52, 0.83, 0), V(0.68, 0.78, 0), V(0.75, 0.62, 0), V(0.73, 0.42, 0), V(0.62, 0.25, 0), V(0.49, 0.19, 0), V(0.4, 0.21, 0)], 0.05, 40, 14).scale(1, 1, 1.75); kit.add(glaze, lathe(p, 64).applyMatrix4(m), h.applyMatrix4(m))
  if (fill) kit.add(coffee(), new THREE.CircleGeometry(0.374, 48).rotateX(-Math.PI / 2).translate(0, 0.74, 0).applyMatrix4(m))
}
const coffee = () => T.once('coffee', () => { const m = phys({ color: '#ffffff', roughness: 0.05, ior: 1.33, map: T.label('crema', 256, 256, (g) => { const k = g.createRadialGradient(128, 128, 60, 128, 128, 128); k.addColorStop(0, '#1d0d05'); k.addColorStop(0.72, '#2b1508'); k.addColorStop(0.93, '#7a4a20'); k.addColorStop(1, '#4a2a12'); g.fillStyle = k; g.fillRect(0, 0, 256, 256) }) }); m.userData.alb = [0.02, 0.008, 0.003]; return m })
/** 釉面：底釉粗、表釉亮，表面有轻微起伏 */
export const glaze = (color: string) => { const n = T.peelNormal().clone(); n.repeat.set(3, 2); n.needsUpdate = true; return phys({ color, roughness: 0.42, roughnessMap: T.smudge(), clearcoat: 0.75, clearcoatRoughness: 0.14, clearcoatNormalMap: n, clearcoatNormalScale: new THREE.Vector2(0.18, 0.18), side: THREE.DoubleSide }) }
/** 遥控器：圆角机身、方向环与按键 */
export function remote(kit: Kit, x: number, y: number, z: number, ry: number) {
  const M = common(), m = at(x, y, z, ry), body = molded('#141517', 0.52, { n: 0.2 }), key = molded('#24262a', 0.6), top = 0.155; kit.add(body, slab({ w: 0.46, d: 1.75, r: 0.15, y0: 0.01, y1: top, rt: 0.05, rb: 0.06, seg: 8 }).applyMatrix4(m))
  kit.add(key, lathe([[0.075, 0.012], [0.082, 0.02], [0.15, 0.02], [0.158, 0.01], [0.158, 0]], 40).translate(0, top, -0.42).applyMatrix4(m), lathe([[0, 0.012], [0.055, 0.012], [0.062, 0.004], [0.062, 0]], 28).translate(0, top, -0.42).applyMatrix4(m)); for (let r = 0; r < 4; r++) for (const c of [-1, 0, 1]) kit.add(r === 0 && c === 0 ? M.red : key, lathe([[0, 0.014], [0.03, 0.013], [0.038, 0.005], [0.038, 0]], 20).translate(c * 0.125, top, [-0.72, -0.12, 0.06, 0.24][r]).applyMatrix4(m))
}
/** 杂志封面：原创版面 */
export const magazine = (k: string, bg: string, ink: string, title: string) => { const m = std({ roughness: 0.42, map: T.label('mag' + k, 512, 700, (g) => { g.fillStyle = bg; g.fillRect(0, 0, 512, 700); const r = rng(k.length * 7 + 3), gr = g.createLinearGradient(0, 180, 0, 700); gr.addColorStop(0, 'rgba(255,255,255,.22)'); gr.addColorStop(1, 'rgba(0,0,0,.28)'); g.fillStyle = gr; g.fillRect(36, 170, 440, 440); g.fillStyle = ink; for (let i = 0; i < 5; i++) { g.globalAlpha = 0.12 + i * 0.05; g.beginPath(); g.arc(256 + (r() - 0.5) * 120, 390 + (r() - 0.5) * 90, 190 - i * 32, 0, 7); g.fill() } g.globalAlpha = 1; g.font = '700 86px "Barlow Condensed",Arial'; g.fillText(title, 34, 118); g.font = '500 22px "Microsoft YaHei UI"'; g.fillText('居住 · 设计 · 游戏    第 12 期', 36, 654) }) }); m.userData.alb = new THREE.Color(bg).toArray(); return m }
/** 弧形落地灯：大理石灯座、黄铜灯杆、外黑内金的灯罩 */
export function arcLamp(kit: Kit, L: Look, bulb: THREE.Material, base: V3, head: V3) {
  const [bx0, , bz] = base, [hx, hy, hz] = head, M = common(); kit.add(L.marble, lathe([[0, 0], [1.72, 0], [1.76, 0.03], [1.76, 0.5], [1.72, 0.55], [0, 0.55]], 72).translate(bx0, 0, bz)); kit.add(L.accent, lathe([[0, 0.9], [0.12, 0.9], [0.17, 0.86], [0.17, 0.62], [0.3, 0.57], [0.32, 0.54]], 32).translate(bx0, 0, bz))
  const dir = V(hx - bx0, 0, hz - bz), p = (t: number, y: number) => V(bx0 + dir.x * t, y, bz + dir.z * t); kit.add(L.accent, rod([p(0, 0.6), p(-0.012, 6), p(0.01, 12), p(0.1, 17.4), p(0.34, 21), p(0.66, 21.9), p(0.9, 21), p(1, 19.7)], 0.105, 110, 18))
  const prof: [number, number][] = [[0.22, 1.72], [0.7, 1.6], [1.25, 1.28], [1.62, 0.82], [1.85, 0.3], [1.92, 0]]; const out = lathe(prof, 72), inn = lathe(prof.map(([a, b]) => [a - 0.03, b - (b > 1 ? 0.04 : 0)] as [number, number]).reverse(), 72); kit.add(L.box, out.translate(hx, hy, hz)); const gold = std({ color: '#e2b678', metalness: 0.9, roughness: 0.42 }); kit.add(gold, inn.translate(hx, hy, hz), new THREE.TorusGeometry(1.905, 0.018, 8, 72).rotateX(Math.PI / 2).translate(hx, hy, hz))
  kit.add(L.accent, cyl(0.24, 0.28, 28, hx, hy + 1.82, hz)); kit.add(M.blackMatte, cyl(0.17, 0.4, 24, hx, hy + 1.45, hz)); kit.mesh(new THREE.SphereGeometry(0.52, 32, 24), bulb, { p: [hx, hy + 0.85, hz], cast: false })
}
/** 嵌入式射灯：外圈、防眩深筒与发光面；返回烘焙用的光源参数 */
export function downlights(kit: Kit, ring: THREE.Material, lens: THREE.Material, list: V3[]) { const M = common(); for (const [x, y, z] of list) { kit.add(ring, lathe([[0.36, 0.02], [0.37, -0.015], [0.5, -0.03], [0.53, -0.01], [0.53, 0.02]], 40).translate(x, y, z)); kit.add(M.black, lathe([[0.37, -0.016], [0.25, -0.005]], 36).translate(x, y, z)); kit.add(lens, new THREE.CircleGeometry(0.25, 28).rotateX(Math.PI / 2).translate(x, y - 0.006, z)) } }
/** 装饰画：木框、卡纸内衬与画芯 */
export function picture(kit: Kit, L: Look, x: number, y: number, z: number, w: number, h: number, ry: number, tx: THREE.Texture, wood: THREE.Material, avg: string) {
  const m = at(x, y, z, ry), t = 0.22, p = (g: THREE.BufferGeometry) => g.applyMatrix4(m), art = std({ map: tx, roughness: 0.62 }); art.userData.alb = new THREE.Color(avg).toArray()
  kit.add(wood, p(bx(w + 1.5, t, 0.34, 0, h / 2 + 0.75, 0.17, { b: 0.02 })), p(bx(w + 1.5, t, 0.34, 0, -h / 2 - 0.75, 0.17, { b: 0.02 })), p(bx(t, h + 1.3, 0.34, -w / 2 - 0.75, 0, 0.17, { b: 0.02 })), p(bx(t, h + 1.3, 0.34, w / 2 + 0.75, 0, 0.17, { b: 0.02 })))
  kit.add(L.paper, p(bx(w + 1.3, h + 1.3, 0.08, 0, 0, 0.1, { b: 0.01, s: 1.2 }))); kit.add(art, p(new THREE.PlaneGeometry(w, h, Math.ceil(w), Math.ceil(h)).translate(0, 0, 0.145)))
}
/** 花瓶（扫描模型） */
export function vase(kit: Kit, m: THREE.Material, x: number, y: number, z: number, s = 1) { kit.add(m, geo('vase').clone().scale(s, s, s).translate(x, y, z)) }

/* ———— 可移动的陈设 ———— */
/** 条形音响：整块织物包覆的机身，两端铝制端盖 */
export function buildSoundbar() {
  const g = new THREE.Group(), M = common(), add = (a: THREE.BufferGeometry, m: THREE.Material) => { const x = new THREE.Mesh(a, m); x.castShadow = x.receiveShadow = true; g.add(x) }, body = scan('grille', { to: '#2a2b2e', k: 1, n: 1.1 }), end = scan('brushed', { to: '#3a3b3f', rough: 0.42 })
  const prof = (w: number, x: number) => { const s = slab({ w: 1.08, d: 0.62, r: 0.2, y0: 0, y1: w, rt: 0.03, rb: 0.03, seg: 10 }); const uv = s.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i)); return s.rotateZ(-Math.PI / 2).rotateX(0).translate(x, 0.4, 0) }
  add(prof(10.1, -5.05).applyMatrix4(new THREE.Matrix4().makeTranslation(0, 0, 0)), body); add(merge([prof(0.18, -5.22), prof(0.18, 5.04)]), end); add(merge([-4, 4].map((x) => bx(0.9, 0.12, 0.8, x, 0.05, 0, { b: 0.03 }))), M.rubber)
  const top = molded('#141517', 0.5); add(slab({ w: 1.5, d: 0.3, r: 0.13, y0: 0.935, y1: 0.95, rt: 0.008 }), top); add(merge([-0.5, -0.17, 0.17, 0.5].map((x) => cyl(0.045, 0.012, 20, x, 0.954, 0))), M.steelDark)
  const l = new THREE.Mesh(new THREE.CircleGeometry(0.02, 12), glow('#bfe0ff', 1.6)); l.position.set(0, 0.62, 0.325); g.add(l); return g
}
/** 充电底座；返回两个放置手柄的锚点 */
export function buildDock() {
  const g = new THREE.Group(), M = common(), add = (geo: THREE.BufferGeometry, m: THREE.Material) => { const x = new THREE.Mesh(geo, m); x.castShadow = x.receiveShadow = true; g.add(x) }
  add(slab({ w: 3.9, d: 1.5, r: 0.4, y0: 0, y1: 0.24, rt: 0.07, rb: 0.03, seg: 12 }), molded('#e3e4e6', 0.52)); add(slab({ w: 3.7, d: 0.62, r: 0.2, y0: 0.2, y1: 0.42, rt: 0.06 }), phys({ color: '#070708', roughness: 0.14, roughnessMap: T.smudge(), clearcoat: 1, clearcoatRoughness: 0.06 })); add(merge([-0.98, 0.98].map((x) => slab({ w: 0.34, d: 0.12, r: 0.05, y0: 0.41, y1: 0.47, rt: 0.02 }).translate(x, 0, 0))), M.gold)
  const leds = [-1, 1].map((x) => { const m = glow(x < 0 ? '#3b8cff' : '#ff4a4a', 1.4), q = new THREE.Mesh(slab({ w: 0.42, d: 0.022, r: 0.01, y0: 0.1, y1: 0.118 }), m); q.position.set(x * 0.95, 0, 0.748); g.add(q); return m })
  const slots = [-1, 1].map((x) => { const o = new THREE.Object3D(); o.position.set(x * 0.98, 0.82, 0.02); o.rotation.set(Math.PI / 2 - 0.18, Math.PI, 0, 'YXZ'); g.add(o); return o })
  return { group: g, slots, leds }
}
/** 发财树（扫描模型）：叶片带叶脉法线与背面透光 */
export function buildPlant(pot: 'dark' | 'clay' | 'white' = 'dark') {
  const g = new THREE.Group(), add = (a: THREE.BufferGeometry, m: THREE.Material) => { const x = new THREE.Mesh(a, m); x.castShadow = x.receiveShadow = true; g.add(x) }, tex = (s: 'plantLeaf' | 'plantBark', o: { double?: boolean } = {}) => { const m = scan(s, { ...o, n: 1 }); m.color.set('#ffffff'); return m }
  const leaf = tex('plantLeaf', { double: true }); leaf.color.setRGB(0.92, 1, 0.82); thin(leaf, 0.42); leaf.roughness = 0.9; const y = 2.55, s = 0.86
  add(geo('leaf').clone().scale(s, s, s).translate(0, y, 0), leaf); add(geo('bark').clone().scale(s, s, s).translate(0, y, 0), tex('plantBark'))
  const pm = pot === 'clay' ? scan('cement', { to: '#a4583a', k: 0.5, rough: 0.85, n: 0.5 }) : pot === 'white' ? glaze('#eceae6') : scan('cement', { to: '#3a3a3c', k: 0.4, rough: 0.62, n: 0.5 })
  const pt = lathe([[0, 0.14], [1.2, 0.14], [1.32, 0.16], [1.42, 0.24], [1.7, 1.5], [1.86, 2.95], [1.88, 3.1], [1.86, 3.18], [1.79, 3.2], [1.73, 3.16], [1.71, 3.05], [1.62, 2.6], [0, 2.55]], 72), uv = pt.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 11, uv.getY(i) * 4); add(pt, pm); add(lathe([[0, 0], [1.5, 0], [1.72, 0.1], [1.78, 0.22], [1.72, 0.24], [1.5, 0.13], [0, 0.12]], 64), pm)
  // 盆土：起伏的颗粒面
  const so = new THREE.CircleGeometry(1.66, 64, 0, Math.PI * 2), sp = new THREE.PlaneGeometry(3.3, 3.3, 40, 40).rotateX(-Math.PI / 2), q = sp.attributes.position, r = rng(4); so.dispose(); for (let i = 0; i < q.count; i++) { const x = q.getX(i), z = q.getZ(i), l = Math.hypot(x, z), k = Math.min(1, 1.66 / Math.max(l, 1e-3)); q.setXYZ(i, x * k, 2.86 + (r() - 0.5) * 0.09 + 0.12 * Math.max(0, 1 - l / 0.9), z * k) } sp.computeVertexNormals(); add(sp, std({ color: '#231810', roughness: 1 }))
  return g
}
/** 光盘收纳架：三层 × 五列，面朝外展示 */
export function buildRack(m: 'dark' | 'wood' | 'white') {
  const g = new THREE.Group(), mat = m === 'white' ? molded('#ecedef', 0.42) : m === 'wood' ? scan('oak', { to: '#b88a5c', rot: true }) : scan('walnut', { to: '#6e4d38' }), metal = scan('brushed', { to: '#46474b', rough: 0.4 }), add = (geo: THREE.BufferGeometry, mt: THREE.Material) => { const x = new THREE.Mesh(geo, mt); x.castShadow = x.receiveShadow = true; g.add(x); return x }
  const led = glow('#ffe2bd', 2), slots: THREE.Object3D[] = [], W = 8.6
  add(merge([bx(0.24, 9.5, 1.8, -W / 2, 4.75, 0, { g: 1 }), bx(0.24, 9.5, 1.8, W / 2, 4.75, 0, { g: 1 }), bx(W - 0.24, 0.22, 1.7, 0, 0.9, 0), bx(W - 0.24, 0.22, 1.7, 0, 3.55, 0), bx(W - 0.24, 0.22, 1.7, 0, 6.2, 0), bx(W + 0.34, 0.24, 1.9, 0, 9.5, 0), bx(W - 0.24, 8.72, 0.1, 0, 5.08, -0.8), bx(W - 0.5, 0.7, 0.18, 0, 0.42, 0.4)]), mat)
  add(merge([0, 1, 2].map((i) => bx(W - 0.3, 0.1, 0.06, 0, 1.09 + i * 2.65, 0.66, { b: 0.015 }))), metal); const l = add(merge([0, 1, 2].map((i) => bx(W - 0.4, 0.035, 0.05, 0, (i < 2 ? 3.427 : 9.363) + (i === 1 ? 2.65 : 0), 0.36, { b: 0.008 }))), led); l.castShadow = false
  for (let row = 2; row >= 0; row--) for (let c = 0; c < 5; c++) { const o = new THREE.Object3D(); o.position.set((c - 2) * 1.62, 1.02 + row * 2.65 + 0.93, 0.18); o.rotation.x = -0.13; g.add(o); slots.push(o) }
  return { group: g, slots, led }
}
void lerp
