// 手柄模型（内部以毫米建模，输出 1 单位 = 10 厘米）：连续曲面外壳由距离场生成，切口带真实圆角与壁厚，所有按键、摇杆、扳机可动。
// 外形参考 DualSense 的公开外观比例；按键符号为通用几何图形自绘，不含任何官方标识。
import * as THREE from 'three'
import { box, cyl, merge, roundedShape, slab } from './geometry'
import { acrylic, common, glow, lightGuide, micro, phys, setGlow, std } from './mats'
import * as T from './tex'
import { PartSet, V, highlighter, type PartInfo, type Teardown } from './part'
import { pack, unpack } from './packed'
import { clip, mesh, sdBox, shell, smax, smin, spline, type Sdf } from './sdf'
import { BTN, type PadState, type BtnName } from '../input/mapping'
import { damp } from '../core/util'

const K = 0.01
export const PAD_PARTS: PartInfo[] = [
  { id: 'front', zh: '白色前壳', en: 'Front Shell', role: '左右一体的磨砂前壳，延伸为两侧握把。', where: '手柄正面两侧', ex: [0, 1.15, 0], win: [0.1, 0.5] },
  { id: 'deck', zh: '黑色中部面板', en: 'Center Deck', role: '承托两只摇杆，向两侧握把内侧延伸。', where: '手柄正面中下部', ex: [0, 0.78, 0.55], win: [0.06, 0.44] },
  { id: 'touch', zh: '触摸板', en: 'Touchpad', role: '支持滑动与整体按压，本系统中映射为一个独立按钮。', where: '手柄正面中央', ex: [0, 1.7, -0.25], win: [0, 0.36] },
  { id: 'light', zh: '灯光区', en: 'Light Bar', role: '环绕触摸板的柔光条，用颜色区分玩家：蓝色为 P1，红色为 P2。', where: '触摸板两侧', ex: [0, 1.45, -0.1], win: [0.04, 0.4] },
  { id: 'face', zh: '功能键组', en: 'Face Buttons', role: '四颗透明键帽，字符悬浮在键帽内部。', where: '手柄右上', ex: [0.35, 1.85, 0], win: [0, 0.36] },
  { id: 'dpad', zh: '方向键', en: 'Directional Pad', role: '四向独立按压的透明方向键。', where: '手柄左上', ex: [-0.35, 1.85, 0], win: [0, 0.36] },
  { id: 'menu', zh: '创建 / 选项 / 主页键', en: 'Create, Options, Home', role: '截图、菜单与返回系统。', where: '触摸板两侧与摇杆之间', ex: [0, 2.15, 0.1], win: [0, 0.32] },
  { id: 'sticks', zh: '双摇杆模块', en: 'Analog Sticks', role: '双轴电位器配合复位弹簧，输出连续的方向与力度，并可垂直按下。', where: '手柄中部左右', ex: [0, 0.62, 0.15], win: [0.3, 0.7] },
  { id: 'trig', zh: '肩键与扳机', en: 'Bumpers & Triggers', role: 'L1/R1 为按键，L2/R2 为线性扳机，行程越深数值越大。', where: '手柄前缘左右', ex: [0, 0.25, -0.95], win: [0.2, 0.6] },
  { id: 'pcb', zh: '主控电路板', en: 'Controller PCB', role: '采集所有输入，负责蓝牙、音频与灯光控制。', where: '手柄内部中央', ex: [0, 0, 0], win: [0, 1] },
  { id: 'battery', zh: '锂电池', en: 'Battery', role: '1560mAh 可充电锂电池。', where: '电路板下方', ex: [0, -0.5, 0.05], win: [0.36, 0.76] },
  { id: 'haptic', zh: '触觉马达', en: 'Haptic Actuators', role: '左右两只音圈马达，产生不同强弱与频率的振动。', where: '两侧握把内部', ex: [0, -0.35, 0.55], win: [0.34, 0.74] },
  { id: 'usbc', zh: 'USB-C 与耳机接口', en: 'USB-C & Audio', role: '充电、有线连接，以及 3.5mm 耳机输出。', where: '手柄前缘与底边中央', ex: [0, -0.1, -0.7], win: [0.3, 0.66] },
  { id: 'back', zh: '白色后壳', en: 'Back Shell', role: '贴合手掌的后壳，由四颗螺丝固定。', where: '手柄背面', ex: [0, -1.15, 0], win: [0.1, 0.5] },
]
/* —— 距离场（毫米） —— */
// 握把：截面中心与半径沿长度方向用三次样条描述，曲率连续，表面没有分段的痕迹
const GZ = [-24, -10, 6, 24, 42, 56], gx = spline(GZ, [50, 54, 59, 64.6, 68.6, 69.4]), gy = spline(GZ, [-1.5, -1.5, -3, -7, -12, -16.5]), gr = spline(GZ, [18, 21.3, 21.6, 19.9, 16.9, 14])
const grip: Sdf = (x, y, z) => {
  let t = Math.min(56, Math.max(-24, z)), e = 0.5
  for (let i = 0; i < 4; i++) { const q = (v: number) => { const a = x - gx(v), b = y - gy(v), c = z - v; return a * a + b * b + c * c }, d0 = q(t - e), d1 = q(t), d2 = q(t + e), h = d0 - 2 * d1 + d2; if (h < 1e-6) break; const s = Math.max(-6, Math.min(6, (0.5 * (d0 - d2) * e) / h)); t = Math.min(56, Math.max(-24, t + s)); if (Math.abs(s) < 0.002) break }
  return Math.hypot(x - gx(t), y - gy(t), z - t) - gr(t)
}
/** 机身距离场（毫米，手柄坐标系），双手贴合时也用它做接触判断 */
export const body: Sdf = (x0, y, z) => {
  const x = Math.abs(x0), b = sdBox(x, y + 1, z + 7.5, 60, 15, 35.5, 13); 
  let d = smin(b, grip(x, y, z), 14)
  // 顶面压平并带轻微弧度
  d = smax(d, y - (15.2 - 0.0011 * x * x - 0.0016 * (z + 10) * (z + 10) - (x > 55 ? 0.012 * (x - 55) ** 2 : 0)), 9)
  // 前缘削平，给肩键留位置
  return smax(d, -z - 40.5, 5)
}
/** 沿 −y 方向落到曲面上，得到该处的高度 */
const topY = (x: number, z: number, from = 24, dir = -1) => { let y = from; for (let i = 0; i < 40; i++) { const d = body(x, y, z); y += dir * d * 0.9; if (Math.abs(d) < 0.002) break } return y }
/** 黑色面板范围：平顶处按 |x| 收边，到握把处改为绕中轴的角度边界，沿内侧逐渐收窄消失 */
const dw = spline([-8, -3.5, 2, 10, 20, 40], [23, 34, 42, 46.5, 48, 50])
const deckR = (x0: number, y: number, z: number) => {
  const x = Math.abs(x0), w = z > 40 ? 50 : dw(Math.max(-8, z)), t = Math.min(56, Math.max(-24, z)), cx = gx(t), cy = gy(t), k = Math.min(1, Math.max(0, (z - 6) / 16)), m = k * k * (3 - 2 * k), phi = 0.55 + 1.55 * Math.min(1, Math.max(0, (z - 8) / 56)) ** 1.3
  const r2 = -((x - cx) * Math.cos(phi) + (y - cy) * Math.sin(phi))
  return -smax(-((w - x) * (1 - m) + r2 * m) + Math.max(0, z - 46) * 0.8, -(z + 6.5), 3)
}
const seam = (z: number) => -3.6 - 0.09 * Math.max(0, z - 5) - 0.0034 * Math.max(0, z - 20) ** 2
export const STICK = [[-27, 12.4, 11.5], [27, 12.4, 11.5]] as const
const DP = [-51.5, -13] as const, FB = [51.5, -13] as const, G = 0.13, SPOT = [[0, -9.6], [9.6, 0], [0, 9.6], [-9.6, 0]] as const
const hole = (x: number, z: number, cx: number, cz: number, r: number) => Math.hypot(x - cx, z - cz) - r
const box2 = (x: number, y: number, hx: number, hy: number, r: number) => { const a = Math.abs(x) - hx + r, b = Math.abs(y) - hy + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r }
/** 触摸板外形：上宽下窄的圆角梯形 */
const touchD = (x: number, z: number) => { const t = (z + 41) / 34.5, w = 32.5 - 4.6 * t; return Math.max(Math.hypot(Math.max(Math.abs(x) - w + 6, 0), Math.max(Math.abs(z + 24) - 17 + 6, 0)) - 6, -99) }
/** 方向键单瓣的轮廓：朝中心收成尖角（u 向外，v 横向） */
const petal = (u: number, v: number) => smax(smax(Math.abs(v) - 4.55, u - 12.7, 2.6), (Math.abs(v) - (u - 2.5)) * 0.7071, 1.5)
const pet4 = (x: number, z: number) => { const a = x - DP[0], b = z - DP[1]; return Math.abs(a) > Math.abs(b) ? petal(Math.abs(a), b) : petal(Math.abs(b), a) }
const usb = (x: number, y: number) => Math.hypot(Math.max(Math.abs(x) - 3.15, 0), y + 3.6) - 1.9
const JACK = [0, -9.4] as const, SCREW = [[62, 30], [-62, 30], [40, -14], [-40, -14]] as const

export interface PadModel extends Teardown {
  set: PartSet; apply(s: PadState, dt: number): void; setLight(c: THREE.Color, i: number): void; hits: THREE.Mesh[]; shake: number; dispose(): void
  /** 握着它的双手（沉浸式第一人称时才建立） */
  hold?: import('./hands').Hands | null
}
type Shells = ReturnType<typeof shells>
let geoCache: Shells | null = null
/** 外壳网格预先离线算好（npm run bake -- models），启动时直接读取；文件缺失时现场计算，结果相同 */
export async function loadPad(url: string) { if (geoCache) return; try { const r = await fetch(url); if (r.ok) geoCache = unpack(await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()) as unknown as Shells } catch { /* 现场计算 */ } }
export const padShells = () => pack(shells() as any)
export function shells() {
  const net = mesh(body, [-94, -36, -44], [94, 20, 76], 1.35), top = (y: number, z: number) => y - seam(z)
  const front = shell(net, (x, y, z) => {
    let r = Math.min(top(y, z) - G, -deckR(x, y, z) - G)
    if (y > 0) { r = Math.min(r, Math.max(touchD(x, z) - 2.6, 5.3 - y), pet4(x, z) - 0.38, Math.hypot(Math.abs(x) - 37.6, Math.max(Math.abs(z + 28.6) - 3.2, 0)) - 2.45); for (const [a, b] of SPOT) r = Math.min(r, hole(x, z, FB[0] + a, FB[1] + b, 5.7)) }
    if (z < -20) r = Math.min(r, box2(Math.abs(x) - 60, z + 52, 18.9, 20.2, 2.4)); if (z < -34) r = Math.min(r, usb(x, y))
    return r
  }, { b: 0.42, thick: 2, k: K })
  const deck = shell(net, (x, y, z) => { let r = Math.min(top(y, z) - G, deckR(x, y, z) - G); if (y > 0) { for (const [a, , b] of STICK) r = Math.min(r, hole(x, z, a, b, 13.5)); r = Math.min(r, hole(x, z, 0, 8.5, 5.25), Math.hypot(Math.max(Math.abs(x) - 4.4, 0), z - 19.6) - 1.75) } return r }, { b: 0.42, thick: 2, k: K })
  const back = shell(net, (x, y, z) => {
    let r = -top(y, z) - G; if (z < -20) r = Math.min(r, Math.max(box2(Math.abs(x) - 60, z + 52, 19.4, 21, 3), -(y + 11.8))); if (z < -34) r = Math.min(r, usb(x, y))
    if (y < -6) for (const [a, b] of SCREW) r = Math.min(r, hole(x, z, a, b, 2.9)); if (z > 10 && Math.abs(x) < 20) r = Math.min(r, Math.hypot(x - JACK[0], y - JACK[1]) - 2.75); return r
  }, { b: 0.42, thick: 2, k: K })
  const ip = new Float32Array(net.p.length); for (let i = 0; i < ip.length; i++) ip[i] = net.p[i] - net.n[i] * 2.05
  const inner = clip({ p: ip, n: net.n, i: net.i }, (x, y, z) => Math.min(hole(x, z, STICK[0][0], STICK[0][2], 13.6), hole(x, z, STICK[1][0], STICK[1][2], 13.6), y > 0 ? 99 : Math.min(...SCREW.map(([a, b]) => hole(x, z, a, b, 3)))), 0, K)
  // 触摸板：略高于外壳的薄板；灯带：触摸板外缘的导光条，沉在缝里
  const touch = shell(net, (x, y, z) => Math.min(-touchD(x, z) - 0.1, y - 5.6), { b: 0.55, thick: 1.6, k: K, push: () => -0.22 })
  const light = shell(net, (x, y, z) => { const d = touchD(x, z); return Math.min(d - 0.45, 2.3 - d, y - 5.6, z + 40.2, -6.6 - z) }, { b: 0.55, thick: 1.4, k: K, push: () => 0.3 })
  // 肩键：顺着机身曲面延伸出去的一片；扳机：前凸、末端外翻的弧面
  const f1: Sdf = (x, y, z) => { const e = (Math.hypot((y + 2.4) / 13.6, (z + 28) / 17.8) - 1) * 14; return smax(smax(smax(e, smax(box2(x - 53.8, z + 36, 12.5, 11, 5), Math.hypot(x - 46.5, z + 27) - 20.4, 3), 3.2), -(y + 1), 1.8), z + 32.4, 1) }
  const TY = [-26, -23, -19, -14, -9, -5, -1], tz = spline(TY, [-53.6, -51.4, -50.1, -49.4, -47.4, -43.4, -36.5]), tt = spline(TY, [1.6, 2.1, 2.6, 3.1, 3.5, 3.7, 3.4])
  const f2: Sdf = (x, y, z) => { const v = Math.min(-1, Math.max(-26, y)), s = (tz(Math.min(-1, v + 0.3)) - tz(Math.max(-26, v - 0.3))) / (Math.min(-1, v + 0.3) - Math.max(-26, v - 0.3)); return smax(smax(smax(Math.abs(z - tz(v)) / Math.hypot(1, s) - tt(v), Math.max(y + 1.6, -y - 25), 2.4), Math.abs(x - 53.4) - (12.2 - 0.06 * Math.max(0, -y - 8)), 4.6), Math.hypot(x - 47, z + 26) - 28, 4) }
  const whole = (f: Sdf, a: number[], b: number[], s: number) => shell(mesh(f, a, b, s), () => 99, { b: 0.1, thick: 0, k: K }).outer
  const bump = whole(f1, [36, -4, -50], [72, 14, -28], 0.8), trig = whole(f2, [36, -30, -62], [72, 3, -28], 0.8)
  const dp = whole((x, y, z) => smax(smax(petal(-z, x), y - (3.1 + 0.05 * (-z - 8) + 0.012 * x * x), 1.5), -y - 3, 1), [-6, -4.5, -14.5], [6, 5.5, -1], 0.5)
  return { front, deck, back, inner, touch: touch.outer, light: light.outer, bump, trig, dp, tris: net.i.length / 3 }
}
/** 摇杆：中段收腰、顶面凹陷、外圈滚花。滚花与橡胶颗粒写在沿轮廓展开的法线贴图里 */
const stickGeo = () => T.once('padstick', () => {
  const pr = [[11.3, 0.2], [10.95, 2.4], [9.9, 4.7], [7.9, 6.9], [5.9, 8.6], [4.8, 10.4], [4.7, 12.2], [5.5, 13.5], [7.4, 14.4], [9.1, 14.95], [9.85, 15.6], [10, 16.5], [10, 18.2], [9.8, 18.95], [9.3, 19.45], [8.6, 19.6], [8, 19.45], [7.4, 19], [6.2, 18.5], [4, 18.12], [2, 18], [0.02, 17.96]].map(([r, h]) => new THREE.Vector2(r, h)), n = 72, c = new THREE.SplineCurve(pr), p = c.getSpacedPoints(n - 1)
  const g = new THREE.LatheGeometry(p, 96), W = 2048, H = 512, [cv, x] = T.canvas(W, H), im = x.createImageData(W, H), rnd = (() => { let s = 9; return () => (s = (s * 16807) % 2147483647) / 2147483647 })()
  for (let j = 0; j < H; j++) { const q = p[Math.min(n - 1, Math.round((1 - j / (H - 1)) * (n - 1)))], side = Math.max(0, 1 - Math.abs(q.y - 17.15) / 1.5) * (q.x > 9.6 ? 1 : 0), ring = Math.max(0, 1 - Math.abs(q.x - 8.75) / 0.85) * (q.y > 18.9 ? 1 : 0), a = Math.min(1, side * 4) + Math.min(1, ring * 3) * 0.7; for (let i = 0; i < W; i++) { const u = (i / W) * Math.PI * 2, k = Math.sin(u * 84 + j * 0.16), l = Math.sin(u * 84 - j * 0.16), h = 128 + a * 62 * (k * l) + (rnd() - 0.5) * 34; im.data.set([h, h, h, 255], (j * W + i) * 4) } }
  x.putImageData(im, 0, 0); return { g: g.scale(K, K, K), n: T.tex(T.normalFrom(cv, 2.2), false, true) }
})
/** 后壳防滑纹：原创的细小菱形、圆环与 S 形浮雕，约 1.4 毫米一颗 */
const gripTex = () => T.once('padgrip', () => { const N = 1024, [c, g] = T.canvas(N, N); g.fillStyle = '#404040'; g.fillRect(0, 0, N, N); g.strokeStyle = '#d8d8d8'; g.fillStyle = '#d8d8d8'; g.lineWidth = 11; const q = 8, s = N / q; for (let j = 0; j < q; j++) for (let i = 0; i < q; i++) { g.save(); g.translate((i + (j % 2 ? 0.75 : 0.25)) * s, (j + 0.5) * s); g.beginPath(); const k = (i * 5 + j * 3) % 4; if (k === 0) { g.moveTo(0, -30); g.lineTo(27, 0); g.lineTo(0, 30); g.lineTo(-27, 0); g.closePath(); g.stroke() } else if (k === 1) { g.arc(0, 0, 25, 0, 7); g.stroke() } else if (k === 2) { g.arc(0, -13, 14, 0, Math.PI * 1.45, true); g.stroke(); g.beginPath(); g.arc(0, 13, 14, Math.PI, Math.PI * 0.45, true); g.stroke() } else { g.moveTo(-26, 0); g.lineTo(26, 0); g.moveTo(0, -26); g.lineTo(0, 26); g.stroke() } g.restore() } return T.tex(T.normalFrom(T.blurred(c, 3), 3), false, true) })

export function buildPad(): PadModel {
  const t0 = performance.now(), S = (geoCache ??= shells()); if (performance.now() - t0 > 5) console.debug(`手柄外壳网格 ${S.tris} 面，用时 ${Math.round(performance.now() - t0)}ms`)
  const root = new THREE.Group(), s = new PartSet(root, PAD_PARTS), M = common(), grain = T.satinNormal()
  const white = micro(std({ color: '#e4e4e2', roughness: 0.5 }), grain, 1.9, 0.16), whiteB = micro(std({ color: '#e4e4e2', roughness: 0.55 }), gripTex(), 8.6, 0.55), black = micro(std({ color: '#121315', roughness: 0.47 }), grain, 1.9, 0.18), blackT = micro(std({ color: '#141517', roughness: 0.42 }), grain, 1.5, 0.3), touchM = micro(std({ color: '#e2e2e1', roughness: 0.42 }), gripTex(), 13, 0.18)
  const grey = micro(std({ color: '#cfd1d2', roughness: 0.42 }), grain, 1.9, 0.14), ringM = phys({ color: '#08090a', roughness: 0.16, clearcoat: 0.6, clearcoatRoughness: 0.08 }), pit = std({ color: '#060607', roughness: 0.92 })
  const lightM = lightGuide(glow('#2f7dff', 1)), innerM = std({ color: '#c9cac9', roughness: 0.7 }), innerB = std({ color: '#0d0e10', roughness: 0.8 }), inners: THREE.Mesh[] = []
  const mk = (id: string, geo: THREE.BufferGeometry, m: THREE.Material, parent?: THREE.Object3D) => { const x = new THREE.Mesh(geo, m); x.castShadow = x.receiveShadow = true; (parent ?? s.g(id)).add(x); return x }
  const mm = (g: THREE.BufferGeometry) => g.scale(K, K, K), lathe = (p: number[][], n = 48) => mm(new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), n))
  for (const [id, a, m, i] of [['front', S.front, white, innerM], ['deck', S.deck, black, innerB], ['back', S.back, whiteB, innerM]] as const) { s.add(id, a.outer, m); const x = s.add(id, a.inner!, i, { cast: false }); x.visible = false; inners.push(x) }
  s.add('light', S.light, lightM, { cast: false })
  // 内胆：外壳接缝后的深色衬底，装配状态下可见，拆解时隐藏
  const liner = new THREE.Mesh(S.inner, std({ color: '#060708', roughness: 0.95 })); root.add(liner)
  // 螺丝：沉在带圆角的孔里
  for (const [x, z] of SCREW) { const y = topY(x, z, -40, 1); mk('back', lathe([[2.95, 1.5], [2.95, 6.5], [0.01, 6.5]], 28).translate(x * K, y * K, z * K), innerM).material = std({ color: '#8d8f90', roughness: 0.6, side: THREE.DoubleSide }); mk('back', mm(merge([new THREE.CylinderGeometry(2.2, 2.2, 1, 24).translate(x, y + 5.6, z)])), M.steelDark); mk('back', mm(merge([box(2.2, 0.12, 0.5, x, y + 5.05, z), box(0.5, 0.12, 2.2, x, y + 5.05, z)])), M.void_) }
  mk('back', mm(new THREE.PlaneGeometry(34, 13).rotateX(Math.PI / 2).translate(0, topY(0, 2, -40, 1) - 0.06, 2)), new THREE.MeshBasicMaterial({ transparent: true, map: T.label('padl', 512, 196, (g) => { g.fillStyle = '#9a9ca0'; g.font = '600 30px "Barlow Condensed",Arial'; g.fillText('SAN WIRELESS CONTROLLER  MODEL SGR-C1', 6, 60); g.font = '22px Consolas,monospace'; g.fillText('3.65V  800mA   学习作品  非官方产品', 6, 104) }) })).castShadow = false

  /* —— 触摸板 —— */
  const touch = new THREE.Group(); s.g('touch').add(touch); mk('touch', S.touch, touchM, touch)
  /* —— 功能键：亚克力键帽，字符印在键帽底面，透过 1.49 折射率看到 —— */
  const face: Partial<Record<BtnName, THREE.Object3D>> = {}, FY = topY(FB[0], FB[1]) + 0.2
  const sym: Record<string, (g: CanvasRenderingContext2D) => void> = { a: (g) => { g.moveTo(36, 36); g.lineTo(92, 92); g.moveTo(92, 36); g.lineTo(36, 92) }, b: (g) => g.arc(64, 64, 32, 0, 7), x: (g) => g.rect(35, 35, 58, 58), y: (g) => { g.moveTo(64, 27); g.lineTo(101, 90); g.lineTo(27, 90); g.closePath() } }
  const capG = lathe([[5.36, -2.6], [5.36, 1.05], [5.28, 1.42], [5.05, 1.72], [4.7, 1.92], [4.1, 2.1], [3.2, 2.26], [2, 2.38], [1, 2.43], [0.01, 2.44]], 64)
  for (const [n, a, b] of [['y', 0, -9.6], ['b', 9.6, 0], ['a', 0, 9.6], ['x', -9.6, 0]] as const) {
    const o = new THREE.Group(); o.position.set((FB[0] + a) * K, FY * K, (FB[1] + b) * K); s.g('face').add(o); face[n] = o
    mk('face', capG, acrylic({ base: '#e3e5e8', ink: '#6d7580', depth: -0.4 * K, r: 5.2 * K, half: 4.3 * K, map: T.label('sym' + n, 256, 256, (g) => { g.scale(2, 2); g.strokeStyle = '#fff'; g.lineWidth = 7.5; g.lineCap = g.lineJoin = 'round'; g.beginPath(); sym[n](g); g.stroke() }) }), o)
  }
  /* —— 方向键：四瓣独立的亚克力键，箭头印在底面 —— */
  const DY = topY(DP[0], DP[1]) - 1, arrow = T.label('padarrow', 256, 256, (g) => { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(128, 62); g.lineTo(176, 150); g.quadraticCurveTo(178, 162, 164, 162); g.lineTo(92, 162); g.quadraticCurveTo(78, 162, 80, 150); g.closePath(); g.fill() }), dpM = acrylic({ base: '#e3e5e8', ink: '#6d7580', depth: 1.5 * K, r: 0, half: 5.2 * K, map: arrow, center: [0, -9.2 * K], ext: [4.4 * K, 4 * K] })
  for (const [n, a] of [['up', 0], ['left', Math.PI / 2], ['down', Math.PI], ['right', -Math.PI / 2]] as const) { const o = new THREE.Group(); o.position.set(DP[0] * K, DY * K, DP[1] * K); o.rotation.y = a; s.g('dpad').add(o); const i = new THREE.Group(); o.add(i); mk('dpad', S.dp, dpM, i); face[n] = i }
  /* —— 创建 / 选项 / 主页 / 静音 —— */
  const pill = (r: number, l: number, h: number) => new THREE.CapsuleGeometry(r, l, 12, 28).rotateX(Math.PI / 2).scale(1, h / r, 1), CY = topY(37.6, -28.6), PY = topY(0, 8.5), MY = topY(0, 19.6)
  for (const [n, x] of [['create', -37.6], ['options', 37.6]] as const) { const o = new THREE.Group(); o.position.set(x * K, (CY - 0.2) * K, -0.286); s.g('menu').add(o); mk('menu', mm(pill(2.2, 6.2, 1.7)), grey, o); face[n] = o; mk('menu', mm(new THREE.PlaneGeometry(4.4, 4.4).rotateX(-Math.PI / 2).translate(x + (x > 0 ? 0.4 : -0.4), topY(x, -36.4) + 0.05, -36.2)), new THREE.MeshBasicMaterial({ transparent: true, polygonOffset: true, polygonOffsetFactor: -2, map: T.label('ico' + n, 96, 96, (g) => { g.strokeStyle = '#8b9096'; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); if (x > 0) for (const y of [30, 48, 66]) { g.moveTo(26, y); g.lineTo(70, y) } else { for (const [a, b, c, d] of [[48, 58, 48, 26], [30, 60, 20, 36], [66, 60, 76, 36]]) { g.moveTo(a, b); g.lineTo(c, d) } } g.stroke() }) })).castShadow = false }
  { const o = new THREE.Group(); o.position.set(0, PY * K, 0.085); s.g('menu').add(o); mk('menu', lathe([[4.95, -2.5], [4.95, 0.35], [4.86, 0.62], [4.6, 0.82], [4.2, 0.88], [3, 0.72], [1.5, 0.62], [0.01, 0.58]], 56), blackT, o); const m = new THREE.Mesh(mm(new THREE.PlaneGeometry(6.2, 6.2).rotateX(-Math.PI / 2).translate(0, 0.9, 0)), new THREE.MeshPhysicalMaterial({ transparent: true, color: '#c9ccd0', roughness: 0.25, metalness: 0.6, polygonOffset: true, polygonOffsetFactor: -1, map: T.label('mark', 128, 128, () => {}) })); o.add(m); face.ps = o }
  mk('menu', mm(new THREE.CapsuleGeometry(1.55, 8.6, 10, 24).rotateZ(Math.PI / 2).scale(1, 0.62, 1).translate(0, MY - 0.3, 19.6)), blackT); mk('menu', mm(box(3.4, 0.1, 0.34, 0, MY + 0.66, 19.6)), std({ color: '#3a3d42', roughness: 0.4 })).castShadow = false
  // 扬声器开孔与麦克风孔：带倒角的深孔
  const sp: { p: [number, number, number]; s?: [number, number, number] }[] = []; for (const [j, z] of [-3.6, -1.7, 0.2].entries()) for (let i = -4; i <= 4; i++) { const x = i * 1.9 + (j % 2 ? 0.95 : 0); if (Math.abs(x) < 8.2) sp.push({ p: [x * K, (topY(x, z) + 0.015) * K, z * K] }) } for (const [x, z, k] of [[-9.6, 19.6, 0.62], [9.6, 19.6, 0.62], [0, 25.4, 0.7]]) sp.push({ p: [x * K, (topY(x, z) + 0.015) * K, z * K], s: [k, 1, k] })
  s.many('deck', lathe([[0.92, 0], [0.74, 0.03], [0.6, 0.012], [0.01, 0.01]], 20), std({ color: '#020202', roughness: 1 }), sp); s.many('deck', mm(new THREE.TorusGeometry(0.72, 0.09, 6, 22).rotateX(Math.PI / 2)), std({ color: '#26282b', roughness: 0.35 }), sp)
  /* —— 摇杆 —— */
  const SG = stickGeo(), rubber = phys({ color: '#17181a', roughness: 0.78, sheen: 0.35, sheenRoughness: 0.6, sheenColor: new THREE.Color('#5c6066'), normalMap: SG.n, normalScale: new THREE.Vector2(1, 1) })
  const sticks = STICK.map(([x, , z]) => {
    const base = new THREE.Group(), y = topY(x, z); base.position.set(x * K, y * K, z * K); s.g('sticks').add(base)
    mk('sticks', lathe([[13.42, -1], [13.42, 0.5], [13.3, 0.86], [12.95, 1.08], [12.5, 1.1], [12.1, 0.92], [11.85, 0.5], [11.8, -2.5]], 72), ringM, base)
    mk('sticks', lathe([[11.85, -0.4], [11.7, -2.6], [8, -6], [0.01, -7]], 40), Object.assign(pit.clone(), { side: THREE.DoubleSide }), base)
    mk('sticks', mm(merge([box(17, 9, 17, 0, -12.4, 0), box(5, 7, 12, 10.6, -12.4, 0), box(12, 7, 5, 0, -12.4, 10.6)])), M.steelDark, base); mk('sticks', mm(merge([box(5.4, 5, 10, 13.6, -12.4, 0), box(10, 5, 5.4, 0, -12.4, 13.6)])), std({ color: '#2f6f4a', roughness: 0.6 }), base)
    const tilt = new THREE.Group(); tilt.position.y = -0.1; base.add(tilt); mk('sticks', SG.g, rubber, tilt); return { base, tilt }
  })
  /* —— 肩键与扳机 —— */
  const trig: Record<string, THREE.Group> = {}
  for (const sd of [-1, 1]) {
    const L1 = new THREE.Group(), L2 = new THREE.Group(); s.g('trig').add(L1, L2)
    const a = mk('trig', S.bump, grey, L1), b = mk('trig', S.trig, blackT, L2); if (sd < 0) { a.scale.x = -1; b.scale.x = -1 }
    // 扳机绕靠近机身的轴转动
    L2.position.set(0, -0.02, -0.31); b.position.set(0, 0.02, 0.31); trig[sd < 0 ? 'l1' : 'r1'] = L1; trig[sd < 0 ? 'l2' : 'r2'] = L2
    mk('trig', mm(merge([box(23, 11, 4, sd * 53.8, -7, -31), cyl(2, 25, 16).rotateZ(Math.PI / 2).translate(sd * 53.8, -4, -33)])), M.blackMatte); mk('trig', mm(new THREE.TorusGeometry(3.4, 0.6, 6, 24).rotateY(Math.PI / 2).translate(sd * 41, -4, -33)), M.steel)
  }
  /* —— USB-C、耳机孔与充电触点 —— */
  const ring2 = (w: number, r: number, t: number, d: number) => { const o = new THREE.Shape(), h = new THREE.Path(), arc = (p: THREE.Path, q: number) => { p.absarc(w, 0, q, -Math.PI / 2, Math.PI / 2, false); p.absarc(-w, 0, q, Math.PI / 2, Math.PI * 1.5, false); p.closePath() }; arc(o, r); arc(h, r - t); o.holes.push(h); return new THREE.ExtrudeGeometry(o, { depth: d, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelOffset: -0.08, bevelSegments: 2, curveSegments: 18 }) }
  mk('usbc', mm(ring2(3.15, 1.6, 0.32, 6).translate(0, -3.6, -40.2)), M.alu); mk('usbc', mm(box(6.2, 0.7, 5, 0, -3.6, -37)), M.black); mk('usbc', mm(merge(Array.from({ length: 8 }, (_, i) => box(0.36, 0.05, 3.4, -2.45 + i * 0.7, -3.23, -37.6)))), M.gold); mk('usbc', mm(box(8.6, 3.2, 0.3, 0, -3.6, -34)), M.void_)
  { let jz = 34; for (let i = 0; i < 40; i++) jz -= body(JACK[0], JACK[1], jz) * 0.9; mk('usbc', mm(ring2(0.001, 2.6, 0.5, 3).translate(JACK[0], JACK[1], jz - 3.7)), M.steel); mk('usbc', mm(new THREE.CylinderGeometry(2.08, 2.08, 0.3, 28).rotateX(Math.PI / 2).translate(JACK[0], JACK[1], jz - 1.6)), M.void_); for (const x of [-7.6, 7.6]) { let z = 34; for (let i = 0; i < 40; i++) z -= body(x, JACK[1], z) * 0.9; mk('usbc', mm(slab({ w: 3.6, d: 1.7, r: 0.8, y0: -0.4, y1: 0.12, rt: 0.1 }).rotateX(Math.PI / 2).translate(x, JACK[1], z)), M.alu) } }
  /* —— 内部 —— */
  const bs = roundedShape(92, 44, 6, 0, 10); for (const [x] of STICK) { const p = new THREE.Path(); p.absarc(x, -11.5, 11, 0, 7, true); bs.holes.push(p) }
  mk('pcb', mm(new THREE.ExtrudeGeometry(bs, { depth: 1.6, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, 2, 0)), std({ color: '#12391f', roughness: 0.5, metalness: 0.1 }))
  const chips: any[] = [], rr = (n: number) => Math.abs(Math.sin(n * 127.1) * 43758.5) % 1
  for (let i = 0; i < 120; i++) chips.push({ p: [(-42 + rr(i) * 84) * K, 0.04, (-30 + rr(i + 200) * 22) * K], s: [0.6 + rr(i + 9), 1, 0.6 + rr(i + 31)] })
  s.many('pcb', mm(box(1.6, 0.9, 1)), M.cap, chips); mk('pcb', mm(merge([box(11, 1.6, 11, 0, 4.4, -14), box(7, 1.4, 7, -18, 4.3, -20), box(6, 1.4, 8, 20, 4.3, -19)])), M.chip); mk('pcb', mm(merge([box(14, 0.8, 9, 34, 4, -24), box(18, 1.8, 3, 0, 4.4, -29)])), M.steel)
  mk('battery', mm(slab({ w: 62, d: 34, r: 4, y0: -12, y1: -2.6, rt: 1.6, rb: 1.6 }).translate(0, 0, -8)), std({ color: '#23262c', roughness: 0.55 }))
  mk('battery', mm(new THREE.PlaneGeometry(50, 24).rotateX(-Math.PI / 2).translate(0, -2.5, -8)), std({ roughness: 0.6, map: T.label('padbat', 500, 240, (g, w, h) => { g.fillStyle = '#e6e8ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#15171b'; g.font = '700 46px "Barlow Condensed",Arial'; g.fillText('Li-ion  1560mAh', 22, 62); g.font = '24px Consolas,monospace'; g.fillText('3.65V ⎓  5.7Wh   S-BAT01', 22, 104); g.fillStyle = '#c23a2b'; g.fillRect(22, 130, 456, 6); g.fillStyle = '#15171b'; g.font = '22px "Microsoft YaHei"'; g.fillText('锂离子电池  禁止拆解 / 加热 / 短路', 22, 178) }) }))
  mk('battery', mm(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(28, -6, -20), V(33, -3, -24), V(31, 2, -26), V(27, 4, -28)]), 20, 0.8, 6)), M.red); mk('battery', mm(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(28, -6, -17), V(35, -3, -22), V(33, 2, -25), V(24, 4, -28)]), 20, 0.8, 6)), M.wire)
  for (const sd of [-1, 1]) { mk('haptic', mm(new THREE.CylinderGeometry(9, 9, 20, 40).rotateX(Math.PI / 2).rotateX(0.24).translate(sd * 66, -10, 34)), M.steel); mk('haptic', mm(new THREE.CylinderGeometry(9.3, 9.3, 5, 40).rotateX(Math.PI / 2).rotateX(0.24).translate(sd * 66, -10, 34)), M.black); mk('haptic', mm(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(sd * 63, -5, 26), V(sd * 58, 0, 16), V(sd * 50, 2, 6), V(sd * 42, 3, 0)]), 20, 0.7, 6)), sd < 0 ? M.red : M.yellow) }

  /* —— 点击区域 —— */
  const hits: THREE.Mesh[] = [], hm = new THREE.MeshBasicMaterial({ visible: false })
  const hit = (n: BtnName, g: THREE.BufferGeometry, x: number, y: number, z: number) => { const m = new THREE.Mesh(mm(g), hm); m.position.set(x * K, y * K, z * K); m.name = n; root.add(m); hits.push(m) }
  for (const [n, a, b] of [['y', 0, -9.6], ['b', 9.6, 0], ['a', 0, 9.6], ['x', -9.6, 0]] as const) hit(n, cyl(5.8, 6, 16), FB[0] + a, 15, FB[1] + b)
  for (const [n, a, b] of [['up', 0, -9], ['down', 0, 9], ['left', -9, 0], ['right', 9, 0]] as const) hit(n, box(8, 6, 8), DP[0] + a, 15, DP[1] + b)
  hit('touch', box(56, 4, 30), 0, 15.5, -24); hit('create', box(7, 6, 12), -37.6, 13, -30.5); hit('options', box(7, 6, 12), 37.6, 13, -30.5); hit('ps', cyl(6, 6, 16), 0, 14, 8.5)
  hit('l3', cyl(10.5, 22, 20), STICK[0][0], 22, STICK[0][2]); hit('r3', cyl(10.5, 22, 20), STICK[1][0], 22, STICK[1][2])
  for (const [n1, n2, x] of [['l1', 'l2', -51], ['r1', 'r2', 51]] as const) { hit(n1, box(36, 9, 14), x, 4.5, -38); hit(n2, box(32, 18, 18), x, -11, -46) }

  const cur = new Float32Array(18), ax = new Float32Array(4)
  const model: PadModel = {
    root, set: s, parts: s.parts, hits, center: V(0, 0, 0.1), radius: 1.05, spread: 2, lift: 1.2, highlight: highlighter(s.parts), shake: 0,
    setLight(c, i) { setGlow(lightM, c, i) },
    apply(st, dt) {
      for (let i = 0; i < 18; i++) cur[i] = Math.abs(cur[i] - st.b[i]) < 0.004 ? st.b[i] : damp(cur[i], st.b[i], 38, dt)
      for (let i = 0; i < 4; i++) ax[i] = Math.abs(ax[i] - st.a[i]) < 0.002 ? st.a[i] : damp(ax[i], st.a[i], 34, dt)
      const v = (n: BtnName) => cur[BTN[n]]
      for (const n of ['a', 'b', 'x', 'y'] as const) face[n]!.position.y = FY * K - v(n) * 0.015
      for (const n of ['up', 'down', 'left', 'right'] as const) { face[n]!.position.y = -v(n) * 0.012; face[n]!.rotation.x = -v(n) * 0.06 }
      for (const n of ['create', 'options'] as const) face[n]!.position.y = (CY - 0.2) * K - v(n) * 0.009
      face.ps!.position.y = PY * K - v('ps') * 0.008
      touch.rotation.x = v('touch') * 0.02; touch.position.y = -v('touch') * 0.007
      sticks.forEach((t, i) => { const x = ax[i * 2], y = ax[i * 2 + 1]; t.tilt.rotation.set(y * 0.38, 0, -x * 0.38); t.tilt.position.y = -0.1 - v(i ? 'r3' : 'l3') * 0.016 })
      trig.l1.position.y = -v('l1') * 0.012; trig.r1.position.y = -v('r1') * 0.012; trig.l1.position.z = v('l1') * 0.012; trig.r1.position.z = v('r1') * 0.012
      trig.l2.rotation.x = v('l2') * 0.36; trig.r2.rotation.x = v('r2') * 0.36
    },
    dispose() { const keep = new Set<unknown>([S.front.outer, S.front.inner, S.deck.outer, S.deck.inner, S.back.outer, S.back.inner, S.inner, S.touch, S.light, S.bump, S.trig, S.dp, SG.g]); root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !keep.has(m.geometry)) m.geometry?.dispose() }) },
  }
  ;(model as any).liner = liner; (model as any).inners = inners
  /** 每个按键对应的活动部件（供自动化测试与虚拟双手读取真实位移） */
  ;(model as any).moving = { ...face, touch, l3: sticks[0].tilt, r3: sticks[1].tilt, ...trig }
  return model
}
