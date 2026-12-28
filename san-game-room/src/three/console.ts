// 主机模型（1 单位 = 10 厘米）：流线曲面四片外壳、黑色中间机身、散热格栅、接口，以及完整的内部结构。
// 外形参考 PS5 Slim 光驱版的公开外观尺寸（358 × 216 × 96 mm），全部几何体由程序生成，不含任何官方模型、图标或字标。
import * as THREE from 'three'
import { giUniforms } from './gi'
import { box, cyl, merge, roundedShape, slab, subtract } from './geometry'
import { frameAt, outline, patchGeo, ribGeo, shellGeo, sweepGeo, type Sheet } from './shell'
import { common, glassy, glow, micro, phys, setGlow, std } from './mats'
import * as T from './tex'
import { buildInside } from './inside'
import { Jacks, extr, jackShape, type JackKind } from './ports'
import { PartSet, V, highlighter, type PartInfo, type Teardown } from './part'
import { clamp, lerp, range, rng, smooth } from '../core/util'
import type { ConsoleColor } from '../core/store'

export const CON = { H: 3.58, D: 2.16 }
const H = CON.H
export const CONSOLE_PARTS: PartInfo[] = [
  { id: 'shellLU', zh: '左上曲面外壳', en: 'Upper Left Cover', role: '亮面注塑外壳，徒手即可取下；与中框之间留出的缝隙同时是进风通道。', where: '机身左侧上半部', ex: [-4.0, 0.35, 0], win: [0, 0.3] },
  { id: 'shellLL', zh: '左下曲面外壳', en: 'Lower Left Cover', role: '细磨砂外壳，覆盖散热风扇一侧，卡扣固定，取下即可清灰。', where: '机身左侧下半部', ex: [-4.15, -0.2, 0], win: [0.04, 0.34] },
  { id: 'shellRU', zh: '右上曲面外壳', en: 'Upper Right Cover', role: '亮面注塑外壳，覆盖电源模块一侧，内侧加强筋保证大面积薄壳不变形。', where: '机身右侧上半部', ex: [5.25, 0.35, 0], win: [0.02, 0.32] },
  { id: 'shellRL', zh: '右下光驱外壳', en: 'Disc Drive Cover', role: '细磨砂外壳，表面鼓起为光驱让出空间；正面是吸入口与弹出键。', where: '机身右侧下半部', ex: [5.55, -0.2, 0], win: [0.06, 0.36] },
  { id: 'fan', zh: '散热风扇', en: 'Cooling Fan', role: '19 叶离心风扇，从两侧吸入冷空气并压向散热鳍片。', where: '主板左侧下部', ex: [-3.05, -0.2, 0], win: [0.22, 0.56] },
  { id: 'heatsink', zh: '散热鳍片与热管', en: 'Heat Sink', role: '铜底座吸收芯片热量，经 5 根热管传到 84 片铝鳍片，由气流带走。', where: '主板左侧上部，紧贴处理器', ex: [-2.45, 0.25, 0], win: [0.26, 0.62] },
  { id: 'shieldL', zh: '左侧金属屏蔽架', en: 'EMI Shield (Left)', role: '固定主板并屏蔽电磁干扰的冲压金属框架。', where: '主板左侧表面', ex: [-1.8, 0, 0], win: [0.36, 0.7] },
  { id: 'apu', zh: 'CPU / GPU 集成芯片', en: 'APU (CPU + GPU)', role: '中央处理器与图形处理器合为一颗芯片，负责全部运算与画面渲染。', where: '主板正中，散热器底座下方', ex: [-1.1, 0.05, 0], win: [0.46, 0.8] },
  { id: 'ram', zh: 'GDDR6 内存', en: 'GDDR6 Memory', role: '八颗高速内存环绕处理器排列，缩短走线以获得更高带宽。', where: '处理器四周', ex: [-0.72, 0, 0], win: [0.48, 0.82] },
  { id: 'board', zh: '主板', en: 'Mainboard', role: '连接所有元件的多层电路板，集成供电、控制与高速信号走线。', where: '机身中央', ex: [0, 0, 0], win: [0, 1] },
  { id: 'ssd', zh: 'SSD 固态存储', en: 'SSD', role: '定制控制器与闪存颗粒，让游戏资源在瞬间完成读取。', where: '主板右侧，电源下方', ex: [0.75, 0, 0], win: [0.48, 0.82] },
  { id: 'shieldR', zh: '右侧金属屏蔽架', en: 'EMI Shield (Right)', role: '主板背面的加固与屏蔽层，同时为光驱和电源提供安装点。', where: '主板右侧表面', ex: [1.5, 0, 0], win: [0.36, 0.7] },
  { id: 'psu', zh: '电源模块', en: 'Power Supply', role: '把 100–240V 交流电转换为稳定的 12V 直流供电。', where: '主板右侧上部', ex: [2.25, 0.3, 0], win: [0.26, 0.6] },
  { id: 'drive', zh: '光驱模块', en: 'Disc Drive', role: '吸入式蓝光光驱，独立模块，可整体拆卸更换。', where: '中框右侧，光驱罩内', ex: [4.2, -0.2, 0], win: [0.1, 0.46] },
  { id: 'usb', zh: 'USB-C 与按键板', en: 'USB-C Front Board', role: '前置两个 USB-C 接口、电源键与弹出键的小电路板。', where: '机身正面下部', ex: [0, 0, 1.25], win: [0.18, 0.5] },
  { id: 'hdmi', zh: 'HDMI 与背部接口', en: 'HDMI & Rear I/O', role: 'HDMI 输出、有线网络、USB-A 与电源输入。', where: '机身背面下部', ex: [0, 0, -1.25], win: [0.18, 0.5] },
  { id: 'core', zh: '黑色中间机身', en: 'Center Body', role: '高光黑色中框，承载所有内部模块，前后边缘布满散热格栅。', where: '两侧外壳之间', ex: [3.1, 0, 0], win: [0.18, 0.54] },
  { id: 'led', zh: '状态灯带', en: 'Status Light', role: '开机蓝光、运行白光、待机橙光，沿机身前缘发光。', where: '机身正面上部两侧', ex: [3.1, 0, 0.55], win: [0.2, 0.56] },
  { id: 'stand', zh: '底部支架', en: 'Stand', role: '竖放时的金属底座；横放时换成两只支脚。', where: '机身底部', ex: [0, -0.8, 0], win: [0, 0.24] },
]

/* ———— 外形曲面：四块面板各是一张曲面，非对称；尺寸取自公开规格，曲线对照产品照片拟合 ———— */
const GAP = 0.016, FRONT = 1.12, SM = 2.05
const zb = (y: number) => lerp(-1.07, -0.985, y / H), zf = (y: number) => lerp(FRONT, 1.055, y / H)
/** 上下面板之间的斜缝：后低前高 */
const slit = (z: number) => SM + 0.19 * z
const flare = (y: number, low: number, top: number) => (y < SM ? low * Math.pow((SM - y) / SM, 1.5) : top * Math.pow((y - SM) / (H - SM), 1.9))
const crown = (z: number, k: number) => k * (1 - (z / 1.12) ** 2)
/** 左侧：底部外撇、腰部收紧、顶部外展，前缘略向内收 */
const xL = (z: number, y: number) => 0.338 + flare(y, 0.056, 0.092 * lerp(0.55, 1, smooth(range(z, -1, 1)))) + crown(z, 0.026) - 0.012 * smooth(range(z, 0.92, 1.12))
/** 右上：腰部以上像鳍一样向外翘起，前上角最明显 */
const xR = (z: number, y: number) => 0.33 + flare(y, 0.02, 0.2 * lerp(0.3, 1, smooth(range(z, -1, 1.02)))) + crown(z, 0.02)
/** 右下：从斜缝处顺滑鼓起，包住光驱 */
const xD = (z: number, y: number) => { const m = slit(Math.min(z, 0.85)), t = smooth(range(y, m - 0.02, m - 0.5)), k = smooth(range(z, -1.1, -0.18)); return 0.336 + crown(Math.min(z, 0.7), 0.012) + 0.214 * t * lerp(0.36, 1, k) + 0.008 * range(y, 0.5, 0) }
/** 顶边：左侧整体略低；右侧前上角翘起成尖 */
const topL = () => H - 0.06, topR = (z: number) => H - 0.085 + 0.085 * smooth(range(z, -0.1, 1.05))
const warp = (z: number, v: number, top: (z: number) => number) => lerp(slit(z) + GAP, top(z), v), warpL = (z: number, v: number) => lerp(0, slit(z) - GAP, v)
const PW = 2.12, HU = H - SM - GAP, HL = SM - GAP, seam = { a: 0.035, b: 0.035 }
const plane = (sd: 1 | -1, up: null | ((z: number) => number), xf: (z: number, y: number) => number, c: Sheet['c']): Sheet => ({
  W: PW, H: up ? HU : HL, c, sign: sd < 0 ? 1 : -1,
  at(px, py, o) { const u = px / PW, v = py / (up ? HU : HL); let y = 1.5, z = 0; for (let k = 0; k < 3; k++) { z = lerp(zb(y), zf(y), u); y = up ? warp(z, v, up) : warpL(z, v) } return o.set(sd * xf(z, y), y, z) },
})
/** 光驱罩：侧面 → 前棱圆角 → 正面，展开成一张连续的面 */
const DA = 1.96, DR = 0.1, DF = 0.21, IN = 0.288
const SHEETS: Record<'shellLU' | 'shellLL' | 'shellRU' | 'shellRL', Sheet> = {
  shellLU: plane(-1, topL, xL, [seam, seam, { a: 1.62, b: 0.56, m: 2.75 }, { a: 0.13, b: 0.13 }]),
  shellLL: plane(-1, null, xL, [{ a: 0.1, b: 0.1 }, { a: 0.085, b: 0.085 }, seam, seam]),
  shellRU: plane(1, topR, xR, [seam, seam, { a: 0.085, b: 0.07 }, { a: 0.6, b: 0.24 }]),
  shellRL: { W: DA + DR + DF, H: HL, sign: -1, dense: [DA - 0.02, DA + DR + 0.03, 0.011], c: [{ a: 0.1, b: 0.1 }, { a: 0.05, b: 0.05 }, { a: 0.03, b: 0.03 }, seam], at(px, py, o) {
    const v = py / HL; let y = 1, z = 0
    const F = () => zf(y), X = () => xD(0.9, y), rc = () => Math.min(0.036, Math.max(0.01, (X() - IN) * 0.45))
    for (let k = 0; k < 3; k++) { z = px <= DA ? lerp(zb(y), F() - rc(), px / DA) : F(); y = warpL(z, v) }
    if (px <= DA) return o.set(xD(z, y), y, z)
    const x = X(), r = rc(), q = (px - DA) / DR
    if (q <= 1) return o.set(x - r + r * Math.cos(q * Math.PI / 2), y, F() - r + r * Math.sin(q * Math.PI / 2))
    return o.set(lerp(x - r, IN, (px - DA - DR) / DF), y, F())
  } },
}
/** 光驱罩前棱半径小：在该处加密 */
const RING_D = [...Array.from({ length: 13 }, (_, i) => 1 - i * 0.05), ...Array.from({ length: 29 }, (_, i) => 0.37 - i * 0.0125)]
const DX = 0.42, DY = 0.98

/* ———— 黑色中框：正面微凸、两侧下沉一级容纳散热格栅 ———— */
const CW = 2.06, CH = 3.42, topY = (z: number) => 3.475 - 0.1 * smooth(range(z, -0.5, 1.02))
const CORE_C: Sheet['c'] = [{ a: 0.12, b: 0.12 }, { a: 0.09, b: 0.09 }, { a: 0.56, b: 0.46, m: 2.3 }, { a: 0.2, b: 0.2 }]
const coreRim = (step: number, arc = 18, min = 0) => outline(CW, CH, CORE_C.map((k) => ({ ...k, a: Math.max(k.a, min), b: Math.max(k.b, min) })) as Sheet['c'], step, arc).map((p) => { const z = p.x - 1.03; return { z, y: lerp(0.05, topY(z), p.y / CH), nz: p.nx, ny: p.ny } })
function coreGeo() {
  const S: [number, number, number, number][] = [[-0.285, 0.155, -1, 0], [-0.285, 0.095, -1, 0], [-0.285, 0.095, 0, 1], [-0.236, 0.095, 0, 1], [-0.236, 0.095, -1, 0], [-0.236, 0.028, -1, 0]], A: typeof S = []
  for (let k = 1; k <= 5; k++) { const a = (k / 5) * 1.437; A.push([-0.208 - 0.028 * Math.cos(a), 0.028 - 0.028 * Math.sin(a), -Math.cos(a), Math.sin(a)]) }
  S.push(...A); for (let k = 1; k < 12; k++) { const x = lerp(-0.2117, 0.2117, k / 12), n = 0.647 * x, l = Math.hypot(n, 1); S.push([x, -0.014 * (1 - (x / 0.2117) ** 2), n / l, 1 / l]) }
  const mir = S.slice(0, 11).reverse().map(([x, i, nx, no]) => [-x, i, -nx, no] as [number, number, number, number]); S.push(...mir, [0.285, 0.155, 0, -1], [-0.285, 0.155, 0, -1])
  const rim = coreRim(0.045), n = rim.length, pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = []
  let j0 = 0; for (const [x, i, nx, no] of S) { rim.forEach((p, k) => { pos.push(x, p.y - p.ny * i, p.z - p.nz * i); nor.push(nx, p.ny * no, p.nz * no); uv.push(k / n * 10 + (j0 > S.length - 3 || j0 < 1 ? 100 : 0), x) }); j0++ }
  for (let j = 0; j < S.length; j++) for (let k = 0; k < n; k++) { const A2 = j * n + k, B = j * n + ((k + 1) % n), j2 = (j + 1) % S.length, C = j2 * n + k, D = j2 * n + ((k + 1) % n); idx.push(A2, C, B, B, C, D) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g
}
/** 让正面零件贴着略微后倾的前缘 */
const lean = (g: THREE.BufferGeometry, front = zf) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + front(p.getY(i))); return g }
/** 环形边框：外轮廓减内轮廓，沿 z 挤出 */
const bezel = (w: number, h: number, t: number, z0: number, z1: number, b = 0.002) => { const s = roundedShape(w, h, w / 2 - 0.0005); s.holes.push(roundedShape(w - t * 2, h - t * 2, w / 2 - t - 0.0005) as THREE.Path); const g = new THREE.ExtrudeGeometry(s, { depth: z1 - z0 - b * 2, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 16 }); return g.translate(0, 0, z0 + b) }
const pill = (w: number, h: number, z0: number, z1: number, b = 0.004) => { const g = new THREE.ExtrudeGeometry(roundedShape(w, h, w / 2 - 0.0005), { depth: z1 - z0 - b * 2, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 4, curveSegments: 18 }); return g.translate(0, 0, z0 + b) }

/** 在 z-y 平面画形状、沿 x 方向挤出 */
export function side(shape: THREE.Shape, x0: number, x1: number, bevel = 0, seg = 10) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: x1 - x0 - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: seg })
  g.translate(0, 0, bevel); g.rotateY(Math.PI / 2); g.translate(x0, 0, 0)
  return g
}
/** 朝 -X 的一面水平翻转贴图，避免丝印镜像 */
const unmirror = (g: THREE.BufferGeometry) => { const n = g.attributes.normal, u = g.attributes.uv; for (let i = 0; i < u.count; i++) if (n.getX(i) < -0.5) u.setX(i, 0.37 - u.getX(i)); return g }
const rz = (z0: number, z1: number, y0: number, y1: number, r: number | [number, number, number, number] = 0) => roundedShape(z1 - z0, y1 - y0, r, -(z0 + z1) / 2, (y0 + y1) / 2)
const circle = (z: number, y: number, r: number) => { const p = new THREE.Path(); p.absarc(-z, y, r, 0, Math.PI * 2, true); return p }

export interface ConsoleModel extends Teardown {
  body: THREE.Group; set: PartSet; slot: THREE.Object3D; fan: THREE.Object3D; liner: THREE.Mesh; hits: THREE.Mesh[]
  setColor(c: ConsoleColor): void; setLed(c: THREE.Color, i: number): void; setPose(k: number): void; standM: THREE.MeshPhysicalMaterial; buttons: Record<'power' | 'eject', THREE.Mesh>; roll(a: number): void; dispose(): void
}
export function buildConsole(): ConsoleModel {
  const root = new THREE.Group(), body = new THREE.Group()
  root.add(body)
  const s = new PartSet(body, CONSOLE_PARTS), M = common(), r = rng(12)
  const shellClear = glassy({ color: '#dff1ff', roughness: 0.06, base: 0.05, edge: 0.55 }), coreClear = glassy({ color: '#6b7f95', roughness: 0.06, base: 0.12, edge: 0.62 })
  const N2 = (x: number) => new THREE.Vector2(x, x)
  // 上半：高光工程塑料（极轻微橘皮纹）；下半：细磨砂（微法线 + 粗糙度起伏）；中框：钢琴烤漆
  const gloss = phys({ color: '#f2f2f0', metalness: 0, roughness: 0.22, clearcoat: 0.45, clearcoatRoughness: 0.1, normalMap: T.peelNormal(), normalScale: N2(0.022), roughnessMap: T.smudge(), clearcoatNormalMap: T.peelNormal(), clearcoatNormalScale: N2(0.02) })
  const satin = micro(phys({ color: '#eaeae8', metalness: 0, roughness: 0.54, clearcoat: 0.04, clearcoatRoughness: 0.45 }), T.satinNormal(), 1.9, 0.2, 0.16)
  const inside = std({ color: '#d9d9d7', roughness: 0.7 })
  const core = phys({ color: '#101114', metalness: 0, roughness: 0.16, clearcoat: 0.85, clearcoatRoughness: 0.12 }), coreIn = std({ color: '#0b0c0d', roughness: 0.9 }), grille = std({ color: '#0c0d0f', roughness: 0.6, side: THREE.DoubleSide })
  // 开孔内壁不做烤漆：哑光深色，避免腔体内出现反光
  core.onBeforeCompile = (q) => { giUniforms(q); q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying float vIn;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vIn=step(50.0,uv.x);'); q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vIn;').replace('#include <color_fragment>', '#include <color_fragment>\n if(vIn>0.02) diffuseColor.rgb*=0.35;').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n if(vIn>0.02){ material.roughness=0.95; material.clearcoat=0.0; material.specularColor*=0.15; }') }; core.customProgramCacheKey = () => 'core'
  const ledM = glow('#3b8cff', 0), seamM = new THREE.MeshBasicMaterial({ color: '#000', toneMapped: false, side: THREE.DoubleSide, map: T.once('ledg2', () => { const [c, g] = T.canvas(256, 4), k = g.createLinearGradient(0, 0, 256, 0); k.addColorStop(0, '#000'); k.addColorStop(0.5, '#000'); k.addColorStop(0.8, '#3a3a3a'); k.addColorStop(1, '#fff'); g.fillStyle = k; g.fillRect(0, 0, 256, 4); return T.tex(c) }) })

  /* —— 四块面板：外表面、圆角棱、翻边、内表面一体；内侧有加强筋、卡扣与模具刻字 —— */
  const shells: THREE.Mesh[] = []
  for (const [id, up] of [['shellLU', true], ['shellLL', false], ['shellRU', true], ['shellRL', false]] as const) {
    const S = SHEETS[id], drv = id === 'shellRL'
    let g = shellGeo(S, drv ? { rings: RING_D, step: 0.028, wallAt: (nx) => 0.135 * smooth(range(nx, 0.6, 0.98)) } : {})
    if (drv) g = subtract(g, [new THREE.BoxGeometry(0.01, 0.01, 0.01).translate(0, -9, 0), (() => { const c = new THREE.ExtrudeGeometry(roundedShape(0.042, 1.262, 0.0205), { depth: 0.2, bevelEnabled: false, curveSegments: 12 }); return c.translate(DX, DY, 0.98) })(), (() => { const c = new THREE.ExtrudeGeometry(roundedShape(0.058, 0.138, 0.0205), { depth: 0.2, bevelEnabled: false, curveSegments: 10 }); return c.translate(DX, 0.255, 0.98) })()])
    shells.push(s.add(id, g, up ? gloss : satin, { name: 'shell' }))
    const ribs: THREE.BufferGeometry[] = [], TH = 0.02, xm = drv ? DA - 0.16 : PW - 0.14
    const inIn = (x: number, y: number) => { // 与四角保持距离
      const m = 0.09, [bl, br, tr, tl] = S.c, t = (k: { a: number; b: number }, dx: number, dy: number) => !(dx < k.a + m && dy < k.b + m && ((k.a - dx) / k.a) ** 2 + ((k.b - dy) / k.b) ** 2 > 0.72)
      if (up && (y > S.H * 0.52 || x > PW * 0.74)) return false
      return x > m && x < xm && y > m && y < S.H - m && t(bl, x, y) && t(br, S.W - x, y) && t(tr, S.W - x, S.H - y) && t(tl, x, S.H - y)
    }
    const run = (pt: (t: number) => [number, number], n: number) => { let cur: [number, number][] = []; const end = () => { if (cur.length > 2) ribs.push(ribGeo(S, cur, TH, TH + 0.017, 0.0045)); cur = [] }; for (let i = 0; i <= n; i++) { const p = pt(i / n); inIn(...p) ? cur.push(p) : end() } end() }
    for (let i = 1; i < 8; i++) run((t) => [(i / 8) * xm, t * S.H], 40); for (let i = 1; i < 6; i++) run((t) => [t * xm, (i / 6) * S.H], 44)
    for (const [x, y] of [[0.24, 0.3], [0.24, S.H - 0.42], [xm - 0.14, 0.3], [xm - 0.5, S.H - 0.42], [xm / 2, 0.2], [xm / 2, S.H - 0.24]]) if (inIn(x, y)) { ribs.push(ribGeo(S, [[x, y - 0.06], [x, y], [x, y + 0.06]], TH, TH + 0.036, 0.012)); ribs.push(ribGeo(S, [[x + 0.03, y - 0.04], [x + 0.03, y], [x + 0.03, y + 0.04]], TH, TH + 0.026, 0.006)) }
    shells.push(s.add(id, merge(ribs), inside, { cast: false, name: 'ribs' }))
    const tx = xm * 0.42, ty = S.H * 0.46, txt = new THREE.Mesh(patchGeo(S, tx, tx + 0.62, ty, ty + 0.155, -(0.022 + 0.0006), S.sign > 0), std({ color: '#8d8d8b', roughness: 0.8, transparent: true, map: T.label('mold' + id, 512, 128, (g2) => { g2.fillStyle = '#fff'; g2.font = '600 34px "Barlow Condensed",Arial'; g2.fillText(`>PC+ABS<   SAN-P${up ? 1 : 2}${id[5]}`, 14, 50); g2.font = '500 28px "Barlow Condensed",Arial'; g2.fillText(up ? 'SLIDE  ↑  TO  RELEASE' : 'LIFT  FROM  REAR  EDGE', 14, 96) }) }))
    txt.name = 'ribs'; s.g(id).add(txt); shells.push(txt)
  }
  { // 原创 S 形标识：哑光黑嵌件，位于两侧上面板的后上角
    const map = T.label('mark', 256, 256, (g) => { g.strokeStyle = '#fff'; g.lineWidth = 24; g.lineCap = 'round'; g.beginPath(); g.moveTo(184, 78); g.bezierCurveTo(166, 40, 74, 40, 74, 92); g.bezierCurveTo(74, 142, 186, 116, 186, 168); g.bezierCurveTo(186, 220, 86, 214, 70, 176); g.stroke() })
    const m = phys({ color: '#08090a', roughness: 0.55, transparent: true, alphaMap: null, map, polygonOffset: true, polygonOffsetFactor: -1 }); m.onBeforeCompile = (q) => { giUniforms(q); q.fragmentShader = q.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.a *= texture2D(map, vMapUv).a;') }; m.customProgramCacheKey = () => 'inlay'
    for (const [id, x, y] of [['shellLU', 0.16, HU - 0.36], ['shellRU', 0.24, HU - 0.52]] as const) { const q = new THREE.Mesh(patchGeo(SHEETS[id], x, x + 0.17, y, y + 0.17, 0.0008, SHEETS[id].sign < 0), m); q.receiveShadow = true; s.g(id).add(q) }
  }

  /* —— 黑色中框：真实开孔 —— */
  const cut = (w: number, h: number, rr: number, x: number, y: number, z: number, d = 0.4) => { const g = new THREE.ExtrudeGeometry(roundedShape(w, h, rr), { depth: d, bevelEnabled: false, curveSegments: 10 }), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, 100); return g.translate(x, y, z - d / 2) }
  const topHole = new THREE.ExtrudeGeometry(roundedShape(0.36, 1.3, 0.05, 0, 0.16), { depth: 0.5, bevelEnabled: false, curveSegments: 6 }).rotateX(-Math.PI / 2).translate(0, 3.2, 0); { const u = topHole.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, 100) }
  const frame = subtract(coreGeo(), [cut(0.04, 0.1, 0.0195, 0, 1.42, 1.03), cut(0.04, 0.1, 0.0195, 0, 1.2, 1.03), cut(0.05, 0.226, 0.0245, 0, 0.42, 1.03), topHole, cut(0.36, 1.7, 0.05, 0, 2.32, -1.03), cut(0.33, 0.94, 0.03, 0, 0.72, -1.03)])
  const coreM = [s.add('core', frame, core, { name: 'core' })]
  const rimF = coreRim(0.012, 60), rimN = coreRim(0.03, 26)
  // 两侧沿整圈排布的散热叶片
  const fin: { p: [number, number, number]; r: [number, number, number] }[] = []; let acc = 0
  rimF.forEach((p, i) => { const q = rimF[(i + 1) % rimF.length]; acc += Math.hypot(q.y - p.y, q.z - p.z); if (acc < 0.03) return; acc = 0; for (const sd of [-1, 1]) fin.push({ p: [sd * 0.262, p.y - p.ny * 0.078, p.z - p.nz * 0.078], r: [Math.atan2(-p.ny, p.nz), 0, 0] }) })
  s.many('core', box(0.05, 0.009, 0.066), grille, fin, true)
  for (const sd of [-1, 1]) s.add('core', sweepGeo(rimN, sd * 0.291, 0.009, -0.13, -0.042, 0.002, true), grille)
  // 顶部纵向长叶片，随中框弧度弯曲；后部横向叶片微微下倾
  const topP = rimF.filter((p) => p.ny > 0.35 && p.z > -0.84 && p.z < 0.5)
  s.add('core', merge([...Array.from({ length: 8 }, (_, i) => sweepGeo(topP, -0.154 + i * 0.044, 0.013, -0.07, -0.0015)), ...[-0.55, -0.16, 0.2].map((z) => box(0.36, 0.02, 0.014, 0, topY(z) - 0.066, z))]), grille)
  const rear = new THREE.Shape(); rear.moveTo(-0.03, 0); rear.lineTo(0.03, -0.006); rear.lineTo(0.03, 0.006); rear.lineTo(-0.03, 0.011)
  s.many('core', new THREE.ExtrudeGeometry(rear, { depth: 0.36, bevelEnabled: false }).translate(0, 0, -0.18).rotateY(Math.PI / 2), grille, Array.from({ length: 41 }, (_, i) => ({ p: [0, 1.5 + i * 0.041, -1.0] as [number, number, number], r: [0.3, 0, 0] as [number, number, number] })), true)
  s.add('core', merge([-0.09, 0.09].map((x) => box(0.012, 1.7, 0.05, x, 2.32, -0.985))), grille)
  coreM.push(s.add('core', merge([box(0.5, 0.05, 1.7, 0, 0.225, 0), box(0.5, 0.03, 1.2, 0, 3.24, -0.2), ...[0.6, 1.9, 2.9].map((y) => box(0.03, 0.05, 1.72, -0.262, y, 0)), ...[0.3, 1.86, 3.1].map((y) => box(0.03, 0.05, 1.72, 0.262, y, 0))]), coreIn, { name: 'braces' }))
  // 合拢时挡住内部的遮光层（拆开后由真实零件取代）
  const liner = new THREE.Mesh(merge([(() => { const o = new THREE.Shape(); coreRim(0.08).forEach((p, i) => o[i ? 'lineTo' : 'moveTo'](-(p.z - p.nz * 0.175), p.y - p.ny * 0.175)); return new THREE.ExtrudeGeometry(o, { depth: 0.5, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-0.25, 0, 0) })(), box(0.18, 1.2, 1.2, 0.41, DY, 0.24)]), new THREE.MeshStandardMaterial({ color: '#050506', roughness: 1 })); liner.name = 'liner'; liner.userData.part = 'core'; body.add(liner)

  /* —— 状态灯：前缘细灯带 + 斜缝前端透出的光 —— */
  for (const sd of [-1, 1]) {
    s.add('led', sweepGeo(rimN.filter((p) => p.nz > 0.12 && p.y > 2.32), sd * 0.291, 0.005, -0.044, -0.0395, 0.0008), ledM, { cast: false, name: 'glow' })
    const xf = sd < 0 ? xL : xR, rib = (hh: number, dx: number, z0: number) => { const pos: number[] = [], uv: number[] = [], id: number[] = []; for (let i = 0; i <= 40; i++) { const z = lerp(z0, 1.075, i / 40), m = slit(z), x = sd * (xf(z, m) - dx); pos.push(x, m - hh, z, x, m + hh, z); uv.push(i / 40, 0, i / 40, 1); if (i < 40) { const a = i * 2; id.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(id); g.computeVertexNormals(); return g }
    const dark = new THREE.MeshStandardMaterial({ color: '#040405', roughness: 1, side: THREE.DoubleSide }); s.add('led', rib(0.04, 0.04, -1.0), dark, { cast: false }); s.add('led', rib(0.02, 0.036, -0.2), seamM, { cast: false, name: 'glow' })
  }

  const { fan } = buildInside(s, { side, rz, circle, rim: (inset) => coreRim(0.05, 18, inset + 0.05).map((p) => ({ z: p.z - p.nz * inset, y: p.y - p.ny * inset })) })

  /* —— 光驱模块：独立安装在中框右侧，由光驱罩包住 —— */
  const X0 = 0.236, Y0 = 0.36, Y1 = 1.58, ZB = -0.43
  s.add('drive', side(rz(ZB, 0.93, Y0, Y1, 0.05), X0 + 0.085, X0 + 0.1, 0), M.blackMatte)
  const lid = rz(ZB, 0.93, Y0, Y1, 0.05); lid.holes.push(circle(0.2, DY, 0.17)); for (const y of [0.46, 1.48]) lid.holes.push(rz(-0.3, 0.75, y - 0.03, y + 0.03, 0.03) as THREE.Path)
  s.add('drive', side(lid, X0 + 0.248, X0 + 0.26, 0.002), M.steel)
  { const bead = (z0: number, z1: number, y0: number, y1: number, r0: number) => { const o = rz(z0, z1, y0, y1, r0); o.holes.push(rz(z0 + 0.018, z1 - 0.018, y0 + 0.018, y1 - 0.018, Math.max(0.002, r0 - 0.018)) as THREE.Path); return side(o, X0 + 0.258, X0 + 0.265, 0.003) }; s.add('drive', merge([bead(-0.38, 0.87, 0.41, 1.53, 0.08), bead(-0.02, 0.42, DY - 0.22, DY + 0.22, 0.22)]), M.steel); s.many('drive', cyl(0.024, 0.012, 18), M.steelDark, [[-0.38, 0.41], [0.87, 0.41], [-0.38, 1.53], [0.87, 1.53]].map(([z, y]) => ({ p: [X0 + 0.262, y, z] as [number, number, number], r: [0, 0, Math.PI / 2] as [number, number, number] }))) }
  s.add('drive', merge([box(0.17, Y1 - Y0, 0.014, X0 + 0.176, (Y0 + Y1) / 2, ZB + 0.007), box(0.17, 0.014, 0.93 - ZB, X0 + 0.176, Y0 + 0.007, (0.93 + ZB) / 2), box(0.17, 0.014, 0.93 - ZB, X0 + 0.176, Y1 - 0.007, (0.93 + ZB) / 2), box(0.055, 1.2, 0.03, X0 + 0.115, DY, 0.93), box(0.055, 1.2, 0.03, X0 + 0.225, DY, 0.93)]), M.blackMatte)
  // 吸入滚轮、主轴、激光头滑轨
  const roller = new THREE.Group(); s.g('drive').add(roller)
  const rolls: THREE.Mesh[] = []
  for (const x of [DX - 0.032, DX + 0.032]) { const m = new THREE.Mesh(merge([cyl(0.016, 1.2, 12), ...[-0.4, -0.13, 0.13, 0.4].map((y) => cyl(0.022, 0.13, 14, 0, y, 0))]), M.rubber); m.position.set(x, DY, 0.86); roller.add(m); rolls.push(m) }
  s.add('drive', new THREE.CylinderGeometry(0.075, 0.085, 0.04, 32).rotateZ(Math.PI / 2).translate(X0 + 0.128, DY, 0.2), M.alu); s.add('drive', new THREE.CylinderGeometry(0.03, 0.03, 0.05, 24).rotateZ(Math.PI / 2).translate(X0 + 0.15, DY, 0.2), M.black)
  s.add('drive', merge([box(0.03, 0.02, 0.6, X0 + 0.118, DY - 0.14, -0.2), box(0.03, 0.02, 0.6, X0 + 0.118, DY + 0.14, -0.2)]), M.steel); s.add('drive', box(0.035, 0.24, 0.17, X0 + 0.122, DY, -0.16), M.black)
  const lens = s.add('drive', new THREE.SphereGeometry(0.026, 20, 12).translate(X0 + 0.142, DY, -0.16), phys({ color: '#5b2bd0', roughness: 0.05, metalness: 0.2, clearcoat: 1, emissive: '#2a10a0', emissiveIntensity: 0.5 })); lens.name = 'lens'
  s.add('drive', new THREE.PlaneGeometry(0.5, 0.258).rotateY(Math.PI / 2).translate(X0 + 0.2615, 1.33, 0.0), std({ roughness: 0.6, map: T.label('drv', 620, 320, (g, w, h) => { g.fillStyle = '#e4e6e8'; g.fillRect(0, 0, w, h); g.fillStyle = '#14161a'; g.font = '700 54px "Barlow Condensed",Arial'; g.fillText('BLU-RAY DISC DRIVE', 28, 70); g.font = '26px Consolas,monospace'; g.fillText('SLOT-IN  4K UHD  S-DRV01', 28, 120); g.fillStyle = '#d9a21b'; g.fillRect(28, 160, 560, 6); g.fillStyle = '#14161a'; g.font = '24px "Microsoft YaHei"'; g.fillText('1 类激光产品   请勿直视激光头', 28, 214) }) }), { cast: false })
  s.add('drive', merge([box(0.02, 0.1, 0.2, X0 + 0.076, 0.5, -0.3), box(0.03, 0.06, 0.05, X0 + 0.074, 1.45, -0.32)]), M.whiteP)

  /* —— 前置接口板 —— */
  s.add('usb', unmirror(side(rz(0.8, 0.9, 0.3, 1.54, 0.01), -0.05, -0.038, 0)), M.pcbGreen); s.add('usb', box(0.09, 1.2, 0.012, 0, 0.92, 0.905), std({ color: '#12301f', roughness: 0.6 })); s.add('usb', merge([box(0.05, 0.05, 0.04, 0, 0.68, 0.92), box(0.04, 0.09, 0.03, 0, 0.9, 0.918)]), M.whiteP)
  const zc = 1.043 // 中框正面
  for (const y of [1.42, 1.2]) { // USB-C：金属壳、凹陷腔体、中央舌片与触点
    s.add('usb', bezel(0.0395, 0.0995, 0.0042, -0.012, -0.003, 0.0012).translate(0, y, zc), M.steel); s.add('usb', bezel(0.0395, 0.0995, 0.003, -0.11, -0.012, 0.0004).translate(0, y, zc), coreIn, { cast: false })
    s.add('usb', new THREE.PlaneGeometry(0.034, 0.094).translate(0, y, zc - 0.1), M.void_, { cast: false }); s.add('usb', box(0.0075, 0.066, 0.075, 0, y, zc - 0.06), M.black)
    s.many('usb', box(0.0085, 0.0026, 0.05), M.gold, Array.from({ length: 12 }, (_, i) => ({ p: [0, y - 0.0275 + i * 0.005, zc - 0.052] as [number, number, number] })))
  }
  const btnM = (c: string, o: THREE.MeshPhysicalMaterialParameters = {}) => phys({ color: c, roughness: 0.24, clearcoat: 0.7, clearcoatRoughness: 0.14, emissive: '#ffffff', emissiveIntensity: 0, ...o })
  const pBtn = s.add('usb', pill(0.044, 0.219, -0.05, 0.004, 0.006).translate(0, 0.42, zc), btnM('#1f2023', { roughness: 0.42, clearcoat: 0.12, clearcoatRoughness: 0.3 }), { name: 'power' })
  s.add('usb', pill(0.049, 0.225, -0.06, -0.02).translate(0, 0.42, zc), M.void_, { cast: false })
  const eBtn = s.add('shellRL', lean(pill(0.05, 0.13, -0.04, 0.003, 0.006).translate(DX, 0.255, 0)), btnM('#e4e4e2', { roughness: 0.4, clearcoat: 0.1 }), { name: 'eject' })
  // 插槽：黑色内框、绒布衬里与深处的暗腔
  const slotM = phys({ color: '#141517', roughness: 0.3, clearcoat: 0.3, clearcoatRoughness: 0.2 }), felt = std({ color: '#17181a', roughness: 1 })
  s.add('shellRL', lean(bezel(0.041, 1.261, 0.0055, -0.06, -0.0025, 0.0015).translate(DX, DY, 0)), slotM, { cast: false }); s.add('shellRL', lean(merge([box(0.0045, 1.24, 0.03, DX - 0.0135, DY, -0.034), box(0.0045, 1.24, 0.03, DX + 0.0135, DY, -0.034)])), felt, { cast: false })
  // 防尘绒毛：两排细密短毛从两侧伸向中缝，长短与角度略有参差
  { const hr = rng(77), hair: { p: [number, number, number]; r: [number, number, number]; s: [number, number, number] }[] = []; for (const sd of [-1, 1]) for (let i = 0; i < 620; i++) { const y = DY - 0.615 + (i / 619) * 1.23 + (hr() - 0.5) * 0.002; hair.push({ p: [DX + sd * 0.0072, y, zf(y) - 0.02 - hr() * 0.012], r: [(hr() - 0.5) * 0.3, (hr() - 0.5) * 0.5, (hr() - 0.5) * 0.35], s: [0.85 + hr() * 0.35, 1, 1] }) } s.many('shellRL', box(0.0105, 0.0011, 0.0011), felt, hair, true) }
  s.add('shellRL', lean(box(0.028, 1.24, 0.002, DX, DY, -0.075)), M.void_, { cast: false })
  const ico = (part: string, key: string, x: number, y: number, z: number, w: number, c: string, d: (g: CanvasRenderingContext2D) => void) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w).translate(x, y, z), new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.5, map: T.label(key, 128, 128, (g) => { g.scale(2, 2); g.strokeStyle = g.fillStyle = c; g.lineWidth = 6; g.lineCap = 'round'; d(g) }) })); m.name = 'icon'; s.g(part).add(m) }
  ico('usb', 'i-pow', 0, 0.47, zc + 0.0047, 0.032, '#e2e6ec', (g) => { g.beginPath(); g.arc(32, 34, 19, -0.95, Math.PI + 0.95); g.stroke(); g.beginPath(); g.moveTo(32, 8); g.lineTo(32, 32); g.stroke() }); ico('shellRL', 'i-ej', DX, 0.255, zf(0.255) + 0.0037, 0.03, '#55585e', (g) => { g.beginPath(); g.moveTo(32, 12); g.lineTo(52, 38); g.lineTo(12, 38); g.fill(); g.fillRect(12, 46, 40, 6) })

  /* —— 背部接口 —— */
  { // 面板上按接口轮廓开孔，每个接口都有金属壳、腔壁、舌片与触点
    const BK = new THREE.Matrix4().makeRotationY(Math.PI), H = Math.PI / 2, face = roundedShape(0.33, 0.94, 0.03, 0, 0.72), J = new Jacks(), bk = (g: THREE.BufferGeometry, m: THREE.Material, o?: { cast?: boolean }) => s.add('hdmi', g.applyMatrix4(BK), m, o)
    for (const [k, u, y, a] of [['hdmi', 0.07, 0.98, H], ['usba', 0.07, 0.79, H], ['usba', 0.07, 0.6, H], ['lan', -0.075, 0.94, 0], ['c7', -0.02, 0.42, 0]] as [JackKind, number, number, number][]) { const c = Math.cos(a), n = Math.sin(a), t = k === 'c7' ? 0.015 : 0.0055; face.holes.push(new THREE.Path(jackShape(k, t).getPoints(14).map((p) => new THREE.Vector2(u + p.x * c - p.y * n, y + p.x * n + p.y * c)))); J.put(k, new THREE.Matrix4().makeRotationZ(a).setPosition(u, y, 1.0035), 0.11) }
    bk(extr(face, 0.984, 1.003, 0.002, 12), std({ color: '#151618', roughness: 0.6, normalMap: T.satinNormal(), normalScale: N2(0.3) })); J.flush(bk)
    s.add('hdmi', unmirror(side(rz(-0.98, -0.8, 0.3, 1.14, 0.01), 0.138, 0.15, 0)), M.pcbGreen); s.add('hdmi', merge([box(0.075, 0.16, 0.1, -0.07, 0.98, -0.93), box(0.075, 0.145, 0.1, -0.07, 0.79, -0.93), box(0.075, 0.145, 0.1, -0.07, 0.6, -0.93), box(0.14, 0.125, 0.1, 0.075, 0.94, -0.93)].map((g) => g.translate(0, 0, 0.06))), M.steel); s.add('hdmi', box(0.24, 0.14, 0.1, 0.02, 0.42, -0.87), M.black)
  }
  const io = new THREE.Mesh(new THREE.PlaneGeometry(0.29, 0.88).rotateY(Math.PI).translate(0, 0.72, -1.0036), std({ transparent: true, depthWrite: false, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, map: T.label('iol', 580, 1760, (g) => { g.fillStyle = '#b4b9c1'; g.font = '600 36px "Barlow Condensed",Arial'; g.textAlign = 'center'; const X = (u: number) => (u + 0.145) * 2000, Y = (y: number) => (1.16 - y) * 2000; for (const [t, u, y] of [['HDMI OUT', 0.07, 1.075], ['USB', 0.07, 0.877], ['USB', 0.07, 0.687], ['LAN', -0.075, 1.03], ['AC IN  100–240V~', -0.02, 0.5]] as [string, number, number][]) g.fillText(t, X(u), Y(y)) }) })); s.g('hdmi').add(io)

  /* —— 支架：竖放为镂空金属圆环，横放为两只透明支脚 —— */
  const standV = new THREE.Group(), standH = new THREE.Group(); s.g('stand').add(standV, standH)
  const stM = phys({ color: '#c4c6c9', metalness: 0.95, roughness: 0.25, anisotropy: 0.75, normalMap: T.brushedNormal(), normalScale: N2(0.25), roughnessMap: T.smudge() }), foot = phys({ color: '#dfe6ea', roughness: 0.08, transparent: true, opacity: 0.5, clearcoat: 1 }), m1 = (g: THREE.BufferGeometry, m: THREE.Material, p: THREE.Group) => { const x = new THREE.Mesh(g, m); x.castShadow = x.receiveShadow = true; p.add(x); return x }
  const R0 = 0.79, R1 = 0.685, y0 = -0.054, y1 = 0.004, bv = 0.007, prof: [number, number][] = [[R1 + bv, y0], [R0 - bv, y0]]
  for (const [cx, cy, a0] of [[R0 - bv, y0 + bv, -90], [R0 - bv, y1 - bv, 0], [R1 + bv, y1 - bv, 90], [R1 + bv, y0 + bv, 180]]) for (let k = 0; k <= 4; k++) { const a = ((a0 + k * 22.5) * Math.PI) / 180; prof.push([cx + bv * Math.cos(a), cy + bv * Math.sin(a)]) }
  const lathe = new THREE.LatheGeometry(prof.map(([a, b2]) => new THREE.Vector2(a, b2)), 160), lu = lathe.attributes.uv, lp = lathe.attributes.position
  for (let i = 0; i < lu.count; i++) lu.setXY(i, lu.getX(i) * 6, Math.hypot(lp.getX(i), lp.getZ(i)) * 5 + lp.getY(i) * 5)
  { const n = lp.count, tg = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const x = lp.getX(i), z = lp.getZ(i), l = Math.hypot(x, z) || 1; tg.set([z / l, 0, -x / l, 1], i * 4) } lathe.setAttribute('tangent', new THREE.BufferAttribute(tg, 4)) } // 沿圆周方向的车削拉丝
  m1(lathe, stM, standV); m1(slab({ w: 0.34, d: 1.44, r: 0.05, y0: -0.03, y1: 0.052, rt: 0.012 }), M.blackMatte, standV); m1(cyl(0.05, 0.03, 32, 0, -0.024, 0), M.steel, standV)
  m1(new THREE.TorusGeometry(0.737, 0.02, 6, 90).rotateX(Math.PI / 2).translate(0, -0.05, 0), M.rubber, standV)
  for (const [y, x] of [[0.55, 0.548], [2.95, 0.41]]) m1(slab({ w: 0.16, d: 1.2, r: 0.07, y0: x, y1: 0.62, rt: 0.02 }).rotateZ(-Math.PI / 2).translate(0, y, 0), foot, standH)
  standH.visible = false

  /* —— 光驱插槽锚点：光盘平面法线 = x 轴，沿 -z 方向吸入 —— */
  const slot = new THREE.Object3D(); slot.position.set(DX, DY, 1.1); body.add(slot)
  /* —— 点击区域 —— */
  const hitM = new THREE.MeshBasicMaterial({ visible: false }), hits: THREE.Mesh[] = []
  for (const [n, x, y, h, z] of [['power', 0, 0.42, 0.26, 1.03], ['eject', DX, 0.255, 0.16, 1.09]] as const) { const m = new THREE.Mesh(box(0.13, h, 0.1, x, y, z), hitM); m.name = n; body.add(m); hits.push(m) }

  const COL: Record<ConsoleColor, { u: string; l: string; metal?: number; ru?: number; rl?: number; cc?: number }> = { white: { u: '#f2f2f0', l: '#eaeae8' }, black: { u: '#1a1b1d', l: '#1d1e20', rl: 0.56 }, red: { u: '#8a0d1d', l: '#8a1322', metal: 0.4, ru: 0.26, rl: 0.42, cc: 0.4 }, blue: { u: '#86bfe0', l: '#83b8d8', metal: 0.12 }, clear: { u: '#fff', l: '#fff' } }
  const parts = s.parts
  const hl = highlighter(parts)
  return {
    root, body, set: s, parts, slot, liner, fan, hits, buttons: { power: pBtn, eject: eBtn }, center: V(0.06, 1.8, 0), radius: 2.1, spread: 5, lift: 0.1, highlight: hl,
    setColor(c) {
      hl(null)
      const k = COL[c], clear = c === 'clear'
      if (!clear) { gloss.color.set(k.u); satin.color.set(k.l); gloss.roughness = k.ru ?? 0.22; satin.roughness = k.rl ?? 0.52; gloss.clearcoat = k.cc ?? 0.45; gloss.metalness = satin.metalness = k.metal ?? 0; inside.color.set(k.l).multiplyScalar(0.92); (eBtn.material as THREE.MeshPhysicalMaterial).color.set(k.l).multiplyScalar(0.97) }
      liner.userData.off = clear
      shells.forEach((m) => { if (!m.userData.mat) m.userData.mat = m.material; m.material = clear ? shellClear : m.userData.mat; m.castShadow = !clear; m.visible = !(clear && m.name === 'ribs'); m.renderOrder = clear ? 6 : 0 })
      coreM[0].material = clear ? coreClear : core; coreM[0].castShadow = !clear; coreM[0].renderOrder = clear ? 5 : 0
    },
    setLed(c, i) { setGlow(ledM, c, i * 1.1); seamM.color.copy(c).multiplyScalar(i * 2.6); (pBtn.material as THREE.MeshPhysicalMaterial).emissive.copy(c); (pBtn.material as THREE.MeshPhysicalMaterial).emissiveIntensity = i * 0.007 },
    setPose(k) { const e = smooth(k); body.rotation.z = -e * Math.PI / 2; body.position.set(-1.79 * e, lerp(0.06, 0.62, e) + Math.sin(e * Math.PI) * 0.55, 0); standV.visible = k < 0.5; standH.visible = k >= 0.5 },
    roll(a) { rolls[0].rotation.y = a; rolls[1].rotation.y = -a },
    standM: stM,
    dispose() { body.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose() }) },
  }
}
