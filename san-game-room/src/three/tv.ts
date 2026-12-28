// 65 英寸 OLED 电视（1 单位 = 10 厘米）。屏幕是一块“打孔”材质：画布在此处透明，露出后方实时运行的系统与游戏画面，
// 只叠加玻璃反射；镜面地面、环境光与墙面光晕使用从真实画面采样的 16×9 低分辨率光色。
import * as THREE from 'three'
import { box, cyl, merge, roundedShape, slab } from './geometry'
import { Jacks, dome, extr, jackShape, rrShape, screwGeo, skirt, tub, type JackKind, type RR } from './ports'
import { buildTvInside, type Out } from './tvinside'
import { rng } from '../core/util'
import { giUniforms } from './gi'
import { common, phys, std } from './mats'
import * as T from './tex'
import { PartSet, V, highlighter, type PartInfo, type Teardown } from './part'
import { colors, host } from '../games/host'
import { artURL } from '../games/art'

export const SCR = { w: 14.39, h: 8.094 }
const W = SCR.w + 0.12, HH = SCR.h + 0.12, CY = SCR.h / 2 + 0.86
export const TV_PARTS: PartInfo[] = [
  { id: 'glass', zh: '黑色玻璃盖板', en: 'Cover Glass', role: '低反射镀膜玻璃，保护面板并让熄屏时呈现深邃的黑色。', where: '电视最前方', ex: [0, 0, 9.2], win: [0, 0.4] },
  { id: 'panel', zh: 'OLED 自发光面板', en: 'OLED Panel', role: '每个像素独立发光，无需背光，因此可以做到纯黑与极薄。', where: '玻璃后方', ex: [0, 0, 5.6], win: [0.05, 0.5] },
  { id: 'frame', zh: '超窄金属边框', en: 'Metal Bezel', role: '拉丝铝合金边框，亮边倒角，单边只有 6 毫米。', where: '四周边缘', ex: [0, 0, 7.5], win: [0.02, 0.45] },
  { id: 'plate', zh: '金属背板', en: 'Heat Spreader', role: '一次冲压成型的镀锌钢板，加强筋与穿孔兼顾强度和散热。', where: '面板后方', ex: [0, 0, 2.4], win: [0.1, 0.55] },
  { id: 'tcon', zh: '主板与时序控制板', en: 'Main & T-CON Board', role: '左侧主板处理信号与画质，右侧为电源板，中间的时序板用排线逐行驱动面板。', where: '机身下半部', ex: [0, 0, -1.6], win: [0.2, 0.65] },
  { id: 'speaker', zh: '内置扬声器', en: 'Speakers', role: '左右两只独立音腔，各含两枚椭圆中低音单元与一枚高音单元。', where: '机身下方两侧', ex: [0, -0.4, -3.4], win: [0.2, 0.65] },
  { id: 'back', zh: '后壳', en: 'Rear Cover', role: '上薄下厚的一体后壳：散热长孔、凹陷接口仓、壁挂螺孔与电源仓。', where: '电视背面', ex: [0, 0, -7.4], win: [0.1, 0.6] },
  { id: 'stand', zh: '金属底座', en: 'Metal Stand', role: '拉丝铝板配带走线孔的立柱，底部有防滑垫。', where: '电视下方', ex: [0, -0.5, 0.6], win: [0, 0.35] },
]
/** 画面光色：游戏运行时由游戏实时上报；系统界面则取当前高亮游戏的插画 */
export const light = {
  tex: new THREE.DataTexture(new Uint8Array(16 * 9 * 4).fill(255), 16, 9, THREE.RGBAFormat),
  avg: new THREE.Color(), lum: 0, cur: new Float32Array(16 * 9 * 3), want: new Float32Array(16 * 9 * 3),
}
light.tex.colorSpace = THREE.SRGBColorSpace; light.tex.minFilter = light.tex.magFilter = THREE.LinearFilter; light.tex.needsUpdate = true
const arts = new Map<string, Uint8ClampedArray | null>()
function artColors(id: string) {
  if (!arts.has(id)) {
    arts.set(id, null)
    const im = new Image()
    im.onload = () => { const [c, g] = T.canvas(16, 9); g.filter = 'blur(.4px)'; g.drawImage(im, 0, 0, 16, 9); arts.set(id, g.getImageData(0, 0, 16, 9).data); c.width = 0 }
    im.src = artURL(id, 'wide')
  }
  return arts.get(id)!
}
export function updateLight(mode: 'game' | 'os' | 'dim' | 'off', heroId: string, bright: number, dt: number) {
  const w = light.want, d = light.tex.image.data as unknown as Uint8Array, a = mode === 'os' || mode === 'dim' ? artColors(heroId) : null
  void host
  for (let i = 0; i < 144; i++) for (let c = 0; c < 3; c++) {
    const k = i * 3 + c
    w[k] = mode === 'off' ? 0 : mode === 'game' ? colors.data[k] : a ? a[i * 4 + c] * (mode === 'dim' ? 0.12 : 0.55) + (mode === 'dim' ? 3 : 10) : 8
  }
  const f = 1 - Math.exp(-(mode === 'game' ? 14 : 5) * dt)
  let r = 0, g = 0, b = 0
  for (let y = 0; y < 9; y++) for (let x = 0; x < 16; x++) {
    const i = y * 16 + x, o = ((8 - y) * 16 + x) * 4
    for (let c = 0; c < 3; c++) { const k = i * 3 + c; light.cur[k] += (w[k] * bright - light.cur[k]) * f; d[o + c] = light.cur[k] }
    r += light.cur[i * 3]; g += light.cur[i * 3 + 1]; b += light.cur[i * 3 + 2]
  }
  light.tex.needsUpdate = true
  light.avg.setRGB(r / 144 / 255, g / 144 / 255, b / 144 / 255, THREE.SRGBColorSpace)
  light.lum = Math.max(light.avg.r, light.avg.g, light.avg.b)
}

export interface TvModel extends Teardown { set: PartSet; screen: THREE.Mesh; anchor: THREE.Object3D; holeU: Record<string, THREE.IUniform>; mount(wall: boolean): void; ports: { hdmi: THREE.Vector3; ac: THREE.Vector3 }; setShot(t: THREE.Texture | null): void; mainCam: THREE.Camera | null }
export function buildTv(): TvModel {
  const root = new THREE.Group(), s = new PartSet(root, TV_PARTS), M = common()
  /** “从背后看”的坐标系：u 向右、y 向上、d 向后。所有背部零件都在这里建模，再整体转过去 */
  const BK = new THREE.Matrix4().makeRotationY(Math.PI), im = new THREE.Matrix4(), R90 = Math.PI / 2
  const bk = (id: string): Out => ({ add: (g, m, o) => s.add(id, g.applyMatrix4(BK), m, o), many: (g, m, l, c) => { const x = s.many(id, g, m, l, c); for (let i = 0; i < x.count; i++) { x.getMatrixAt(i, im); x.setMatrixAt(i, im.premultiply(BK)) } x.computeBoundingSphere(); return x } })
  /* —— 边框：前唇 + 亮边倒角 + 环形细缝 + 侧围，不是一整圈方条 —— */
  const lines = T.once('hairline', () => { const N = 512, r = rng(63), [c, g] = T.canvas(N, N); for (let y = 0; y < N; y++) { const v = 118 + r() * 34; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, y, N, 1) } g.globalAlpha = 0.3; for (let i = 0; i < 1500; i++) { const v = r() * 255; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(r() * N, r() * N, 80 + r() * 300, 1) } const t = T.tex(T.normalFrom(c, 0.9), false, true); t.repeat.set(1.3, 1.3); t.anisotropy = 16; return t })
  const alu = phys({ color: '#6b6e74', metalness: 1, roughness: 0.27, normalMap: lines, normalScale: new THREE.Vector2(0.18, 0.18) }), bright = std({ color: '#85888e', metalness: 1, roughness: 0.34 })
  const ring = (w: number, h: number, r: number, w2: number, h2: number, r2: number) => { const q = roundedShape(w, h, r, 0, CY); q.holes.push(roundedShape(w2, h2, r2, 0, CY)); return q }
  s.add('frame', extr(ring(W - 0.012, HH - 0.012, 0.062, SCR.w + 0.02, SCR.h + 0.02, 0.022), -0.02, 0.0118, 0, 10), alu)
  s.add('frame', skirt({ w: W, h: HH, r: 0.07, y: CY }, { w: W - 0.014, h: HH - 0.014, r: 0.063, y: CY }, [[0, -0.022], [0, 0.0035], [0.25, 0.0075], [1, 0.0118]], 12), bright)
  s.add('frame', extr(ring(W - 0.03, HH - 0.03, 0.055, SCR.w + 0.03, SCR.h + 0.03, 0.02), -0.032, -0.019, 0, 10), M.blackMatte, { cast: false })
  s.add('frame', extr(ring(W, HH, 0.07, W - 0.05, HH - 0.05, 0.045), -0.066, -0.031, 0.003, 10), alu)
  s.add('frame', extr(ring(SCR.w + 0.022, SCR.h + 0.022, 0.024, SCR.w - 0.006, SCR.h - 0.006, 0.012), -0.02, 0.0114, 0, 8), M.rubber, { cast: false }) // 玻璃与金属之间的密封胶条
  s.add('frame', slab({ w: 0.62, d: 0.075, r: 0.03, y0: 0, y1: 0.05, rb: 0.018 }).translate(0, CY - HH / 2 - 0.049, -0.03), M.black); s.add('frame', cyl(0.008, 0.004, 14).rotateX(R90).translate(0.2, CY - HH / 2 - 0.026, 0.0082), std({ color: '#3a0f0c', emissive: '#ff2a18', emissiveIntensity: 0.5, roughness: 0.3 })) // 红外接收与待机灯
  // 面板与像素结构
  const px = T.once('oledpx', () => { const [c, g] = T.canvas(64, 64); g.fillStyle = '#050506'; g.fillRect(0, 0, 64, 64); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = '#7a1616'; g.fillRect(x * 16 + 1, y * 16 + 1, 4, 12); g.fillStyle = '#177a25'; g.fillRect(x * 16 + 6, y * 16 + 1, 4, 12); g.fillStyle = '#1a2a9a'; g.fillRect(x * 16 + 11, y * 16 + 1, 4, 12) } const t = T.tex(c, true, true); t.repeat.set(240, 135); return t })
  s.add('panel', box(SCR.w, SCR.h, 0.02, 0, CY, -0.03), std({ color: '#0a0b0e', roughness: 0.35, metalness: 0.3 }), { cast: false })
  // 拆解时面板点亮一张渐变演示图，证明它是自发光面板
  const demo = T.label('oleddemo', 960, 540, (g, w, h) => {
    g.fillStyle = '#02030a'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'lighter'
    for (const [x, y, r, c] of [[0.2, 0.75, 0.62, '#0b3bd6'], [0.52, 0.42, 0.5, '#7a1fd0'], [0.8, 0.6, 0.55, '#0aa6b8'], [0.66, 0.16, 0.3, '#ff5a3c']] as [number, number, number, string][]) { const q = g.createRadialGradient(x * w, y * h, 0, x * w, y * h, r * w); q.addColorStop(0, c); q.addColorStop(1, '#0000'); g.globalAlpha = 0.62; g.fillStyle = q; g.fillRect(0, 0, w, h) }
    g.globalAlpha = 0.5; g.lineWidth = 2; for (let i = 0; i < 26; i++) { g.strokeStyle = `hsl(${200 + i * 5} 90% 65% / .35)`; g.beginPath(); for (let x = 0; x <= w; x += 12) g.lineTo(x, h * (0.5 + 0.012 * (i - 13)) + Math.sin(x / 150 + i * 0.13) * (26 + i * 3)); g.stroke() }
  })
  const sub = s.add('panel', new THREE.PlaneGeometry(SCR.w - 0.02, SCR.h - 0.02).translate(0, CY, -0.0185), phys({ map: px, roughness: 0.25, iridescence: 0.35, clearcoat: 0.12, specularIntensity: 0.4, emissive: '#ffffff', emissiveIntensity: 0.55, emissiveMap: demo }), { cast: false }); sub.name = 'subpixel'
  s.add('panel', merge([box(SCR.w * 0.96, 0.22, 0.008, 0, CY - SCR.h / 2 + 0.12, -0.046), ...Array.from({ length: 9 }, (_, i) => box(0.9, 0.5, 0.006, -5.6 + i * 1.4, CY - SCR.h / 2 + 0.4, -0.047))]), std({ color: '#a8702c', roughness: 0.4, metalness: 0.5 }))
  // 玻璃（拆解时可见的独立玻璃板）
  const pane = s.add('glass', box(SCR.w, SCR.h, 0.015, 0, CY, -0.004), phys({ color: '#0c0f14', roughness: 0.04, transparent: true, opacity: 0.55, clearcoat: 0.22, specularIntensity: 0.35 }), { cast: false }); pane.name = 'pane'
  /* —— 背板：冲压钢板。散热孔是真的穿孔，加强筋与凸台是冲压起伏 —— */
  const pw = SCR.w - 0.05, ph = SCR.h - 0.05, stamp = T.once('tvstamp', () => {
    const N = 2048, H = 1152, [c, g] = T.canvas(N, H), k = N / pw, X = (u: number) => (u + pw / 2) * k, Y = (y: number) => (CY + ph / 2 - y) * k, rr = (u: number, y: number, w: number, h: number, r: number, v: string) => { g.fillStyle = v; g.beginPath(); g.roundRect(X(u - w / 2), Y(y + h / 2), w * k, h * k, r * k); g.fill() }
    g.fillStyle = '#707070'; g.fillRect(0, 0, N, H); g.filter = 'blur(3px)'
    for (const y of [8.35, 7.2, 6.05]) for (let i = 0; i < 6; i++) rr(-5.75 + i * 2.3, y, 1.9, 0.75, 0.16, '#a4a4a4'); for (const u of [-6.55, 6.55]) for (let i = 0; i < 3; i++) rr(u, 1.9 + i * 1.35, 0.36, 1.1, 0.16, '#a4a4a4')
    for (const [u, y, w, h] of [[-3.55, 2.9, 3.62, 2.24], [3.55, 2.85, 3.72, 2.24], [0, 1.42, 3.42, 0.56], [0, 3.1, 2.5, 1.7]]) rr(u, y, w, h, 0.1, '#959595')
    g.lineWidth = 0.1 * k; g.strokeStyle = '#b4b4b4'; for (const [a, b, u, y] of [[-1.05, 2.4, 1.05, 3.8], [-1.05, 3.8, 1.05, 2.4]]) { g.beginPath(); g.moveTo(X(a), Y(b)); g.lineTo(X(u), Y(y)); g.stroke() }
    g.filter = 'none'; g.globalAlpha = 0.05; g.drawImage(T.noiseCanvas(512, 65, [2, 5, 11]), 0, 0, N, H); const t = T.tex(T.normalFrom(c, 5, false), false); t.anisotropy = 16; return t
  })
  const zinc = T.once('zinc', () => { const N = 1024, r = rng(17), [c, g] = T.canvas(N, N); g.fillStyle = '#c8c8c8'; g.fillRect(0, 0, N, N); for (let i = 0; i < 2600; i++) { const x = r() * N, y = r() * N, v = 176 + r() * 70; g.fillStyle = `rgba(${v},${v},${v},.5)`; g.beginPath(); for (let k = 0, a = r() * 6; k < 6; k++, a += 1.05) g.lineTo(x + Math.cos(a) * (8 + r() * 22), y + Math.sin(a) * (8 + r() * 22)); g.fill() } const t = T.tex(c, false, true); t.repeat.set(3, 1.7); return t })
  const planar = (g: THREE.BufferGeometry, w: number, h: number, cy: number) => { const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / w + 0.5, (p.getY(i) - cy) / h + 0.5); return g }
  const steel = std({ color: '#9fa3a8', metalness: 1, roughness: 0.5, roughnessMap: zinc, normalMap: stamp, normalScale: new THREE.Vector2(0.9, 0.9) }), sheet = roundedShape(pw, ph, 0.05, 0, CY), dot = (u: number, y: number, r: number) => { sheet.holes.push(new THREE.Path().absarc(u, y, r, 0, Math.PI * 2)) }
  for (let i = 0; i < 40; i++) for (let j = 0; j < 4; j++) dot(-5.85 + i * 0.3 + (j % 2) * 0.15 - 0.075, 5.02 + j * 0.13, 0.042); for (const u of [-1.75, 1.75]) for (const y of [2.3, 3.0, 3.7]) sheet.holes.push(roundedShape(0.1, 0.34, 0.05, u, y))
  const P = bk('plate'); P.add(planar(extr(sheet, 0.07, 0.088, 0, 5), pw, ph, CY), steel)
  // 正面：石墨导热膜、缓冲泡棉；背面：冲压散热孔、铜箔、螺柱、标签与线束卡扣
  const graphite = T.label('graphite', 1024, 576, (g, w, h) => { g.fillStyle = '#23262b'; g.fillRect(0, 0, w, h); for (let i = 0; i < 9000; i++) { const v = 26 + Math.random() * 30; g.fillStyle = `rgba(${v},${v + 2},${v + 6},.5)`; g.fillRect(Math.random() * w, Math.random() * h, 3, 1.4) } g.strokeStyle = '#0b0c0e'; g.lineWidth = 4; for (let x = 0; x <= 4; x++) g.strokeRect((x * w) / 4, 0, w / 4, h); g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke(); g.fillStyle = '#8b919b'; g.font = '600 20px "Barlow Condensed",sans-serif'; for (let x = 0; x < 4; x++) for (let y = 0; y < 2; y++) g.fillText('GRAPHITE 0.10 mm  ' + 'ABCDEFGH'[x + y * 4], (x * w) / 4 + 18, (y * h) / 2 + 32) })
  s.add('plate', new THREE.PlaneGeometry(SCR.w - 0.5, SCR.h - 0.5).translate(0, CY, -0.0585), std({ map: graphite, roughness: 0.5, metalness: 0.4 }))
  s.add('plate', merge([box(SCR.w - 0.16, 0.1, 0.014, 0, CY + SCR.h / 2 - 0.12, -0.056), box(SCR.w - 0.16, 0.1, 0.014, 0, CY - SCR.h / 2 + 0.12, -0.056), box(0.1, SCR.h - 0.3, 0.014, -SCR.w / 2 + 0.12, CY, -0.056), box(0.1, SCR.h - 0.3, 0.014, SCR.w / 2 - 0.12, CY, -0.056)]), M.rubber)
  P.add(merge([-5.9, 0, 5.9].map((u) => extr(roundedShape(0.3, 3.2, 0.03, u, 7.05), 0.088, 0.128, 0.01))), M.alu); P.many(screwGeo(0.05), M.steel, [-5.9, 0, 5.9].flatMap((u) => [5.6, 6.6, 7.5, 8.5].map((y) => ({ p: [u, y, 0.127] as [number, number, number] }))))
  P.many(screwGeo(0.055), M.steel, Array.from({ length: 26 }, (_, i) => ({ p: [-6.8 + (i % 13) * 1.133, CY + (i < 13 ? 3.92 : -3.92), 0.087] as [number, number, number], r: [0, 0, i * 0.7] as [number, number, number] })))
  P.add(new THREE.PlaneGeometry(1.7, 0.85).translate(-3.6, 6.62, 0.0895), std({ roughness: 0.6, color: '#c9cbce', map: T.label('platelabel', 512, 256, (g, w, h) => { g.fillStyle = '#f1f2f4'; g.fillRect(0, 0, w, h); g.fillStyle = '#15171b'; g.font = '700 34px "Barlow Condensed",sans-serif'; g.fillText('SAN DISPLAY  ·  WOLED 65', 26, 50); g.font = '500 22px "Barlow Condensed",sans-serif'; ['REAR CHASSIS  SGCC  T = 0.8 mm', 'REV C   2026-19', 'HANDLE BY EDGES ONLY'].forEach((x, i) => g.fillText(x, 26, 92 + i * 32)); for (let i = 0, x = 26; x < w - 40; i++) { const b = 2 + ((i * 7) % 5); if (i % 2) g.fillRect(x, 184, b, 52); x += b + 1 } }) }))
  P.add(merge([box(0.9, 0.5, 0.012, 1.4, 6.7, 0.094), box(0.9, 0.5, 0.012, 4.4, 6.7, 0.094)]), M.rubber); P.add(merge([box(3.2, 0.09, 0.004, 3.55, 1.72, 0.09), box(3.2, 0.09, 0.004, -3.55, 1.76, 0.09)]), M.copper)

  /* —— 主板、电源板、T-CON、扬声器 —— */
  buildTvInside(bk('tcon'), bk('speaker'))

  /* —— 后壳 —— */
  const BB = bk('back'), rib = T.once('tvrib', () => { const N = 256, [c, g] = T.canvas(N, N); g.fillStyle = '#8c8c8c'; g.fillRect(0, 0, N, N); for (let y = 0; y < N; y += 32) { const q = g.createLinearGradient(0, y, 0, y + 32); q.addColorStop(0, '#555'); q.addColorStop(0.16, '#a8a8a8'); q.addColorStop(0.84, '#a8a8a8'); q.addColorStop(1, '#555'); g.fillStyle = q; g.fillRect(0, y, N, 32) } g.globalAlpha = 0.16; g.drawImage(T.noiseCanvas(N, 66, [1, 2]), 0, 0); const t = T.tex(T.normalFrom(c, 1.1), false, true); t.repeat.set(4, 4); t.anisotropy = 16; return t })
  const abs = std({ color: '#34363a', roughness: 0.54, normalMap: T.satinNormal(), normalScale: new THREE.Vector2(0.45, 0.45), side: THREE.DoubleSide }), ribbed = std({ color: '#3a3c41', roughness: 0.46, normalMap: rib, normalScale: new THREE.Vector2(0.5, 0.5), side: THREE.DoubleSide }), seam = M.blackMatte
  const slim: RR = { w: W - 0.05, h: HH - 0.05, r: 0.05, y: CY }, slimT: RR = { w: W - 0.56, h: HH - 0.56, r: 0.12, y: CY }, lowB: RR = { w: 12.5, h: 4.72, r: 0.34, y: 3.27 }, lowT: RR = { w: 11.86, h: 3.94, r: 0.2, y: 3.09 }, D0 = 0.198, D1 = 0.47
  BB.add(skirt(slim, slimT, [[0, 0.06], ...dome(0.075, D0, 9)], 10), ribbed)
  { const f = rrShape(slimT); f.holes.push(rrShape({ ...lowB, w: lowB.w - 0.01, h: lowB.h - 0.01 })); BB.add(extr(f, D0 - 0.016, D0, 0, 14), ribbed) }
  { const q = rrShape({ ...lowB, w: lowB.w + 0.03, h: lowB.h + 0.03, r: 0.355 }); q.holes.push(rrShape({ ...lowB, w: lowB.w - 0.04, h: lowB.h - 0.04, r: 0.32 })); BB.add(extr(q, D0 - 0.006, D0 + 0.0012, 0, 14), seam, { cast: false }) }
  BB.add(skirt(lowB, lowT, [[0, D0 - 0.01], ...dome(D0 + 0.012, D1, 14)], 14), abs)
  // 平面部分：散热长孔、扬声器微孔、接口仓、VESA 孔全部是开在真实厚度板上的洞
  const face = rrShape(lowT), IO: RR = { w: 1.3, h: 1.92, r: 0.09, x: 4.86, y: 2.78 }, AC: RR = { w: 0.66, h: 0.5, r: 0.08, x: -4.98, y: 2.3 }, vesa: RR[] = [[-1.5, 2.12], [1.5, 2.12], [-1.5, 4.12], [1.5, 4.12]].map(([x, y]) => ({ w: 0.2, h: 0.2, r: 0.0995, x, y })), slot = (u: number, y: number, h: number) => { face.holes.push(roundedShape(0.034, h, 0.0169, u, y)) }
  for (const o of [IO, AC, ...vesa]) face.holes.push(rrShape(o)); for (let i = 0; i < 128; i++) slot(-5.4 + i * 0.085, 4.74, 0.34); for (let i = 0; i < 38; i++) { slot(-5.2 + i * 0.085, 4.28, 0.34); slot(2.06 + i * 0.085, 4.28, 0.34) }
  for (const sd of [-1, 1]) for (let i = 0; i < 34; i++) for (let j = 0; j < 5; j++) face.holes.push(new THREE.Path().absarc(sd * (2.55 + i * 0.075 + (j % 2) * 0.0375), 1.24 + j * 0.066, 0.02, 0, Math.PI * 2))
  BB.add(extr(face, D1 - 0.022, D1, 0, 4), abs)
  BB.add(merge([box(11.2, 0.95, 0.002, 0, 4.52, D1 - 0.034), box(3, 0.42, 0.002, -3.85, 1.38, D1 - 0.034), box(3, 0.42, 0.002, 3.85, 1.38, D1 - 0.034)]), std({ color: '#0a0a0b', roughness: 0.95, normalMap: T.satinNormal() }), { cast: false }) // 防尘网布
  const F0 = 0.29, floor = rrShape({ ...IO, w: IO.w - 0.05, h: IO.h - 0.05 }), acF = rrShape({ ...AC, w: AC.w - 0.05, h: AC.h - 0.05 }), J = new Jacks(), at = (u: number, y: number, d: number, rz = 0) => new THREE.Matrix4().makeRotationZ(rz).setPosition(u, y, d)
  const io: [JackKind, number, number, string, number?][] = [['hdmi', 4.56, 3.5, 'HDMI 1  4K120'], ['hdmi', 4.56, 3.26, 'HDMI 2  eARC'], ['hdmi', 4.56, 3.02, 'HDMI 3'], ['hdmi', 4.56, 2.78, 'HDMI 4'], ['usba', 4.56, 2.52, 'USB 1  5V 0.9A'], ['usba', 4.56, 2.3, 'USB 2'], ['lan', 5.2, 3.42, 'LAN'], ['opt', 5.2, 3.06, 'OPTICAL'], ['audio', 5.2, 2.76, '3.5 mm'], ['coax', 5.2, 2.36, 'ANT IN']]
  const cut = (host: THREE.Shape, k: JackKind, u: number, y: number, o: number) => { const c = Math.cos(o), n = Math.sin(o); host.holes.push(new THREE.Path(jackShape(k, k === 'coax' ? 0.013 : 0.007).getPoints(14).map((p) => new THREE.Vector2(u + p.x * c - p.y * n, y + p.x * n + p.y * c)))) }
  for (const [k, u, y] of io) { cut(floor, k, u, y, 0); J.put(k, at(u, y, F0 + 0.001), 0.115) } cut(acF, 'c7', AC.x!, AC.y!, 0); J.put('c7', at(AC.x!, AC.y!, F0 + 0.001), 0.13)
  BB.add(merge([tub(IO, D1, F0 - 0.01, 0.012, 0.012), tub(AC, D1, F0 - 0.01, 0.012, 0.012), ...vesa.map((o) => tub(o, D1, 0.3, 0.004, 0.01))]), abs); BB.add(merge([extr(floor, F0 - 0.014, F0, 0, 12), extr(acF, F0 - 0.014, F0, 0, 12)]), abs)
  for (const v of vesa) { const n = new THREE.Shape().absarc(v.x!, v.y!, 0.088, 0, Math.PI * 2); n.holes.push(new THREE.Path().absarc(v.x!, v.y!, 0.04, 0, Math.PI * 2)); BB.add(extr(n, 0.24, 0.33, 0.003, 18), M.gold, { cast: false }); BB.add(new THREE.CircleGeometry(0.042, 16).translate(v.x!, v.y!, 0.245), seam, { cast: false }) }
  J.flush((g, m, o) => BB.add(g, m, o))
  const silk = (k: string, o: RR, d: number, draw: (g: CanvasRenderingContext2D, X: (u: number) => number, Y: (y: number) => number, S: number) => void) => { const S = 760, x0 = o.x! - o.w / 2, y1 = o.y! + o.h / 2; BB.add(new THREE.PlaneGeometry(o.w, o.h).translate(o.x!, o.y!, d), std({ transparent: true, depthWrite: false, roughness: 0.6, color: '#c9ccd1', polygonOffset: true, polygonOffsetFactor: -2, map: T.label('silk' + k, Math.round(o.w * S), Math.round(o.h * S), (g) => { g.fillStyle = g.strokeStyle = '#fff'; draw(g, (u) => (u - x0) * S, (y) => (y1 - y) * S, S) }) }), { cast: false }) }
  silk('io', IO, F0 + 0.0016, (g, X, Y) => { g.textAlign = 'center'; g.lineWidth = 2; for (const [k, u, y, t] of io) { const dy = k === 'lan' ? 0.105 : k === 'coax' ? -0.115 : k === 'opt' ? 0.075 : k === 'audio' ? 0.055 : 0.056; g.font = '600 34px "Barlow Condensed",Arial'; g.fillText(t, X(u), Y(y + dy) + (dy < 0 ? 12 : -4)) } g.globalAlpha = 0.5; g.strokeRect(X(4.27), Y(3.62), 0.58 * 760, 1.0 * 760) })
  silk('ac', AC, F0 + 0.0016, (g, X, Y) => { g.textAlign = 'center'; g.font = '600 32px "Barlow Condensed",Arial'; g.fillText('AC IN  100–240V~', X(AC.x!), Y(AC.y! - 0.16)) })
  silk('logo', { w: 2.4, h: 0.5, r: 0, x: 0, y: 7.2 }, D0 + 0.001, (g, X, Y) => { g.textAlign = 'center'; g.globalAlpha = 0.62; g.font = '700 170px "Barlow Condensed",Arial'; (g as any).letterSpacing = '46px'; g.fillText('SAN', X(0.03), Y(7.12)) })
  BB.add(new THREE.PlaneGeometry(1.25, 0.8).translate(2.9, 2.75, D1 + 0.001), std({ roughness: 0.55, color: '#d5d6d8', map: T.label('rating', 800, 512, (g, w, h) => { g.fillStyle = '#17181b'; g.fillRect(0, 0, w, h); g.strokeStyle = '#8d9096'; g.lineWidth = 3; g.strokeRect(14, 14, w - 28, h - 28); g.fillStyle = '#d9dbdf'; g.font = '700 54px "Barlow Condensed",Arial'; g.fillText('SAN  OLED DISPLAY', 40, 82); g.font = '500 29px "Barlow Condensed","Microsoft YaHei UI",Arial'; ['MODEL  SD65-W26      SIZE  163 cm / 65"', 'AC 100–240 V~   50/60 Hz   2.6 A', '画面 3840 × 2160   120 Hz   HDR', '虚拟产品 · 个人学习作品 · 与任何厂商无关'].forEach((t, i) => g.fillText(t, 40, 138 + i * 44)); g.fillStyle = '#eceded'; g.fillRect(40, 338, 460, 122); g.fillStyle = '#111'; for (let i = 0, x = 54; x < 480; i++) { const b = 2 + ((i * 7) % 5); if (i % 2) g.fillRect(x, 350, b, 74); x += b + 1.5 } g.font = '600 24px Consolas,monospace'; g.fillText('S/N  SD65 2620 0042 1187', 58, 450); g.strokeStyle = '#d9dbdf'; g.lineWidth = 4; g.strokeRect(540, 342, 100, 112); g.beginPath(); g.moveTo(540, 454); g.lineTo(640, 342); g.stroke(); g.beginPath(); g.moveTo(720, 344); g.lineTo(776, 450); g.lineTo(664, 450); g.closePath(); g.stroke(); g.font = '700 60px Arial'; g.fillText('!', 710, 438) }) }), { cast: false })
  { const at2: [number, number, number][] = [[-5.6, 3.9, D1], [-5.6, 1.9, D1], [-0.9, 4.98, D1], [0.9, 4.98, D1], [-2.2, 2.9, D1], [2.05, 2.0, D1], [5.72, 3.98, D1], [5.72, 1.55, D1], [-6.75, 8.3, D0], [0, 8.55, D0], [6.75, 8.3, D0], [-6.75, 5.6, D0], [6.75, 5.6, D0], [-6.75, 2, D0], [6.75, 2, D0]]; BB.many(screwGeo(0.052, 0.02), M.steelDark, at2.map((p, i) => ({ p: [p[0], p[1], p[2] - 0.008] as [number, number, number], r: [0, 0, i * 1.3] as [number, number, number] }))); BB.many(new THREE.TorusGeometry(0.064, 0.009, 8, 28), seam, at2.map((p) => ({ p: [p[0], p[1], p[2] - 0.003] as [number, number, number] }))) }
  // 内侧：加强筋与螺丝柱（拆开后从正面能看到）
  BB.add(merge([...Array.from({ length: 12 }, (_, i) => box(0.02, 2.5, 0.03, -6.05 + i * 1.1, 7.1, D0 - 0.03)), ...[6.1, 7.1, 8.1].map((y) => box(13, 0.02, 0.03, 0, y, D0 - 0.03)), ...Array.from({ length: 10 }, (_, i) => box(0.02, 3.6, 0.05, -5.4 + i * 1.2, 3.1, D1 - 0.06)).filter((_, i) => i !== 8 && i !== 9 && i !== 0)]), abs, { cast: false })
  BB.many(new THREE.CylinderGeometry(0.07, 0.085, 0.16, 18).rotateX(R90), abs, [[-5.6, 3.9], [-0.9, 4.98], [0.9, 4.98], [-2.2, 2.9], [2.05, 2.0]].map(([x, y]) => ({ p: [x, y, D1 - 0.1] as [number, number, number] })))

  /* —— 底座：拉丝铝板 + 带走线孔的立柱 + 防滑垫 —— */
  const brushed = phys({ color: '#8b8e93', metalness: 1, roughness: 0.32, normalMap: lines, normalScale: new THREE.Vector2(0.3, 0.3) }), top = (g: THREE.BufferGeometry) => { const p = g.attributes.position, u = g.attributes.uv, n = g.attributes.normal; for (let i = 0; i < p.count; i++) Math.abs(n.getY(i)) > 0.5 ? u.setXY(i, p.getX(i), p.getZ(i)) : u.setXY(i, p.getX(i) + p.getZ(i), p.getY(i)); return g }
  s.add('stand', top(slab({ w: 5.6, d: 2.5, r: 0.24, y0: 0.018, y1: 0.085, rt: [0.028, 0.02], rb: 0.006, seg: 14 })).translate(0, 0, 0.1), brushed); s.add('stand', slab({ w: 5.3, d: 2.2, r: 0.2, y0: 0, y1: 0.02 }).translate(0, 0, 0.1), M.rubber)
  const ST = bk('stand'), neck = new THREE.Shape(); neck.moveTo(-1.25, 0.08); neck.lineTo(1.25, 0.08); neck.bezierCurveTo(1.1, 0.12, 1.02, 0.24, 1.0, 0.42); neck.lineTo(0.96, 1.02); neck.lineTo(-0.96, 1.02); neck.lineTo(-1.0, 0.42); neck.bezierCurveTo(-1.02, 0.24, -1.1, 0.12, -1.25, 0.08); neck.holes.push(roundedShape(0.72, 0.2, 0.0995, 0, 0.42))
  ST.add(extr(neck, 0.21, 0.41, 0.016, 18), brushed); ST.add(skirt({ w: 0.72, h: 0.2, r: 0.0995, y: 0.42 }, { w: 0.68, h: 0.16, r: 0.0795, y: 0.42 }, [[0, 0.408], [0.4, 0.418], [1, 0.408], [1, 0.212]], 14), M.rubber); ST.add(slab({ w: 2.7, d: 0.46, r: 0.12, y0: 0.08, y1: 0.105, rt: 0.012 }).translate(0, 0, 0.31), M.steelDark); ST.many(screwGeo(0.05).rotateX(-R90), M.steel, [-1.18, 1.18].map((u) => ({ p: [u, 0.105, 0.31] as [number, number, number] })))
  // 壁挂支架：开槽钢轨 + 墙板
  const rail = (u: number) => { const q = roundedShape(0.36, 3.1, 0.04, u, 3.12); for (let i = 0; i < 11; i++) q.holes.push(roundedShape(0.07, 0.17, 0.034, u, 1.75 + i * 0.27)); return extr(q, 0.472, 0.5, 0.003) }, wp = roundedShape(4.4, 1.9, 0.06, 0, 3.2); for (let i = 0; i < 15; i++) for (const y of [2.5, 3.9]) wp.holes.push(roundedShape(0.17, 0.08, 0.039, -1.95 + i * 0.279, y)); wp.holes.push(roundedShape(3.6, 0.8, 0.08, 0, 3.2))
  const wall = new THREE.Mesh(merge([rail(-1.5), rail(1.5), ...[-1.5, 1.5].flatMap((u) => [box(0.03, 2.6, 0.09, u - 0.165, 3.12, 0.54), box(0.03, 2.6, 0.09, u + 0.165, 3.12, 0.54)]), extr(wp, 0.585, 0.615, 0.004), ...[2.38, 4.02].map((y) => box(4.4, 0.1, 0.05, 0, y, 0.575))]).applyMatrix4(BK), M.steelDark); wall.castShadow = true; wall.visible = false; root.add(wall)

  /* —— 实时画面打孔 —— */
  const holeU = { tLow: { value: light.tex }, tShot: { value: null as THREE.Texture | null }, mode: { value: 0 }, sheen: { value: 1 }, box: { value: 0 } }
  const holeM = phys({ color: '#000', roughness: 0.085, metalness: 0, clearcoat: 0, envMapIntensity: 0.9 })
  holeM.onBeforeCompile = (sh) => { giUniforms(sh);
    Object.assign(sh.uniforms, holeU)
    sh.vertexShader = 'varying vec2 vS; varying vec3 vL, vC;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = uv; vL = position; vC = cameraPosition - modelMatrix[3].xyz;')
    sh.fragmentShader = 'varying vec2 vS; varying vec3 vL, vC; uniform sampler2D tLow, tShot; uniform float mode, sheen, box;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 refl = min(outgoingLight, vec3(0.3)) * sheen; // 玻璃反射叠加在真实画面之上
      if (box > 0.0) { // 摄影棚：侧前方一块斜放的大柔光箱，按真实反射方向求交，转动时高光随视角滑动
        vec3 rd = normalize(vL - vC); float fr = 0.045 + 0.955 * pow(1.0 - clamp(-rd.z, 0.0, 1.0), 5.0); vec3 ph = vL + reflect(rd, vec3(0.0, 0.0, 1.0)) * (30.0 / max(-rd.z, 0.05));
        float sx = abs(ph.x) - 0.3 * (ph.y - 5.0), m = smoothstep(16.5, 19.5, sx) * (1.0 - smoothstep(30.0, 62.0, sx)) * smoothstep(-6.0, 2.0, ph.y) * (1.0 - smoothstep(20.0, 34.0, ph.y)); refl += vec3(0.95, 0.98, 1.0) * m * fr * box * (0.55 + 0.45 * smoothstep(-2.0, 16.0, ph.y));
      }
      if (mode > 1.5) gl_FragColor = vec4(refl + texture2D(tShot, vS).rgb, 1.0);
      else if (mode > 0.5) gl_FragColor = vec4(texture2D(tLow, vS).rgb * 1.5, 1.0);
      else gl_FragColor = vec4(refl, 0.0);
    `).replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', '')
  }
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(SCR.w, SCR.h).translate(0, CY, 0.0045), holeM)
  screen.name = 'screen'; screen.receiveShadow = false; root.add(screen)
  const anchor = new THREE.Object3D(); anchor.position.set(0, CY, 0.0045); root.add(anchor)
  const model: TvModel = {
    root, set: s, parts: s.parts, screen, anchor, holeU, mainCam: null, ports: { hdmi: V(-4.56, 3.5, -0.3), ac: V(4.98, 2.3, -0.3) }, center: V(0, CY, 0), radius: 8.3, spread: 5, lift: 0, highlight: highlighter(s.parts),
    mount(w) { s.g('stand').visible = !w; wall.visible = w }, setShot(t) { holeU.tShot.value = t },
  }
  // 倒影 / 环境采样时没有后方 DOM，用低分辨率光色代替；正式相机才打孔
  screen.onBeforeRender = (_g, _s, cam) => { holeU.mode.value = cam === model.mainCam ? (holeU.tShot.value ? 2 : 0) : 1 }
  return model
}
