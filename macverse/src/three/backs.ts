// 零件背面与内侧的细节：螺丝、触点、线圈、排线、标签。
// 平时被机身挡住，因此只在拆解时显示（model.setDetail）。几何体按「零件 + 材质」合并，跨图层共享。
import * as THREE from 'three'
import { at, box, cyl, merge, plate, roundedShape, slab } from './geometry'
import { KB_Z } from './keys'
import * as T from './textures'
import { rng } from '../core/util'

export type BackMat = 'steel' | 'darkSteel' | 'gold' | 'copper' | 'pcb' | 'chip' | 'ceramic' | 'black' | 'dot' | 'rubber' | 'film' | 'thermal' | 'label'
export interface BackGeo { id: string; mat: BackMat; geo: THREE.BufferGeometry }
type Geo = THREE.BufferGeometry

/* ---------- 标签贴图 ---------- */
const AW = 2048, AH = 1024
const REG = {
  fan: [0, 0, 512, 320], pad: [0, 320, 512, 256], film: [0, 576, 512, 224], nand: [0, 800, 256, 192], wifi: [256, 800, 256, 224],
  spk: [512, 0, 256, 768], cam: [512, 768, 256, 96], lcd: [512, 864, 512, 128],
  bat: [768, 0, 512, 640], casing: [768, 640, 512, 224],
  kb: [1280, 0, 768, 308], coil: [1280, 308, 768, 200],
} satisfies Record<string, [number, number, number, number]>
const UI = '"Inter Variable","Segoe UI","Microsoft YaHei",sans-serif'
export const backLabels = () => T.once('backLabels', () => {
  const [c, g] = T.canvas(AW, AH), r = rng(41)
  const code = (x: number, y: number, s: number, col: string) => { // 装饰用点阵码，不含任何信息
    const n = 21, k = s / n; g.fillStyle = col
    const eye = (i: number, j: number) => (i < 7 && j < 7) || (i > 13 && j < 7) || (i < 7 && j > 13)
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (!eye(i, j) && r() < 0.48) g.fillRect(x + i * k, y + j * k, k + 0.4, k + 0.4)
    for (const [i, j] of [[0, 0], [14, 0], [0, 14]]) { g.lineWidth = k; g.strokeStyle = col; g.strokeRect(x + (i + 0.5) * k, y + (j + 0.5) * k, 6 * k, 6 * k); g.fillRect(x + (i + 2) * k, y + (j + 2) * k, 3 * k, 3 * k) }
  }
  const bars = (x: number, y: number, w: number, h: number, col: string) => { g.fillStyle = col; for (let p = x; p < x + w;) { const b = 2 + r() * 6; g.fillRect(p, y, Math.min(b, x + w - p), h); p += b + 2 + r() * 5 } }
  const card = (k: keyof typeof REG, bg: string, fg: string, title: string, lines: string[], o: { size?: number; code?: number; bars?: number } = {}) => {
    const [x, y, w, h] = REG[k], p = Math.round(Math.min(w, h) * 0.09), sz = o.size ?? 40
    if (bg) { g.fillStyle = bg; g.beginPath(); g.roundRect(x + 3, y + 3, w - 6, h - 6, 14); g.fill() }
    g.fillStyle = fg; g.textBaseline = 'top'; g.font = `650 ${sz}px ${UI}`; g.fillText(title, x + p, y + p)
    g.font = `450 ${Math.round(sz * 0.58)}px ${UI}`; lines.forEach((l, i) => g.fillText(l, x + p, y + p + sz * 1.3 + i * sz * 0.82))
    if (o.code) code(x + w - p - o.code, y + h - p - o.code, o.code, fg)
    if (o.bars) bars(x + p, y + h - p - o.bars, w - p * 2 - (o.code ? o.code + p : 0), o.bars, fg)
  }
  card('fan', '#e4e6ea', '#17181b', 'COOLING FAN', ['MV-F16 · 47 blades', 'DC 5V ⎓ 0.42A', '散热风扇 · 模拟部件'], { size: 48, code: 120, bars: 44 })
  card('pad', '#1b1c20', '#ffffff', 'HAPTIC TRACKPAD', ['MV-TP16 · 4 × force sensor', '力度触控板 · 模拟部件'], { size: 38, code: 92, bars: 34 })
  card('film', '#e4e6ea', '#17181b', 'BACKLIGHT UNIT', ['MV-BL16 · 72 × 46 zones', '背光模组 · 模拟部件'], { size: 40, code: 96 })
  card('nand', '', 'rgba(255,255,255,.95)', 'NAND', ['MV 1TB', 'K9-2026'], { size: 58 })
  card('wifi', '', 'rgba(30,32,36,.85)', 'Wi-Fi · BT', ['MV-W7', '模拟部件'], { size: 42, code: 84 })
  card('cam', '', '#ffffff', 'CAM 1080p', ['MV-C16'], { size: 34 })
  card('lcd', '#e4e6ea', '#17181b', 'DISPLAY PANEL', ['MV-LP16 · 3456 × 2234'], { size: 40, code: 96 })
  card('casing', '', 'rgba(255,255,255,.9)', 'MACVERSE MV-16', ['CNC aluminium · 6000 series', '一体成型铝合金 · 模拟部件'], { size: 46 })
  { // 扬声器：竖排
    const [x, y, w, h] = REG.spk
    g.fillStyle = '#e4e6ea'; g.beginPath(); g.roundRect(x + 3, y + 3, w - 6, h - 6, 14); g.fill()
    g.save(); g.translate(x + w - 34, y + 34); g.rotate(Math.PI / 2); g.fillStyle = '#17181b'; g.textBaseline = 'top'
    g.font = `650 48px ${UI}`; g.fillText('SPEAKER MODULE', 0, 0); g.font = `450 28px ${UI}`; g.fillText('MV-S16 · 4Ω 6W', 0, 66); g.fillText('扬声器模块 · 模拟部件', 0, 104); g.restore()
    code(x + 40, y + h - 160, 120, '#17181b')
  }
  { // 电池警示
    const [x, y, w, h] = REG.bat
    g.fillStyle = '#d9dbe0'; g.beginPath(); g.roundRect(x + 3, y + 3, w - 6, h - 6, 14); g.fill()
    g.fillStyle = '#f0b429'; g.beginPath(); g.moveTo(x + 96, y + 44); g.lineTo(x + 160, y + 152); g.lineTo(x + 32, y + 152); g.closePath(); g.fill()
    g.fillStyle = '#17181b'; g.fillRect(x + 91, y + 80, 10, 40); g.fillRect(x + 91, y + 128, 10, 10)
    g.textBaseline = 'top'; g.font = `700 50px ${UI}`; g.fillText('CAUTION', x + 186, y + 54); g.font = `600 36px ${UI}`; g.fillText('注意', x + 186, y + 112)
    g.font = `450 27px ${UI}`; ['Do not puncture, crush or heat.', 'Do not disassemble.', '请勿刺穿、挤压或加热。', '请勿自行拆解。', 'Li-ion polymer · simulated'].forEach((l, i) => g.fillText(l, x + 36, y + 196 + i * 44))
    bars(x + 36, y + h - 140, 300, 96, '#17181b'); code(x + w - 156, y + h - 160, 120, '#17181b')
  }
  { // 键盘柔性电路走线
    const [x, y, w, h] = REG.kb
    g.lineWidth = 2.4; g.lineJoin = 'round'
    for (let i = 0; i < 22; i++) { const ly = y + 12 + i * 13; g.strokeStyle = i % 3 ? 'rgba(176,184,196,.5)' : 'rgba(214,170,96,.75)'; g.beginPath(); g.moveTo(x + 10, ly); let px = x + 10; while (px < x + w - 60) { px += 36; g.lineTo(px, ly); g.lineTo(px + 6, ly + (r() < 0.5 ? 5 : -5)); px += 12; g.lineTo(px, ly) } g.stroke() }
    for (let i = 0; i < 15; i++) for (let j = 0; j < 6; j++) { g.fillStyle = '#c9a25c'; g.beginPath(); g.arc(x + 32 + i * 50, y + 28 + j * 50, 6.5, 0, 7); g.fill(); g.fillStyle = '#17181b'; g.beginPath(); g.arc(x + 32 + i * 50, y + 28 + j * 50, 2.6, 0, 7); g.fill() }
    const [x2, y2, w2, h2] = REG.coil // LED 灯带走线
    for (let i = 0; i < 12; i++) { g.strokeStyle = 'rgba(206,158,84,.85)'; g.lineWidth = 4; g.beginPath(); g.moveTo(x2 + 10 + i * 9, y2 + h2 - 6); g.lineTo(x2 + 10 + i * 9, y2 + 20 + i * 13); g.lineTo(x2 + w2 - 12, y2 + 20 + i * 13); g.stroke() }
  }
  return T.tex(c)
})

/* ---------- 几何辅助 ---------- */
/** 以 y 为表面，朝 dir 方向（1 上 / -1 下）堆叠零件 */
const face = (y: number, dir: 1 | -1) => ({
  box: (w: number, d: number, h: number, x: number, z: number, lift = 0) => box(w, h, d, x, y + dir * (lift + h / 2), z),
  pad: (w: number, d: number, h: number, r: number, x: number, z: number, lift = 0) => {
    const a = y + dir * lift, b = a + dir * h, e = Math.min(h * 0.4, 0.0016)
    return at(slab({ w, d, r, y0: Math.min(a, b), y1: Math.max(a, b), ...(dir > 0 ? { rt: e } : { rb: e }), seg: 4, arc: 2 }), x, 0, z)
  },
  disc: (r: number, h: number, x: number, z: number, lift = 0, seg = 20) => cyl(r, h, seg, x, y + dir * (lift + h / 2), z),
  ring: (w: number, d: number, r: number, t: number, h: number, x: number, z: number, lift = 0) => {
    const s = roundedShape(w, d, r); s.holes.push(roundedShape(w - t * 2, d - t * 2, Math.max(r - t, 0.001)))
    const a = y + dir * lift, b = a + dir * h
    return at(plate(s, Math.min(a, b), Math.max(a, b), 0, 10), x, 0, z)
  },
  dot: (r: number, x: number, z: number, lift: number, seg = 6) => new THREE.CircleGeometry(r, seg).rotateX(-dir * Math.PI / 2).translate(x, y + dir * (lift + 0.0002), z),
  /** 标签：宽度给定，高度按贴图比例；spin 为绕法线的 90° 次数 */
  label: (k: keyof typeof REG, w: number, x: number, z: number, lift = 0, spin = 0) => {
    const [rx, ry, rw, rh] = REG[k], g = new THREE.PlaneGeometry(w, (w * rh) / rw), uv = g.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (rx + uv.getX(i) * rw) / AW, 1 - (ry + (1 - uv.getY(i)) * rh) / AH)
    return g.rotateZ((spin * Math.PI) / 2).rotateX(-dir * Math.PI / 2).translate(x, y + dir * (lift + 0.0005), z)
  },
})
type Face = ReturnType<typeof face>

export interface BackDims { W: number; D: number; lidT: number; lidCZ: number; baseTop: number; plateH: number; foot: number; screenCZ: number; screenH: number; hingeY: number; hingeZ: number; screws: [number, number][]; power: { x: number; z: number; capY: number } }

export function backGeometry(q: BackDims): BackGeo[] {
  const bag = new Map<string, Geo[]>()
  const put = (id: string, mat: BackMat, ...g: Geo[]) => { const k = `${id}|${mat}`; bag.set(k, [...(bag.get(k) ?? []), ...g]) }
  const screw = (id: string, f: Face, x: number, z: number, r = 0.015, lift = 0) => { put(id, 'steel', f.disc(r, 0.0024, x, z, lift, 18)); put(id, 'dot', f.dot(r * 0.5, x, z, lift + 0.0024)) }
  /** 连接器：黑色座 + 两排金触点 */
  const conn = (id: string, f: Face, w: number, x: number, z: number, lift = 0, turn = false) => {
    const n = Math.floor(w / 0.011)
    put(id, 'black', turn ? f.box(0.034, w, 0.004, x, z, lift) : f.box(w, 0.034, 0.004, x, z, lift))
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const o = (i - (n - 1) / 2) * 0.0104; put(id, 'gold', turn ? f.box(0.008, 0.005, 0.001, x + s * 0.0075, z + o, lift + 0.004) : f.box(0.005, 0.008, 0.001, x + o, z + s * 0.0075, lift + 0.004)) }
  }
  const { W, D, lidT, lidCZ } = q, lid = -lidT / 2

  /* 屏幕背壳内侧 */
  {
    const f = face(lid + 0.02, -1), id = 'lidHousing'
    put(id, 'black', f.pad(2.5, 0.085, 0.004, 0.012, 0, 0.09))
    for (const x of [-0.95, -0.32, 0.32, 0.95]) put(id, 'gold', f.box(0.34, 0.012, 0.0008, x, 0.075, 0.004), f.box(0.012, 0.03, 0.0008, x + 0.12, 0.095, 0.004))
    for (const s of [-1, 1]) {
      put(id, 'steel', f.pad(0.26, 0.17, 0.0035, 0.014, s * 1.48, 0.115)); for (const [dx, dz] of [[-0.08, -0.045], [0.08, -0.045], [0, 0.045]]) screw(id, f, s * 1.48 + dx, 0.115 + dz, 0.017, 0.0035)
      for (let i = 0; i < 7; i++) put(id, 'chip', f.pad(0.034, 0.12, 0.004, 0.005, s * (W / 2 - 0.055), 0.45 + i * 0.27))
      put(id, 'black', f.box(0.008, 0.62, 0.0025, s * 1.2, 0.44), f.box(0.62, 0.008, 0.0025, s * 0.9, 0.746))
    }
    for (let i = 0; i < 9; i++) put(id, 'chip', f.pad(0.18, 0.034, 0.004, 0.005, (i - 4) * 0.36, lidCZ + D / 2 - 0.055))
    put(id, 'darkSteel', f.pad(0.62, 0.62, 0.0022, 0.05, 0, lidCZ), f.ring(0.72, 0.72, 0.07, 0.02, 0.003, 0, lidCZ))
    for (const x of [-1, 1]) for (const z of [-1, 1]) screw(id, f, x * 0.26, lidCZ + z * 0.26, 0.016, 0.0022)
    put(id, 'label', f.label('casing', 0.5, 0, lidCZ, 0.0022))
    for (const x of [-0.95, 0.95]) put(id, 'rubber', f.pad(0.5, 0.05, 0.003, 0.012, x, lidCZ + 0.55), f.pad(0.5, 0.05, 0.003, 0.012, x, lidCZ - 0.4))
  }
  /* 背光模组背面 */
  {
    const f = face(lid + 0.019, 1), id = 'backlight'
    put(id, 'darkSteel', f.ring(W - 0.13, D - 0.13, 0.07, 0.03, 0.0016, 0, lidCZ))
    put(id, 'pcb', f.box(2.6, 0.09, 0.0016, 0, 0.14)); for (let i = 0; i < 10; i++) put(id, 'chip', f.pad(0.07, 0.045, 0.003, 0.003, (i - 4.5) * 0.25, 0.14, 0.0016))
    for (const x of [-0.75, 0.75]) { put(id, 'label', f.label('coil', 1.1, x, 0.36)); conn(id, f, 0.24, x, 0.215) }
    put(id, 'label', f.label('film', 0.72, 0, lidCZ + 0.2))
    for (const x of [-1.15, 1.15]) put(id, 'film', f.pad(0.09, 1.0, 0.0008, 0.02, x, lidCZ + 0.2))
  }
  /* 液晶面板背面 */
  {
    const f = face(lid + 0.012, 1), id = 'lcd'
    put(id, 'pcb', f.box(2.9, 0.075, 0.0014, 0, 0.13))
    for (let i = 0; i < 12; i++) put(id, 'chip', f.pad(0.12, 0.022, 0.0022, 0.002, (i - 5.5) * 0.235, 0.13, 0.0014))
    for (let i = 0; i < 12; i++) put(id, 'copper', f.box(0.15, 0.05, 0.0006, (i - 5.5) * 0.235, 0.19))
    put(id, 'dot', f.ring(W - 0.12, D - 0.12, 0.07, 0.022, 0.0012, 0, lidCZ))
    put(id, 'label', f.label('lcd', 0.62, 0.95, lidCZ + 0.75))
  }
  /* 玻璃背面：油墨边框与背胶 */
  {
    const f = face(lid + 0.0065, 1), id = 'glass'
    put(id, 'film', f.ring(W - 0.07, D - 0.07, 0.09, 0.012, 0.0006, 0, lidCZ)); put(id, 'dot', f.ring(W - 0.1, D - 0.1, 0.08, 0.03, 0.0008, 0, lidCZ), f.pad(2.7, 0.08, 0.0008, 0.01, 0, 0.09))
    for (const x of [-1, 1]) for (let i = 0; i < 4; i++) put(id, 'gold', f.box(0.03, 0.1, 0.0008, x * (W / 2 - 0.115), 0.5 + i * 0.48))
    put(id, 'label', f.label('lcd', 0.44, -1.15, 0.24))
  }
  /* 摄像头背面 */
  {
    const f = face(lid + 0.014, 1), id = 'camera', z = q.screenCZ + q.screenH / 2 - 0.028
    put(id, 'pcb', f.box(0.28, 0.04, 0.001, 0, z)); put(id, 'chip', f.pad(0.034, 0.03, 0.003, 0.002, 0, z, 0.001), f.pad(0.02, 0.016, 0.002, 0.001, 0.052, z, 0.001))
    put(id, 'ceramic', ...[-0.034, 0.031, 0.076].flatMap((x) => [-0.01, 0, 0.01].map((dz) => f.box(0.006, 0.004, 0.0018, x, z + dz, 0.001))))
    conn(id, f, 0.05, 0.11, z, 0.001); put(id, 'label', f.label('cam', 0.066, -0.084, z, 0.001)); put(id, 'steel', f.disc(0.007, 0.0016, -0.129, z, 0.001), f.disc(0.004, 0.0016, 0.135, z + 0.012, 0.001))
  }
  /* 转轴固定臂底面 */
  { const f = face(q.baseTop - 0.041, -1); for (const s of [-1, 1]) for (const [dx, dz] of [[-0.055, 0.1], [0.055, 0.1], [0, 0.165]]) screw('hinge', f, s * 1.34 + dx, q.hingeZ + dz, 0.014) }

  /* Touch ID 传感器背面 */
  {
    const { x, z, capY } = q.power, f = face(capY, -1), g = face(q.baseTop - 0.025, -1), id = 'touchid'
    put(id, 'steel', f.ring(0.15, 0.13, 0.014, 0.016, 0.0014, x, z)); put(id, 'darkSteel', f.pad(0.03, 0.05, 0.0014, 0.004, x - 0.048, z), f.pad(0.03, 0.05, 0.0014, 0.004, x + 0.048, z))
    put(id, 'chip', g.pad(0.036, 0.036, 0.0024, 0.003, x, z - 0.03)); put(id, 'ceramic', ...[-0.016, 0, 0.016].flatMap((dx) => [0.006, 0.018].map((dz) => g.box(0.005, 0.007, 0.0016, x + dx, z + dz))))
    conn(id, g, 0.044, x, z + 0.095); put(id, 'copper', ...[-2, -1, 0, 1, 2].map((i) => g.box(0.003, 0.05, 0.0004, x + i * 0.008, z + 0.052)))
  }
  /* 触控板背面：线圈、力度传感梁、控制板 */
  {
    const f = face(q.baseTop - 0.0165, -1), id = 'trackpad', cz = 0.688
    for (const s of [-1, 1]) {
      put(id, 'steel', f.pad(0.3, 0.36, 0.0016, 0.02, s * 0.36, cz)); for (let i = 0; i < 6; i++) put(id, 'copper', f.ring(0.25 - i * 0.032, 0.31 - i * 0.032, 0.05 - i * 0.006, 0.011, 0.0028, s * 0.36, cz, 0.0016))
      put(id, 'chip', f.pad(0.05, 0.11, 0.003, 0.012, s * 0.36, cz, 0.0016))
      for (const v of [-1, 1]) { put(id, 'steel', f.pad(0.24, 0.05, 0.0022, 0.01, s * 0.6, cz + v * 0.38)); put(id, 'gold', f.ring(0.05, 0.03, 0.004, 0.005, 0.0006, s * 0.6, cz + v * 0.38, 0.0022)); screw(id, f, s * 0.69, cz + v * 0.38, 0.013, 0.0022); screw(id, f, s * 0.51, cz + v * 0.38, 0.013, 0.0022) }
    }
    const h = face(q.baseTop - 0.0215, -1); screw(id, h, -0.13, cz, 0.014); screw(id, h, 0.13, cz, 0.014); put(id, 'darkSteel', h.ring(0.2, 0.14, 0.012, 0.01, 0.0012, 0, cz))
    put(id, 'pcb', f.box(0.86, 0.12, 0.0016, 0, cz - 0.31)); put(id, 'chip', f.pad(0.08, 0.08, 0.003, 0.003, -0.22, cz - 0.31, 0.0016), f.pad(0.05, 0.05, 0.003, 0.003, 0.02, cz - 0.31, 0.0016), f.pad(0.05, 0.035, 0.003, 0.003, -0.35, cz - 0.31, 0.0016))
    put(id, 'ceramic', ...Array.from({ length: 22 }, (_, i) => f.box(0.007, 0.011, 0.003, -0.13 + (i % 11) * 0.0125, cz - 0.35 + (i > 10 ? 0.08 : 0), 0.0016))); conn(id, f, 0.2, 0.26, cz - 0.31, 0.0016)
    put(id, 'label', f.label('pad', 0.36, 0, cz + 0.3))
  }
  /* 键盘背光层背面 */
  {
    const f = face(q.baseTop - 0.0286, -1), id = 'kbSheet'
    put(id, 'label', f.label('kb', 2.62, 0, KB_Z)); put(id, 'steel', ...Array.from({ length: 48 }, (_, i) => f.disc(0.011, 0.0016, ((i % 12) - 5.5) * 0.225, KB_Z - 0.42 + Math.floor(i / 12) * 0.28, 0, 10)))
    for (const x of [-0.7, 0.5]) { put(id, 'gold', f.box(0.3, 0.16, 0.0012, x, KB_Z + 0.47)); conn(id, f, 0.26, x, KB_Z + 0.53, 0.0012) }
    put(id, 'chip', f.pad(0.09, 0.09, 0.0028, 0.004, -0.1, KB_Z + 0.48)); put(id, 'darkSteel', f.ring(2.74, 1.09, 0.03, 0.012, 0.0012, 0, KB_Z))
  }
  /* 机身底面：加强筋、螺柱、扬声器舱、键盘托板铆钉 */
  {
    const f = face(q.baseTop - 0.031, -1), id = 'topcase'
    put(id, 'darkSteel', f.ring(2.9, 1.24, 0.05, 0.03, 0.004, 0, KB_Z), f.ring(1.72, 1.06, 0.06, 0.022, 0.004, 0, 0.688), f.box(2.2, 0.02, 0.006, 0, 0.12)); put(id, 'dot', f.pad(1.6, 0.94, 0.0008, 0.05, 0, 0.688))
    for (let i = 0; i < 5; i++) put(id, 'darkSteel', f.box(2.8, 0.012, 0.0022, 0, KB_Z - 0.46 + i * 0.23)); for (let i = 0; i < 9; i++) put(id, 'darkSteel', f.box(0.012, 1.16, 0.0022, (i - 4) * 0.33, KB_Z))
    put(id, 'steel', ...Array.from({ length: 40 }, (_, i) => f.disc(0.012, 0.0036, ((i % 10) - 4.5) * 0.33 * 0.92, KB_Z - 0.345 + Math.floor(i / 10) * 0.23, 0, 10)))
    for (const s of [-1, 1]) { put(id, 'darkSteel', f.ring(0.31, 1.2, 0.05, 0.012, 0.005, s * 1.53, 0.5)); put(id, 'rubber', f.ring(0.27, 1.14, 0.04, 0.02, 0.002, s * 1.53, 0.5)) }
    for (const [x, z] of q.screws) { const bx = x * 0.985, bz = z * 0.985; put(id, 'darkSteel', f.disc(0.036, 0.018, bx, bz)); put(id, 'steel', f.disc(0.024, 0.03, bx, bz)); put(id, 'dot', f.dot(0.012, bx, bz, 0.03, 16)) }
    put(id, 'label', f.label('casing', 0.62, 0, 0.688, 0.0008))
  }
  /* 主板背面 */
  {
    const f = face(0.05, -1), id = 'logic', r = rng(77)
    const free = (x: number, z: number, m: number) => Math.abs(x) < 1.54 - m && z > -1.08 + m && z < -0.22 - m && [-1.08, 1.08].every((h) => Math.hypot(x - h, z + 0.66) > 0.35 + m)
    const used: [number, number, number][] = [[0, -0.55, 0.36], [-0.52, -0.92, 0.17], [0.52, -0.92, 0.17]]
    const clear = (x: number, z: number, m: number) => used.every(([a, b, c]) => Math.hypot(x - a, z - b) > c + m)
    put(id, 'steel', f.ring(0.56, 0.42, 0.02, 0.018, 0.003, 0, -0.55)); for (const x of [-1, 1]) for (const z of [-1, 1]) screw(id, f, x * 0.265, -0.55 + z * 0.195, 0.014, 0.003)
    for (const x of [-0.52, 0.52]) put(id, 'steel', f.pad(0.26, 0.17, 0.007, 0.012, x, -0.92))
    put(id, 'ceramic', ...Array.from({ length: 84 }, (_, i) => f.box(0.008, 0.013, 0.005, ((i % 14) - 6.5) * 0.029, -0.64 + Math.floor(i / 14) * 0.036)))
    for (let n = 0, k = 0; n < 34 && k < 900; k++) { const s = 0.05 + r() * 0.08, x = (r() - 0.5) * 3.1, z = -1.1 + r() * 0.95; if (free(x, z, s * 0.7) && clear(x, z, s * 0.75)) { put(id, 'chip', f.pad(s, s * (0.7 + r() * 0.4), 0.005, 0.003, x, z)); used.push([x, z, s * 0.75]); n++ } }
    for (let n = 0, k = 0; n < 46 && k < 900; k++) { const x = (r() - 0.5) * 3.1, z = -1.1 + r() * 0.95, v = r() < 0.5; if (!free(x, z, 0.05) || !clear(x, z, 0.03)) continue; for (let i = 0; i < 4; i++) put(id, 'ceramic', v ? f.box(0.013, 0.008, 0.005, x, z + i * 0.012) : f.box(0.008, 0.013, 0.005, x + i * 0.012, z)); n++ }
  }
  /* 芯片 / 闪存 / 无线模块的焊球 */
  {
    const ball = (x: number, z: number, r: number) => new THREE.CylinderGeometry(r, r * 0.55, r * 1.1, 7, 1).translate(x, 0.058 - r * 0.55, z)
    const grid = (id: string, nx: number, nz: number, step: number, x: number, z: number, r: number, skip: (i: number, j: number) => boolean = () => false) => { for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) if (!skip(i, j)) put(id, 'steel', ball(x + (i - (nx - 1) / 2) * step, z + (j - (nz - 1) / 2) * step, r)) }
    const f = face(0.058, -1)
    put('soc', 'chip', f.pad(0.66, 0.5, 0.0006, 0.012, 0, -0.55))
    grid('soc', 30, 22, 0.0212, 0, -0.55, 0.0062, (i, j) => i > 8 && i < 21 && j > 6 && j < 15)
    put('soc', 'ceramic', ...Array.from({ length: 48 }, (_, i) => f.box(0.009, 0.014, 0.004, ((i % 12) - 5.5) * 0.0185, -0.55 + (Math.floor(i / 12) - 1.5) * 0.036)))
    for (const z of [-0.42, -0.6]) { put('ssd', 'chip', f.box(0.164, 0.124, 0.0008, 0.52, z)); grid('ssd', 11, 8, 0.0138, 0.52, z, 0.0046, (i) => i === 5); put('ssd', 'label', face(0.068, 1).label('nand', 0.11, 0.53, z + 0.006)) }
    put('wifi', 'pcb', f.box(0.172, 0.232, 0.0012, -0.52, -0.5)); put('wifi', 'chip', f.pad(0.07, 0.07, 0.003, 0.003, -0.52, -0.5, 0.0012))
    put('wifi', 'gold', ...Array.from({ length: 14 }, (_, i) => [-1, 1].map((s) => f.box(0.014, 0.009, 0.0008, -0.52 + s * 0.077, -0.5 + (i - 6.5) * 0.0155, 0.0012))).flat(), ...Array.from({ length: 8 }, (_, i) => f.box(0.009, 0.014, 0.0008, -0.52 + (i - 3.5) * 0.0155, -0.607, 0.0012)))
    put('wifi', 'ceramic', ...Array.from({ length: 12 }, (_, i) => f.box(0.007, 0.011, 0.0026, -0.52 + ((i % 6) - 2.5) * 0.017, -0.5 + (i < 6 ? 0.062 : -0.062), 0.0012))); put('wifi', 'label', face(0.072, 1).label('wifi', 0.13, -0.52, -0.5))
  }
  /* 风扇背面 */
  for (const [id, s] of [['fanL', -1], ['fanR', 1]] as const) {
    const f = face(0.016, -1), x = s * 1.08, z = -0.66
    put(id, 'darkSteel', f.disc(0.088, 0.0016, x, z, 0, 40), at(new THREE.TorusGeometry(0.118, 0.0024, 8, 48).rotateX(Math.PI / 2), x, 0.0155, z)); put(id, 'steel', f.disc(0.03, 0.0026, x, z, 0, 28)); put(id, 'dot', f.dot(0.009, x, z, 0.0026, 20))
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.2, g = new THREE.BoxGeometry(0.13, 0.0018, 0.009).translate(0.192, 0, 0).rotateY(a); if (Math.sin(-a) > -0.35) put(id, 'darkSteel', at(g, x, 0.0152, z)) }
    for (const [dx, dz] of [[-0.255, -0.375], [0.255, -0.375], [0, 0.262]]) screw(id, f, x + dx, z + dz, 0.017)
    put(id, 'label', f.label('fan', 0.36, x, z - 0.265)); put(id, 'gold', f.box(0.05, 0.13, 0.001, x + s * 0.24, z - 0.27)); conn(id, f, 0.044, x + s * 0.24, z - 0.225, 0.001)
  }
  /* 热管底面：铜底、硅脂与导热垫 */
  {
    const f = face(0.0762, -1), id = 'heatpipe'
    put(id, 'steel', f.ring(0.43, 0.35, 0.018, 0.014, 0.0014, 0, -0.55)); put(id, 'film', f.pad(0.27, 0.27, 0.0008, 0.03, 0, -0.55))
    for (const s of [-1, 1]) { for (const v of [-1, 1]) put(id, 'steel', cyl(0.0085, 0.02, 16, s * 0.29, 0.0745, -0.55 + v * 0.16)); put(id, 'thermal', f.pad(0.05, 0.27, 0.0026, 0.006, s * 0.175, -0.55), at(slab({ w: 0.5, d: 0.05, r: 0.008, y0: 0.0686, y1: 0.0722, seg: 3 }), s * 1.0, 0, -1.09)) }
  }
  /* 电池背面 */
  for (const [x, z, w, d] of [[-0.525, 0.67, 0.5, 0.9], [0, 0.67, 0.5, 0.9], [0.525, 0.67, 0.5, 0.9], [-1.045, 0.6, 0.48, 1.04], [1.045, 0.6, 0.48, 1.04]]) {
    const f = face(0.016, -1), id = 'battery'
    for (const s of [-1, 1]) { put(id, 'film', f.pad(0.07, d - 0.16, 0.0012, 0.012, x + s * (w / 2 - 0.075), z)); put(id, 'black', f.pad(0.05, 0.05, 0.0018, 0.01, x + s * (w / 2 - 0.075), z + d / 2 - 0.06)) }
    put(id, 'label', f.label('bat', 0.27, x, z + 0.12)); put(id, 'copper', f.box(0.16, 0.05, 0.0008, x, z - d / 2 + 0.07))
  }
  { const f = face(0.053, -1); for (let i = 0; i < 9; i++) put('battery', 'chip', f.pad(0.05, 0.026, 0.003, 0.002, (i - 4) * 0.15, 0.17)); conn('battery', f, 0.14, 0.68, 0.17) }
  /* 扬声器背面 */
  for (const [id, s] of [['speakerL', -1], ['speakerR', 1]] as const) {
    const f = face(0.016, -1), x = s * 1.555
    for (const dx of [-0.095, 0.095]) for (const z of [-0.03, 1.03]) screw(id, f, x + dx, z, 0.015)
    put(id, 'gold', ...[-1.5, -0.5, 0.5, 1.5].map((i) => f.pad(0.026, 0.05, 0.0014, 0.004, x + i * 0.04, 0.045))); for (let i = 0; i < 6; i++) put(id, 'darkSteel', f.pad(0.2, 0.012, 0.0022, 0.004, x, 0.115 + i * 0.034))
    put(id, 'label', f.label('spk', 0.19, x, 0.645)); put(id, 'rubber', f.ring(0.25, 1.12, 0.035, 0.012, 0.0026, x, 0.5))
  }
  /* 接口板背面 */
  for (const [id, s, len] of [['ioL', -1, 0.82], ['ioR', 1, 0.74]] as const) {
    const f = face(0.0365, -1), x = s * (W / 2 - 0.12)
    put(id, 'chip', f.pad(0.06, 0.06, 0.004, 0.003, x, -0.62), f.pad(0.045, 0.045, 0.004, 0.003, x + 0.015, -0.78), f.pad(0.045, 0.045, 0.004, 0.003, x + 0.015, -0.47))
    put(id, 'ceramic', ...Array.from({ length: 18 }, (_, i) => f.box(0.013, 0.007, 0.004, x - 0.042, -0.62 + (i - 8.5) * 0.034))); conn(id, f, 0.1, x + 0.035, -0.62 + 0.23, 0, true)
    for (const v of [-1, 1]) screw(id, f, x, -0.62 + v * (len / 2 - 0.035), 0.017)
  }
  /* 底盖内侧 */
  {
    const f = face(q.plateH, 1), id = 'bottom'
    put(id, 'darkSteel', f.ring(W - 0.16, D - 0.16, 0.08, 0.014, 0.003, 0, 0), f.box(2.6, 0.014, 0.003, 0, 0.12)); put(id, 'dot', f.pad(2.5, 0.82, 0.0008, 0.03, 0, 0.67)); put(id, 'label', f.label('casing', 0.62, 0, 0.67, 0.0008))
    for (const s of [-1, 1]) {
      put(id, 'thermal', f.pad(0.5, 0.2, 0.0014, 0.02, s * 0.45, -0.55)); put(id, 'rubber', f.ring(0.62, 0.62, 0.3, 0.018, 0.0026, s * 1.08, -0.66), f.pad(0.05, 0.9, 0.0024, 0.012, s * 1.6, 0.5))
      for (const z of [-0.5, 0, 0.5]) { put(id, 'steel', f.pad(0.05, 0.12, 0.0036, 0.008, s * (W / 2 - 0.055), z)); put(id, 'dot', f.dot(0.012, s * (W / 2 - 0.055), z, 0.0036, 14)) }
    }
    for (const [x, z] of q.screws) { put(id, 'steel', f.ring(0.085, 0.085, 0.042, 0.02, 0.003, x * 0.985, z * 0.985)) }
  }
  /* 脚垫背面：背胶环与定位柱 */
  for (const x of [-1.42, 1.42]) for (const z of [-0.9, 0.9]) { const f = face(0.004, 1); put('feet', 'film', f.ring(0.2, 0.2, 0.1, 0.03, 0.0008, x, z)); put('feet', 'steel', f.disc(0.034, 0.003, x, z, 0, 28)); put('feet', 'dot', f.dot(0.012, x, z, 0.003, 18)) }

  return [...bag].map(([k, g]) => { const [id, mat] = k.split('|'); return { id, mat: mat as BackMat, geo: merge(g) } })
}

/** 键帽背面的剪刀脚：两片交叉的框架加中心硅胶碗 */
export const scissorGeo = () => T.once('geo:scissor', () => {
  const f = face(0, -1)
  return merge([f.ring(0.108, 0.1, 0.014, 0.011, 0.0022, 0, 0), f.ring(0.074, 0.112, 0.012, 0.01, 0.0036, 0, 0), f.disc(0.022, 0.0042, 0, 0, 0, 20), ...[-1, 1].flatMap((x) => [-1, 1].map((z) => f.box(0.018, 0.01, 0.0048, x * 0.052, z * 0.044)))])
})
