// 主机内部：按真实布局生成的主板、处理器、内存、固态硬盘、屏蔽架、散热器、风扇与电源。
// 布局、丝印与贴图来自同一份元件表，三维元件和线路板上的焊盘、走线一一对应。
import * as THREE from 'three'
import { box, cyl, merge, roundedShape, slab } from './geometry'
import { common, phys, std } from './mats'
import * as T from './tex'
import { V, type PartSet } from './part'
import { boardFace, boardMat, boardMats, mountBoard, type Arr, type BoardSpec, type Comp, type Inst } from './pcb'
import { lerp, rng } from '../core/util'

type V3 = [number, number, number]
export interface InsideKit { side: (s: THREE.Shape, x0: number, x1: number, bevel?: number, seg?: number) => THREE.BufferGeometry; rz: (z0: number, z1: number, y0: number, y1: number, r?: number) => THREE.Shape; circle: (z: number, y: number, r: number) => THREE.Path; rim: (inset: number) => { z: number; y: number }[] }

/* ———— 元件表：h 为板面水平坐标（A 面 = z，B 面 = −z） ———— */
const APU = { z: -0.12, y: 2.42, s: 0.6 }
export const RAM: [number, number][] = [[-0.66, 2.64], [-0.66, 2.42], [-0.66, 2.2], [0.36, 2.64], [0.36, 2.42], [0.36, 2.2], [-0.28, 2.93], [0.04, 2.93]]
const A: Comp[] = [
  { k: 'bga', id: 'IC1100', h: -0.42, y: 1.24, w: 0.3, b: 0.3, l: ['SAN-IOH', 'S1-2620A', 'KR 26W21'] }, { k: 'can', id: 'WL1001', h: 0.46, y: 1.42, w: 0.3, b: 0.22, t: 0.026, l: ['Wi-Fi 6E · BT 5.3', 'MODEL S-WL12'] }, { k: 'qfp', id: 'IC2400', h: 0.04, y: 1.38, w: 0.2, b: 0.2, l: ['SAN-AUD', '3D DSP', '2619'] },
  { k: 'qfn', id: 'IC5301', h: -0.7, y: 0.98, w: 0.12, b: 0.1, l: ['RT-HDMI', '2.1 48G'] }, { k: 'qfn', id: 'IC5600', h: -0.7, y: 0.72, w: 0.11, b: 0.11, l: ['GbE PHY', '2617'] }, { k: 'qfn', id: 'IC6020', h: 0.18, y: 0.98, w: 0.12, b: 0.12, l: ['PMIC-A', 'S7'] }, { k: 'qfn', id: 'IC6021', h: 0.36, y: 0.98, w: 0.1, b: 0.1, l: ['PMIC-B'] },
  { k: 'bga', id: 'IC1200', h: -0.1, y: 1.02, w: 0.2, b: 0.13, l: ['DDR4 4Gb', '26W14'] }, { k: 'qfn', id: 'IC1500', h: -0.42, y: 0.93, w: 0.1, b: 0.075, l: ['SPI 16M'] }, { k: 'qfn', id: 'IC7100', h: 0.7, y: 0.98, w: 0.1, b: 0.1, l: ['USB PD'] }, { k: 'qfn', id: 'IC2500', h: 0.12, y: 1.66, w: 0.09, b: 0.09, l: ['CLK GEN'] },
  { k: 'coin', id: 'BT1001', h: 0.5, y: 0.62, w: 0.21, b: 0.21, t: 0.034 }, { k: 'conn', id: 'CN2100', h: 0.74, y: 1.2, w: 0.075, b: 0.15, t: 0.05 }, { k: 'conn', id: 'CN6000', h: -0.34, y: 0.37, w: 0.4, b: 0.09, t: 0.06 }, { k: 'fpc', id: 'CN2400', h: 0.12, y: 0.35, w: 0.32, b: 0.045, t: 0.026 }, { k: 'fpc', id: 'CN2401', h: 0.76, y: 0.68, w: 0.05, b: 0.26, t: 0.026 },
  { k: 'xtal', id: 'X1100', h: -0.17, y: 1.24, w: 0.06, b: 0.035 }, { k: 'xtal', id: 'X2500', h: 0.24, y: 1.66, w: 0.05, b: 0.03 },
  ...Array.from({ length: 7 }, (_, i): Comp => ({ k: 'choke', id: 'L6' + (100 + i), h: 0.675, y: 1.72 + i * 0.128, w: 0.105, b: 0.108, t: 0.05 })), ...Array.from({ length: 7 }, (_, i): Comp => ({ k: 'poly', id: 'C6' + (300 + i), h: 0.545, y: 1.72 + i * 0.128, w: 0.075, b: 0.075, t: 0.062 })), ...Array.from({ length: 7 }, (_, i): Comp => ({ k: 'fet', id: 'Q6' + (100 + i), h: 0.785, y: 1.72 + i * 0.128, w: 0.06, b: 0.075, t: 0.012 })),
  ...Array.from({ length: 4 }, (_, i): Comp => ({ k: 'poly', id: 'C6' + (400 + i), h: -0.72 + i * 0.1, y: 0.53, w: 0.07, b: 0.07, t: 0.055 })), ...Array.from({ length: 3 }, (_, i): Comp => ({ k: 'choke', id: 'L6' + (200 + i), h: 0.16 + i * 0.13, y: 0.8, w: 0.08, b: 0.08, t: 0.032 })),
]
const B: Comp[] = [
  { k: 'conn', id: 'CN1400', h: 0.52, y: 1.68, w: 0.06, b: 0.27, t: 0.042 }, { k: 'conn', id: 'CN6100', h: 0.56, y: 2.2, w: 0.1, b: 0.34, t: 0.07 }, { k: 'fpc', id: 'CN3000', h: -0.3, y: 0.62, w: 0.36, b: 0.045, t: 0.026 }, { k: 'fpc', id: 'CN3001', h: -0.62, y: 1.0, w: 0.045, b: 0.24, t: 0.026 },
  { k: 'qfn', id: 'IC3010', h: -0.3, y: 0.82, w: 0.12, b: 0.12, l: ['ODD CTRL', 'S-2612'] }, { k: 'qfn', id: 'IC1410', h: 0.3, y: 1.34, w: 0.1, b: 0.1, l: ['PCIe SW'] }, { k: 'qfn', id: 'IC6300', h: 0.3, y: 2.86, w: 0.1, b: 0.1, l: ['VRM 7Φ', 'S-DrMOS'] }, { k: 'qfn', id: 'IC8000', h: 0.12, y: 0.74, w: 0.09, b: 0.09, l: ['MCU'] },
  ...Array.from({ length: 5 }, (_, i): Comp => ({ k: 'poly', id: 'C6' + (500 + i), h: -0.68, y: 1.74 + i * 0.13, w: 0.07, b: 0.07, t: 0.05 })),
]
const ARR: Record<'A' | 'B', Arr[]> = {
  A: [[-0.4, 2.775, 26, 2, 0.0225, 0.02, true], [-0.4, 2.045, 26, 2, 0.0225, 0.02, true], [-0.475, 2.16, 2, 24, 0.02, 0.0225, false], [0.215, 2.16, 2, 24, 0.02, 0.0225, false], [-0.6, 1.43, 16, 2, 0.0225, 0.02, true], [-0.6, 1.05, 16, 1, 0.0225, 0.02, true], [-0.085, 1.52, 11, 1, 0.0225, 0.02, true], [-0.085, 1.24, 11, 1, 0.0225, 0.02, true], [0.1, 1.08, 14, 2, 0.0225, 0.02, true], [0.1, 0.9, 14, 1, 0.0225, 0.02, true], [-0.8, 1.07, 9, 1, 0.0225, 0.02, true], [-0.8, 0.82, 9, 2, 0.0225, 0.02, true], [-0.8, 0.62, 9, 1, 0.0225, 0.02, true], [-0.66, 1.62, 10, 3, 0.024, 0.024, true], [-0.32, 1.72, 14, 2, 0.024, 0.024, true], [-0.3, 0.66, 18, 2, 0.024, 0.024, true], [0.3, 1.24, 14, 1, 0.024, 0.024, true], [0.62, 1.06, 8, 1, 0.022, 0.02, true]],
  B: [[-0.12, 2.18, 22, 21, 0.0225, 0.0235, true], [-0.5, 2.2, 10, 3, 0.024, 0.026, true], [-0.5, 2.55, 10, 3, 0.024, 0.026, true], [0.2, 2.76, 10, 2, 0.022, 0.022, true], [-0.4, 0.94, 10, 2, 0.022, 0.022, true], [0.2, 1.44, 10, 1, 0.022, 0.022, true], [0.05, 0.84, 7, 1, 0.022, 0.022, true], [-0.55, 1.3, 16, 2, 0.024, 0.024, true], [-0.05, 1.12, 20, 2, 0.024, 0.024, true]],
}

/* ———— 两面的铺铜、总线与丝印 ———— */
const HOLES: [number, number][] = [[-0.74, 0.42], [0.74, 0.42], [-0.74, 3.08], [-0.74, 1.8], [0.62, 1.58]]
const SILK = (x: number, y: number, t: string): BoardSpec['text'] => [[x, y, '700 34px "Barlow Condensed",Arial', t], [x, y - 0.03, '500 17px Consolas,monospace', 'MAIN BOARD  EDM-S20  REV 1.4   8 LAYER'], [x, y - 0.055, '500 14px Consolas,monospace', '94V-0  E2620  PB-FREE']]
const SPEC = (f: 'A' | 'B', rim: { h: number; y: number }[]): BoardSpec => ({
  w: 1.8, h: 3.12, x0: -0.9, y0: 0.18, px: 820, seed: f === 'A' ? 11 : 29, comps: f === 'A' ? A : B, arr: ARR[f], rim, holes: HOLES.map(([x, y]) => [f === 'A' ? x : -x, y]), barcode: f === 'A' ? [-0.78, 1.98] : undefined, text: f === 'A' ? SILK(-0.3, 1.86, 'SAN  GAME  ROOM') : SILK(-0.1, 3.06, 'SAN  GAME  ROOM   BACK'),
  pours: ({ pour }) => { if (f === 'A') { pour(0.48, 1.62, 0.86, 2.68); pour(-0.86, 0.24, -0.02, 0.6); pour(0.02, 0.44, 0.34, 0.76); pour(-0.86, 1.56, -0.3, 1.94); pour(-0.2, 1.56, 0.42, 1.98) } else { pour(-0.86, 1.6, -0.2, 3.1); pour(0.4, 1.95, 0.86, 3.1); pour(-0.1, 0.26, 0.8, 0.66); pour(0.36, 0.7, 0.84, 1.26) } },
  traces: ({ bus, snake }) => {
    if (f === 'B') { bus(0.46, 1.6, 0.3, 1.38, 16, false); bus(0.24, 1.3, -0.28, 0.9, 18, true); bus(-0.3, 0.76, -0.3, 0.64, 26, true); bus(-0.38, 0.84, -0.58, 1.0, 14, false); bus(0.1, 2.16, 0.32, 1.4, 26, true); bus(-0.2, 2.16, -0.4, 1.34, 20, true); bus(0.06, 0.74, -0.2, 0.66, 10, false); bus(-0.02, 1.16, 0.08, 0.78, 12, true); for (let i = 0; i < 12; i++) snake(-0.12, 2.98 - i * 0.02, 0.3, 0.006, 28); return }
    for (const [z, y] of RAM.slice(0, 3)) bus(-0.4, y - (y - 2.42) * 0.25, -0.58, y, 20, false, 0.0056, 0.3); for (const [z, y] of RAM.slice(3, 6)) { void z; bus(0.16, y - (y - 2.42) * 0.25, 0.28, y, 20, false, 0.0056, 0.3) } for (const [z] of RAM.slice(6)) bus(z * 0.8, 2.7, z, 2.87, 22, true, 0.0062, 0.2)
    bus(-0.3, 2.14, -0.42, 1.37, 34, true); bus(-0.02, 2.14, 0.04, 1.47, 20, true); bus(-0.28, 1.24, -0.05, 1.36, 16, false); bus(-0.46, 1.1, -0.42, 0.96, 12, true); bus(-0.56, 1.2, -0.76, 1.0, 12, true, 0.006, 0.1); bus(-0.3, 1.1, -0.14, 1.06, 14, false); bus(0.14, 1.42, 0.32, 1.44, 12, false); bus(-0.52, 1.1, -0.72, 0.76, 10, true, 0.0056, 0.7); bus(0.1, 1.3, 0.16, 0.38, 22, true, 0.0062, 0.3); bus(0.54, 1.32, 0.72, 0.8, 14, true); bus(-0.05, 0.96, -0.1, 0.36, 14, true, 0.008); bus(0.06, 2.14, 0.42, 1.53, 12, true, 0.0065, 0.4); bus(-0.7, 0.92, -0.78, 0.26, 10, true, 0.007)
    for (let i = 0; i < 9; i++) snake(-0.84, 1.78 - i * 0.02, 0.26, 0.006, 26)
  },
})

/* ———— 组装 ———— */
export function buildInside(s: PartSet, kit: InsideKit) {
  const M = common(), { side, rz, circle, rim } = kit
  const fit = (inset: number) => { const p = rim(inset), o = new THREE.Shape(); p.forEach((q, i) => (i ? o.lineTo(-q.z, q.y) : o.moveTo(-q.z, q.y))); return o }
  /** 给定高度处、内缩后的最前端 z */
  const zMax = (y: number, inset: number) => { const p = rim(inset); let m = -9; p.forEach((q, i) => { const n = p[(i + 1) % p.length]; if ((q.y - y) * (n.y - y) <= 0 && q.y !== n.y) m = Math.max(m, lerp(q.z, n.z, (y - q.y) / (n.y - q.y))) }); return m }
  const { sheet, epoxy, tin, mlcc, nylon } = boardMats(), plastic = std({ color: '#121316', roughness: 0.62, normalMap: T.satinNormal(), normalScale: new THREE.Vector2(0.3, 0.3) })

  /* —— 主板：两面各一张按布局绘制的贴图 —— */
  const holes = (o: THREE.Shape, r: number) => { HOLES.forEach(([z, y]) => o.holes.push(circle(z, y, r))); return o }
  s.add('board', side(holes(fit(0.18), 0.032), -0.0195, -0.0005), std({ color: '#5d6b45', roughness: 0.7 }))
  for (const f of ['A', 'B'] as const) {
    const sg = f === 'A' ? 1 : -1, o = new THREE.Shape(); rim(0.18).forEach((q, i) => (i ? o.lineTo(sg * q.z, q.y) : o.moveTo(sg * q.z, q.y))); HOLES.forEach(([z, y]) => { const p = new THREE.Path(); p.absarc(sg * z, y, 0.032, 0, Math.PI * 2, true); o.holes.push(p) })
    const spec = SPEC(f, rim(0.2).map((q) => ({ h: sg * q.z, y: q.y }))); s.add('board', boardFace(o, spec, f), boardMat('board' + f, () => spec), { name: 'pcb' })
    mountBoard({ add: (g, m, o2) => s.add('board', g, m, o2), many: (g, m, l, c) => s.many('board', g, m, l, c) }, spec.comps, spec.arr, f, 'ic' + f)
  }
  const at = (_f: 'A', h: number, y: number, lift: number): V3 => [-0.02 - lift, y, h]
  s.many('board', box(0.052, 0.012, 0.064), tin, A.filter((k) => k.k === 'choke').flatMap((k) => [-1, 1].map((e): Inst => ({ p: at('A', k.h, k.y + e * k.b * 0.42, 0.005), s: [0.2, 1, k.w / 0.105] }))))

  /* —— 处理器：基板、镀镍加强框、裸片、去耦电容 —— */
  const { z: az, y: ay, s: as } = APU, ring = rz(az - 0.295, az + 0.295, ay - 0.295, ay + 0.295, 0.022); ring.holes.push(rz(az - 0.235, az + 0.235, ay - 0.235, ay + 0.235, 0.018) as THREE.Path)
  s.add('apu', side(rz(az - as / 2, az + as / 2, ay - as / 2, ay + as / 2, 0.014), -0.038, -0.024, 0.0015), std({ color: '#1d4a35', roughness: 0.42 })); s.add('apu', side(ring, -0.0475, -0.038, 0.002), std({ color: '#c9c5b8', metalness: 1, roughness: 0.3, roughnessMap: T.smudge() }))
  const die = T.dieMaps(), dm = s.add('apu', new THREE.PlaneGeometry(0.3, 0.235).rotateY(-Math.PI / 2).translate(-0.0486, ay, az), phys({ map: die.map, normalMap: die.normal, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.16, metalness: 0.85, iridescence: 0.7, iridescenceIOR: 1.7, iridescenceThicknessRange: [220, 560], clearcoat: 0.6, clearcoatRoughness: 0.05 })); dm.name = 'die'
  s.add('apu', side(rz(az - 0.155, az + 0.155, ay - 0.122, ay + 0.122, 0.003), -0.0482, -0.038, 0.0008), std({ color: '#4a4d55', metalness: 0.9, roughness: 0.2 })); s.add('apu', side(rz(az - 0.166, az + 0.166, ay - 0.133, ay + 0.133, 0.01), -0.0405, -0.038, 0.001), std({ color: '#0c0d10', roughness: 0.3 }))
  const dc: Inst[] = []; for (let i = 0; i < 17; i++) for (const e of [-1, 1]) for (const q of [0, 1]) dc.push({ p: [-0.0425, ay + e * (0.158 + q * 0.026), az - 0.176 + i * 0.022] }); for (let i = 0; i < 11; i++) for (const e of [-1, 1]) dc.push({ p: [-0.0425, ay - 0.12 + i * 0.024, az + e * 0.198], r: [Math.PI / 2, 0, 0] })
  s.many('apu', box(0.0085, 0.0115, 0.0092), mlcc, dc); s.many('apu', merge([box(0.0089, 0.0042, 0.0096, 0, 0.0072, 0), box(0.0089, 0.0042, 0.0096, 0, -0.0072, 0)]), tin, dc)
  const bga: Inst[] = []; for (let i = 0; i < 28; i++) for (let k = 0; k < 28; k++) bga.push({ p: [-0.0222, ay - 0.27 + i * 0.02, az - 0.27 + k * 0.02] }); s.many('apu', new THREE.SphereGeometry(0.0058, 6, 4), tin, bga)

  /* —— 内存 —— */
  const ramL = T.label('ram2', 384, 300, (g, w, h) => { g.fillStyle = '#17181a'; g.fillRect(0, 0, w, h); g.fillStyle = '#9ba1a8'; g.font = '600 44px "Barlow Condensed",Arial'; g.fillText('GDDR6  16Gb', 34, 96); g.font = '30px Consolas,monospace'; g.fillText('S6X16-HC18', 34, 148); g.fillText('2620  KOR', 34, 192); g.beginPath(); g.arc(34, 34, 11, 0, 7); g.fill() }), ramM = std({ map: ramL, roughness: 0.5 })
  s.add('ram', merge(RAM.map(([z, y]) => side(rz(z - 0.098, z + 0.098, y - 0.078, y + 0.078, 0.004), -0.05, -0.0265, 0.002, 3))), epoxy); s.add('ram', merge(RAM.map(([z, y]) => side(rz(z - 0.1, z + 0.1, y - 0.08, y + 0.08, 0.004), -0.0272, -0.0235))), std({ color: '#1d3a2c', roughness: 0.5 })); s.add('ram', merge(RAM.map(([z, y]) => new THREE.PlaneGeometry(0.186, 0.146).rotateY(-Math.PI / 2).translate(-0.0505, y, z))), ramM, { cast: false })
  s.many('ram', new THREE.SphereGeometry(0.0045, 5, 4), tin, RAM.flatMap(([z, y]) => Array.from({ length: 80 }, (_, i): Inst => ({ p: [-0.0215, y - 0.063 + Math.floor(i / 10) * 0.018, z - 0.081 + (i % 10) * 0.018] }))))

  /* —— M.2 固态硬盘 —— */
  const Y0 = 1.68, sp = rz(-0.42, 0.4, Y0 - 0.112, Y0 + 0.112, 0.006); sp.holes.push(circle(0.4, Y0, 0.028)); s.add('ssd', side(sp, 0.02, 0.028), std({ color: '#0c1420', roughness: 0.45 }))
  const nl = T.label('nand2', 512, 256, (g, w, h) => { g.fillStyle = '#17181a'; g.fillRect(0, 0, w, h); g.fillStyle = '#a4a9b0'; g.font = '600 46px "Barlow Condensed",Arial'; g.fillText('3D  NAND  512GB', 30, 104); g.font = '30px Consolas,monospace'; g.fillText('S-FLASH V8  26W18', 30, 158) }), ctl = T.label('ctl', 256, 256, (g, w, h) => { g.fillStyle = '#1a1b1e'; g.fillRect(0, 0, w, h); g.fillStyle = '#b1b6bc'; g.textAlign = 'center'; g.font = '700 44px "Barlow Condensed",Arial'; g.fillText('SAN-NVMe', 128, 118); g.font = '28px Consolas,monospace'; g.fillText('PCIe 4.0 x4', 128, 162) })
  const chips: [number, number, number, THREE.Texture][] = [[-0.22, 0.17, 0.16, ctl], [0.02, 0.2, 0.17, nl], [0.25, 0.2, 0.17, nl]]
  for (const [z, w, b, t] of chips) { s.add('ssd', side(rz(z - w / 2, z + w / 2, Y0 - b / 2, Y0 + b / 2, 0.004), 0.029, 0.043, 0.002, 3), epoxy); s.add('ssd', new THREE.PlaneGeometry(w - 0.01, b - 0.01).rotateY(Math.PI / 2).translate(0.0434, Y0, z), std({ map: t, roughness: 0.55 }), { cast: false }) }
  s.many('ssd', box(0.0012, 0.0052, 0.036), M.gold, Array.from({ length: 34 }, (_, i): Inst => ({ p: [0.0284, Y0 - 0.094 + i * 0.0057, -0.4], s: [1, i > 24 && i < 29 ? 0.001 : 0.72, 1] })))
  const sc: Inst[] = []; for (let i = 0; i < 9; i++) for (const e of [-1, 1]) sc.push({ p: [0.0325, Y0 - 0.08 + i * 0.02, -0.33 + (e > 0 ? 0 : -0.028)], r: [Math.PI / 2, 0, 0] }, { p: [0.0325, Y0 - 0.08 + i * 0.02, 0.137 + (e > 0 ? 0 : 0)] }); s.many('ssd', box(0.0085, 0.011, 0.009), mlcc, sc)

  /* —— 冲压屏蔽架：开窗、压筋、弹片、导热垫 —— */
  const pad = std({ color: '#9aa7b4', roughness: 0.92 })
  const plate = (id: string, x: number, win: THREE.Path[], sg: 1 | -1) => {
    const o = holes(fit(0.165), 0.03); o.holes.push(...win); for (let i = 0; i < 12; i++) for (let k = 0; k < 3; k++) if (zMax(3.02 + k * 0.05, 0.3) > -0.56 + i * 0.1) o.holes.push(circle(-0.56 + i * 0.1 + (k % 2) * 0.05, 3.02 + k * 0.05, 0.017))
    s.add(id, side(o, x - 0.003, x + 0.003, 0.001), sheet)
    const bead = (z0: number, z1: number, y0: number, y1: number, r: number) => { const q = rz(z0, z1, y0, y1, r); q.holes.push(rz(z0 + 0.02, z1 - 0.02, y0 + 0.02, y1 - 0.02, Math.max(0.002, r - 0.02)) as THREE.Path); return side(q, sg > 0 ? x + 0.002 : x - 0.009, sg > 0 ? x + 0.009 : x - 0.002, 0.003) }; s.add(id, merge([bead(-0.82, 0.82, 1.74, 1.94, 0.03), bead(-0.82, -0.62, 2.05, 2.95, 0.04), bead(-0.6, 0.66, 0.28, 0.42, 0.04)]), sheet)
    const fl = rim(0.166), clip: Inst[] = []; let a = 0; fl.forEach((p, i) => { const n = fl[(i + 1) % fl.length], d = Math.hypot(n.z - p.z, n.y - p.y); a += d; if (a < 0.11) return; a = 0; clip.push({ p: [x + sg * 0.013, p.y, p.z], r: [Math.atan2(n.z - p.z, n.y - p.y), 0, 0] }) }); s.many(id, box(0.026, 0.085, 0.005), sheet, clip)
    s.many(id, cyl(0.03, 0.014, 24), tin, HOLES.map(([z, y]): Inst => ({ p: [x + sg * 0.01, y, z], r: [0, 0, Math.PI / 2] }))); s.many(id, box(0.004, 0.034, 0.007), M.black, HOLES.flatMap(([z, y]) => [0, 1].map((k): Inst => ({ p: [x + sg * 0.0165, y, z], r: [k * Math.PI / 2 + 0.4, 0, 0] }))))
  }
  plate('shieldL', -0.066, [rz(-0.46, 0.22, 2.08, 2.76, 0.03) as THREE.Path, rz(0.46, 0.84, 1.62, 2.56, 0.03) as THREE.Path, rz(-0.58, 0.56, 0.5, 1.6, 0.3) as THREE.Path], -1)
  plate('shieldR', 0.078, [rz(-0.5, 0.5, 1.5, 1.7 + 0.02, 0.03) as THREE.Path, rz(-0.5, 0.6, 0.52, 1.36, 0.08) as THREE.Path, rz(-0.42, 0.18, 2.12, 2.72, 0.05) as THREE.Path], 1)
  s.add('shieldL', merge(RAM.map(([z, y]) => side(rz(z - 0.085, z + 0.085, y - 0.065, y + 0.065, 0.006), -0.0628, -0.0535, 0.002, 3))), pad)

  /* —— 散热器：折边鳍片随机身弧度收短，五根热管贯穿 —— */
  const fins: Inst[] = [], lips: Inst[] = []; for (let i = 0; i < 84; i++) { const y = 1.72 + i * 0.0182, z1 = Math.min(0.82, zMax(y + 0.02, 0.2)), z0 = -0.82; if (z1 < 0.1) continue; fins.push({ p: [-0.176, y, (z0 + z1) / 2], s: [1, 1, z1 - z0] }); lips.push({ p: [-0.176, y + 0.008, z0] }, { p: [-0.176, y + 0.008, z1] }) }
  const yT = fins[fins.length - 1].p[1]; s.many('heatsink', box(0.186, 0.0032, 1), M.alu, fins, true); s.many('heatsink', box(0.186, 0.015, 0.0035), M.alu, lips, true)
  s.add('heatsink', side(rz(az - 0.3, az + 0.3, ay - 0.3, ay + 0.3, 0.02), -0.083, -0.071, 0.002), M.copper); s.add('heatsink', side(rz(az - 0.17, az + 0.17, ay - 0.14, ay + 0.14, 0.006), -0.0715, -0.066, 0.001), std({ color: '#d9d6cf', metalness: 1, roughness: 0.16 }))
  const pipe = std({ color: '#c98055', metalness: 1, roughness: 0.27, roughnessMap: T.smudge() })
  ;[-0.68, -0.5, -0.32, 0.3, 0.52].forEach((e, i) => { const z = az - 0.2 + i * 0.1, top = Math.min(yT - 0.04, 3.16); s.add('heatsink', new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(-0.092, ay - 0.28, z), V(-0.092, ay + 0.24, z), V(-0.105, ay + 0.42, lerp(z, e, 0.35)), V(-0.15, top - 0.02, lerp(z, e, 0.82)), V(-0.205, top - 0.14, e), V(-0.212, 2.5, e), V(-0.212, 1.69, e)], false, 'centripetal'), 72, 0.027, 14), pipe); s.add('heatsink', new THREE.SphereGeometry(0.027, 14, 8).scale(1, 1.5, 1).translate(-0.212, 1.69, e), pipe); s.add('heatsink', new THREE.CylinderGeometry(0.027, 0.012, 0.05, 14).translate(-0.092, ay - 0.3, z), pipe) })
  { const tp = rz(-0.82, zMax(yT + 0.02, 0.22), yT + 0.006, yT + 0.014); void tp; s.add('heatsink', merge([box(0.196, 0.006, 1.66, -0.176, 1.712, 0), box(0.196, 0.006, zMax(yT, 0.2) + 0.83, -0.176, yT + 0.012, (zMax(yT, 0.2) - 0.83) / 2), box(0.196, 0.07, 0.006, -0.176, 1.745, 0.832), box(0.196, 0.07, 0.006, -0.176, 1.745, -0.832)]), sheet) }
  const spr: Inst[] = [[az - 0.36, ay - 0.36], [az + 0.36, ay - 0.36], [az - 0.36, ay + 0.36], [az + 0.36, ay + 0.36]].map(([z, y]) => ({ p: [-0.075, y, z], r: [0, 0, Math.PI / 2] as V3 })); s.many('heatsink', cyl(0.02, 0.03, 18), tin, spr); s.add('heatsink', merge([[-1, -1], [1, 1], [-1, 1], [1, -1]].map(([a, b]) => box(0.006, 0.06, 0.2, -0.077, ay + b * 0.33, az + a * 0.33).rotateX(0))), sheet)

  /* —— 离心风扇：19 片增厚前弯叶片、收口导风圈、减震脚 —— */
  const FY = 0.96, FZ = -0.02, house = rz(-0.8, 0.8, 0.27, 1.66, 0.26); house.holes.push(circle(FZ, FY, 0.61)); s.add('fan', side(house, -0.272, -0.095, 0.012, 24), plastic)
  s.add('fan', merge([new THREE.TorusGeometry(0.612, 0.016, 12, 96).rotateY(Math.PI / 2).translate(-0.27, FY, FZ), new THREE.TorusGeometry(0.68, 0.006, 8, 96).rotateY(Math.PI / 2).translate(-0.272, FY, FZ)]), plastic)
  const mount = new THREE.Shape(); mount.absarc(-FZ, FY, 0.62, 0, Math.PI * 2, false); for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2, p = new THREE.Path(); p.absarc(-FZ, FY, 0.57, a + 0.12, a + 1.45, false); p.absarc(-FZ, FY, 0.2, a + 1.25, a + 0.32, true); mount.holes.push(p) } s.add('fan', side(mount, -0.107, -0.095, 0.002, 24), plastic)
  const fan = new THREE.Group(); fan.position.set(-0.185, FY, FZ); s.g('fan').add(fan)
  const bs = new THREE.Shape(), arc = (t: number, o: number) => { const rad = lerp(0.19, 0.562, t), a = 0.62 * t * t + 0.12 * t + o / rad; return [Math.cos(a) * rad, Math.sin(a) * rad] as const }
  for (let i = 0; i <= 14; i++) { const [x, y] = arc(i / 14, 0.011 * Math.sin(Math.PI * Math.min(1, 0.25 + (i / 14) * 0.7))); i ? bs.lineTo(x, y) : bs.moveTo(x, y) } for (let i = 14; i >= 0; i--) bs.lineTo(...arc(i / 14, -0.007)); bs.closePath()
  const bg = new THREE.ExtrudeGeometry(bs, { depth: 0.13, bevelEnabled: true, bevelSize: 0.0025, bevelThickness: 0.0025, bevelSegments: 2, curveSegments: 4 }).translate(0, 0, -0.065).rotateY(Math.PI / 2), fanM = phys({ color: '#202226', roughness: 0.42, clearcoat: 0.15, normalMap: T.satinNormal(), normalScale: new THREE.Vector2(0.15, 0.15) }), bl = new THREE.InstancedMesh(bg, fanM, 19), o3 = new THREE.Object3D()
  for (let i = 0; i < 19; i++) { o3.rotation.set((i / 19) * Math.PI * 2, 0, 0); o3.updateMatrix(); bl.setMatrixAt(i, o3.matrix) } bl.castShadow = bl.receiveShadow = true; fan.add(bl)
  const lathe = (p: [number, number][], n = 72) => new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), n).rotateZ(Math.PI / 2)
  const hub = new THREE.Mesh(merge([lathe([[0.001, 0.082], [0.12, 0.082], [0.168, 0.076], [0.19, 0.058], [0.2, 0.02], [0.215, -0.045], [0.24, -0.062], [0.575, -0.066], [0.575, -0.072], [0.001, -0.072]]), lathe([[0.553, 0.066], [0.572, 0.066], [0.572, 0.05], [0.553, 0.05], [0.553, 0.066]])]), fanM); hub.castShadow = hub.receiveShadow = true; fan.add(hub)
  const fl = new THREE.Mesh(new THREE.CircleGeometry(0.115, 48).rotateY(-Math.PI / 2).translate(-0.0826, 0, 0), std({ roughness: 0.35, map: T.label('fanl2', 320, 320, (g) => { g.fillStyle = '#c9ccd0'; g.fillRect(0, 0, 320, 320); g.fillStyle = '#15171a'; g.textAlign = 'center'; g.font = '700 48px "Barlow Condensed",Arial'; g.fillText('SAN COOLING', 160, 122); g.font = '26px Consolas,monospace'; g.fillText('S-FAN 19B  DC12V', 160, 166); g.fillText('2.4A  LOT 2620', 160, 200); g.fillRect(90, 222, 140, 3); g.font = '20px Consolas,monospace'; g.fillText('BRUSHLESS', 160, 250) }) })); fan.add(fl)
  const FS: [number, number][] = [[-0.71, 0.36], [0.71, 0.36], [-0.71, 1.57], [0.71, 1.57]]; s.many('fan', cyl(0.042, 0.02, 24), M.rubber, FS.map(([z, y]): Inst => ({ p: [-0.274, y, z], r: [0, 0, Math.PI / 2] }))); s.many('fan', cyl(0.024, 0.03, 20), tin, FS.map(([z, y]): Inst => ({ p: [-0.278, y, z], r: [0, 0, Math.PI / 2] }))); s.many('fan', box(0.004, 0.028, 0.006), M.black, FS.flatMap(([z, y]) => [0, 1].map((k): Inst => ({ p: [-0.2935, y, z], r: [k * Math.PI / 2 + 0.3, 0, 0] }))))
  ;[M.black, M.red, M.yellow, M.wire].forEach((m, i) => s.add('fan', new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(-0.11, 1.35, 0.6 + i * 0.014), V(-0.088, 1.42, 0.68 + i * 0.012), V(-0.075, 1.34, 0.735 + i * 0.008), V(-0.07, 1.215 - i * 0.022, 0.742)]), 28, 0.0065, 7), m)); s.add('fan', box(0.03, 0.105, 0.05, -0.074, 1.2, 0.742), nylon)

  /* —— 电源：阻燃塑壳、长条散热孔、铭牌、插片 —— */
  const PZ = 0.62, pz = rz(-0.84, PZ, 2.0, 3.12, 0.05), slots: THREE.Path[] = []; for (let i = 0; i < 17; i++) slots.push(rz(-0.72 + i * 0.075, -0.695 + i * 0.075, 2.08, 2.26, 0.012) as THREE.Path); pz.holes.push(...slots)
  s.add('psu', side(rz(-0.835, PZ - 0.005, 2.005, 3.115, 0.045), 0.092, 0.25, 0.004), std({ color: '#050506', roughness: 0.95 })); s.add('psu', side(pz, 0.245, 0.262, 0.004), plastic); { const f2 = rz(-0.84, PZ, 2.0, 3.12, 0.05); f2.holes.push(rz(-0.822, PZ - 0.018, 2.018, 3.102, 0.034) as THREE.Path); s.add('psu', side(f2, 0.09, 0.25, 0.003), plastic) }
  const back = rz(-0.84, PZ, 2.0, 3.12, 0.05); for (let i = 0; i < 12; i++) for (let k = 0; k < 6; k++) back.holes.push(circle(-0.7 + i * 0.1 + (k % 2) * 0.05, 2.3 + k * 0.12, 0.024)); s.add('psu', side(back, 0.086, 0.094, 0.002, 6), sheet)
  const psuL = T.label('psu2', 900, 560, (g, w, h) => { g.fillStyle = '#d7d8d8'; g.fillRect(0, 0, w, h); g.strokeStyle = '#15171a'; g.lineWidth = 3; g.strokeRect(14, 14, w - 28, h - 28); g.fillStyle = '#15171a'; g.font = '700 62px "Barlow Condensed",Arial'; g.fillText('AC ADAPTER  S-ADP400', 44, 92); g.font = '500 29px Consolas,monospace'; ['INPUT  100-240V~  3.2A  50/60Hz', 'OUTPUT DC 12.1V  28A  /  DC 5V  1.5A', 'EFFICIENCY 94%    CLASS I', 'INTERNAL USE ONLY · 学习作品模型'].forEach((t, i) => g.fillText(t, 44, 152 + i * 42)); g.fillRect(44, 312, w - 88, 3); g.fillStyle = '#c99a1c'; g.beginPath(); g.moveTo(108, 342); g.lineTo(184, 474); g.lineTo(32, 474); g.fill(); g.fillStyle = '#15171a'; g.font = '700 88px Arial'; g.fillText('!', 94, 460); g.font = '600 34px "Microsoft YaHei"'; g.fillText('内有高压  请勿打开', 216, 398); g.font = '26px "Microsoft YaHei"'; g.fillText('断电后仍可能残留电荷', 216, 444); const r = rng(4); for (let i = 0; i < 90; i++) if (r() < 0.55) g.fillRect(560 + i * 3.3, 350, 2.5, 92); g.font = '22px Consolas,monospace'; g.fillText('S0400 2620 88417', 570, 472) })
  s.add('psu', new THREE.PlaneGeometry(0.96, 0.6).rotateY(Math.PI / 2).translate(0.2632, 2.7, -0.14), std({ map: psuL, roughness: 0.55 }), { cast: false })
  s.add('psu', merge([box(0.07, 0.34, 0.1, 0.088, 2.2, -0.56), box(0.09, 0.1, 0.24, 0.16, 1.96, 0.2)]), nylon); s.many('psu', cyl(0.026, 0.012, 20), tin, [[-0.78, 2.06], [PZ - 0.06, 2.06], [-0.78, 3.06], [PZ - 0.06, 3.06]].map(([z, y]): Inst => ({ p: [0.264, y, z], r: [0, 0, Math.PI / 2] })))
  return { fan }
}
