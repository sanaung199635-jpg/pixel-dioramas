// 四套可切换的房间。单位 10 厘米；电视墙在 z=-24，落地窗在 x=-32，沙发面向 -z。
// 每块材料都来自扫描贴图或带微观起伏的注塑 / 釉面 / 金属，光照由离线烘焙的间接光 + 少量实时灯组成（见 gi.ts）。
import * as THREE from 'three'
import { cyl, slab } from './geometry'
import { common, glow, phys, std } from './mats'
import * as T from './tex'
import { Kit, bx, curtain, lathe, planks, sheet, type Appear, type V3 } from './kit'
import { City, type Outside } from './city'
import { Planar } from './env'
import { buildSofa } from './sofa'
import { V } from './part'
import { molded, noRect, pane, scan, textile, thin } from './surface'
import { amp, arcLamp, at, book, cabinet, downlights, face, freshCovers, glassTable, glaze, led, magazine, mug, picture, post, remote, rod, shelfBooks, speaker, subwoofer, vase, type Look } from './furniture'
import { giUniforms } from './gi'
import type { DayTime, EnvId } from '../core/store'
import { lerp, rng, smoother, range } from '../core/util'
export { buildDock, buildPlant, buildRack, buildSoundbar } from './furniture'

export const R = { x: 32, z0: -24, z1: 26, h: 28, table: 4.5 }
type L = { c: string; i: number }
/** 某个时段的灯光：sun / spot 为实时投影灯；A 室内灯、W 窗外天光为烘焙结果的亮度 */
interface Mood { sun: L & { p: V3 }; spot: L; A: number; W: L; envI: number; exposure: number; wb?: [number, number, number] }
export interface Spot { p: V3; d: V3; a0: number; a1: number; c: string; i: number; /** 直射由实时灯负责，烘焙只计反弹 */ live?: boolean }
/** 随画质变化的细节：三面平面镜的分辨率与地毯绒毛层数 */
export interface Detail { floor: number; table: number; window: number; pile: number }
export interface RoomSet {
  id: EnvId; group: THREE.Group; kit: Kit; city: City | null; mood: Mood; rgb: THREE.MeshBasicMaterial[]; lamps: { m: THREE.MeshBasicMaterial; k: number }[]
  planes: { p: Planar; hide: THREE.Object3D[] }[]; fire: V3 | null; tick: ((t: number) => void)[]; bloom: number; bake: { spots: Spot[]; sky: [V3, V3] }
  appear(t: number): void; setTime(t: DayTime): void; dispose(): void
}
const MOOD: Record<EnvId, Record<DayTime, Mood>> = {
  bangkok: {
    night: { sun: { c: '#8ea6e0', i: 0, p: [-60, 42, 16] }, spot: { c: '#ffedda', i: 1250 }, A: 1, W: { c: '#8fa6d8', i: 0.16 }, envI: 1, exposure: 1.36, wb: [0.86, 1, 1.28] },
    dusk: { sun: { c: '#ffb27c', i: 1.7, p: [-62, 13, 14] }, spot: { c: '#ffe6cc', i: 900 }, A: 0.8, W: { c: '#b9c0dc', i: 1.0 }, envI: 1, exposure: 1.12, wb: [0.94, 1, 1.16] },
    day: { sun: { c: '#fff0da', i: 5.5, p: [-52, 46, 22] }, spot: { c: '#fff0dd', i: 420 }, A: 0.3, W: { c: '#e8efff', i: 5.6 }, envI: 1, exposure: 1.04 },
  },
  white: {
    night: { sun: { c: '#a9bdf0', i: 0.35, p: [-60, 44, 14] }, spot: { c: '#fff1e0', i: 950 }, A: 1, W: { c: '#7f97d0', i: 0.2 }, envI: 1, exposure: 1.02, wb: [0.97, 1, 1.08] },
    dusk: { sun: { c: '#ffbe90', i: 1.8, p: [-62, 14, 16] }, spot: { c: '#fff1e2', i: 850 }, A: 0.72, W: { c: '#b9c2de', i: 1 }, envI: 1, exposure: 0.92 },
    day: { sun: { c: '#fff4e4', i: 5, p: [-52, 46, 24] }, spot: { c: '#ffffff', i: 420 }, A: 0.28, W: { c: '#eaf1ff', i: 4.2 }, envI: 1, exposure: 0.74 },
  },
  cyber: {
    night: { sun: { c: '#7f94e0', i: 0, p: [-60, 40, 10] }, spot: { c: '#fff0e0', i: 1900 }, A: 1.7, W: { c: '#7088d8', i: 1.5 }, envI: 1, exposure: 1.62, wb: [0.95, 1, 1.12] },
    dusk: { sun: { c: '#ffa680', i: 1.6, p: [-62, 14, 10] }, spot: { c: '#fff0e2', i: 1500 }, A: 1.35, W: { c: '#a6add4', i: 1.9 }, envI: 1, exposure: 1.45, wb: [0.96, 1, 1.08] },
    day: { sun: { c: '#dfe4ff', i: 3.4, p: [-54, 44, 16] }, spot: { c: '#eef0ff', i: 600 }, A: 0.3, W: { c: '#c3cdff', i: 2.4 }, envI: 1, exposure: 0.98 },
  },
  wood: {
    night: { sun: { c: '#9db6f4', i: 0.5, p: [-60, 34, 10] }, spot: { c: '#ffe2c2', i: 880 }, A: 0.95, W: { c: '#7f9ae6', i: 0.2 }, envI: 1, exposure: 1.12, wb: [0.95, 1, 1.12] },
    dusk: { sun: { c: '#ffc09a', i: 1.7, p: [-62, 15, 16] }, spot: { c: '#ffeedd', i: 800 }, A: 0.66, W: { c: '#a4b8ea', i: 1.7 }, envI: 1, exposure: 1.02, wb: [0.93, 1, 1.22] },
    day: { sun: { c: '#fff2dc', i: 5.4, p: [-52, 44, 24] }, spot: { c: '#ffeacb', i: 380 }, A: 0.25, W: { c: '#eaf3ff', i: 3.4 }, envI: 1, exposure: 0.84 },
  },
}
const V2 = (n: number) => new THREE.Vector2(n, n)
const rugTex = (key: string, w: number, h: number, d: (g: CanvasRenderingContext2D, w: number, h: number) => void) => T.once('rug' + key, () => { const [c, g] = T.canvas(w, h); d(g, w, h); return T.tex(c) })

/** 每套房间的材料表 */
interface Style extends Look { out: Outside | null; wall: THREE.Material; feature: THREE.Material; ceil: THREE.Material; base: THREE.Material; floor: THREE.MeshStandardMaterial; floorKind: 'planks' | 'slabs'; mull: THREE.Material; curtain: THREE.Material | null; glass: THREE.MeshPhysicalMaterial; rug: [string, THREE.Texture | null]; cup: string; bloom: number }
function style(id: EnvId): Style {
  const paper = std({ color: '#d9d2c2', roughness: 0.92 }), dark = molded('#0d0e10', 0.72), marble = (c: string) => { const m = phys({ color: c, map: T.marbleMap(), roughness: 0.24, roughnessMap: T.smudge(), clearcoat: 0.4, clearcoatRoughness: 0.12 }); m.userData.alb = new THREE.Color(c).multiplyScalar(0.72).toArray(); return m }
  const metal = (c: string, r: number) => scan('brushed', { to: c, rough: r, n: 0.7 }), ink = phys({ color: '#040506', roughness: 0.05, roughnessMap: T.smudge(), ior: 1.52 }), grille = scan('grille', { to: '#1b1c1e', n: 1.2 })
  const wall = (c: string) => scan('paint', { to: c, k: 1.5, rough: 0.88, n: 0.55 })
  if (id === 'white') {
    const lac = molded('#e4e5e6', 0.34, { n: 0.05, phys: { clearcoat: 0.35, clearcoatRoughness: 0.22 } }), ch = metal('#a9abae', 0.3)
    return { out: 'garden', wall: wall('#dcdcda'), feature: scan('cement', { to: '#cbcac6', k: 1.15, rough: 0.72, n: 0.24, soft: 0.6 }), ceil: wall('#e6e6e4'), base: lac, floor: scan('cement', { to: '#a6a5a2', k: 1.2, rough: 0.34, n: 0.1, soft: 0.6 }), floorKind: 'slabs', wood: lac, woodDark: lac, front: molded('#dfe0e1', 0.4, { n: 0.06 }), top: lac, metal: ch, accent: ch, box: lac, pot: glaze('#e8e6e2'), paper, dark, grille: scan('grille', { to: '#8e9094', n: 1.2 }), marble: marble('#e8e6e2'), mull: molded('#3a3c40', 0.5, { n: 0.1 }), curtain: textile('linen', '#dedad2', { thin: 0.46, k: 1.1, n: 0.6, double: true, sheen: 0.12, soft: 0.7 }), glass: ink, rug: ['#b9babc', null], cup: '#e9e7e2', bloom: 0.035 }
  }
  if (id === 'cyber') {
    const pc = molded('#1c1b1c', 0.46, { n: 0.2 }), mt = metal('#434140', 0.42)
    return { out: 'neon', wall: scan('cement', { to: '#55565b', k: 1.1, rough: 0.74, n: 0.36, soft: 0.65 }), feature: scan('cement', { to: '#4a4b50', k: 1.05, rough: 0.58, n: 0.26, soft: 0.65 }), ceil: wall('#26272b'), base: mt, floor: scan('cement', { to: '#46474b', k: 1.15, rough: 0.34, n: 0.2, soft: 0.65 }), floorKind: 'slabs', wood: pc, woodDark: pc, front: scan('walnut', { to: '#3a2d25', rough: 0.5, n: 1 }), top: molded('#111011', 0.3, { n: 0.05 }), metal: mt, accent: metal('#b0754c', 0.34), box: molded('#121112', 0.4, { n: 0.14 }), pot: dark, paper, dark, grille, marble: marble('#3a3c46'), mull: mt, curtain: null, glass: ink, rug: ['#55565c', rugTex('c', 1500, 1000, (g, w, h) => { g.fillStyle = '#74757c'; g.fillRect(0, 0, w, h); g.lineWidth = 5; for (let i = 0; i < 22; i++) for (let k = 0; k < 17; k++) { const x = i * 72 + (k % 2) * 36, y = k * 62; g.strokeStyle = (i * 7 + k * 3) % 11 === 0 ? '#c9764a' : (i * 5 + k) % 13 === 0 ? '#5f8fc4' : '#8a8784'; g.beginPath(); for (let a = 0; a < 7; a++) { const q = (a * Math.PI) / 3 + Math.PI / 6; g.lineTo(x + Math.cos(q) * 36, y + Math.sin(q) * 36) } g.stroke() } })], cup: '#24252c', bloom: 0.09 }
  }
  if (id === 'wood') {
    const oak = (c: string, r = 0.55) => scan('oak', { to: c, rot: true, rough: r }), br = metal('#a4814d', 0.36)
    return { out: 'garden', wall: wall('#c9c1b3'), feature: scan('brick', { k: 1.1, to: '#6e5648' }), ceil: wall('#d8d1c5'), base: oak('#94785a'), floor: scan('oakFloor', { to: '#8c7055', rough: 0.5, n: 0.8 }), floorKind: 'planks', wood: oak('#987a5b'), woodDark: oak('#6b5038'), front: oak('#8a6c4e'), top: oak('#a08263', 0.46), metal: metal('#4b4a48', 0.42), accent: br, box: oak('#7f6245', 0.5), pot: scan('cement', { to: '#8f5a44', k: 0.5, rough: 0.85, n: 0.5 }), paper, dark, grille: textile('knit', '#8d8272', { k: 0.4, n: 0.7 }), marble: marble('#cfc6b6'), mull: oak('#8a6d4e'), curtain: textile('linen', '#d3cbbb', { thin: 0.42, k: 1.1, n: 0.9, double: true, sheen: 0.2 }), glass: ink, rug: ['#ffffff', rugTex('k', 1500, 1000, (g, w2, h) => { g.fillStyle = '#5b3a35'; g.fillRect(0, 0, w2, h); const f = (m: number, c: string, lw: number) => { g.strokeStyle = c; g.lineWidth = lw; g.strokeRect(m, m, w2 - m * 2, h - m * 2) }; f(34, '#c9b592', 14); f(80, '#3f5865', 40); f(122, '#c9b592', 7); g.fillStyle = '#cdb083'; for (let i = 0; i < 18; i++) for (const y of [80, h - 80]) { g.save(); g.translate(80 + i * ((w2 - 160) / 17), y); g.rotate(0.785); g.fillRect(-11, -11, 22, 22); g.restore() } for (let i = 0; i < 9; i++) for (let k = 0; k < 5; k++) { g.save(); g.translate(230 + i * 130, 200 + k * 150); g.fillStyle = ['#c9b592', '#3f5865', '#9c5f42'][(i + k * 2) % 3]; for (let a = 0; a < 8; a++) { g.rotate(Math.PI / 4); g.fillRect(8, -5, 24, 10) } g.fillStyle = '#cdb083'; g.fillRect(-7, -7, 14, 14); g.restore() } })], cup: '#d8cdb8', bloom: 0.045 }
  }
  const wal = (c: string, r = 0.5) => scan('walnut', { to: c, rough: r, n: 0.9 })
  return { out: 'bangkok', wall: wall('#b9b4ac'), feature: scan('cement', { to: '#918d87', k: 1.12, rough: 0.76, n: 0.3, soft: 0.62 }), ceil: wall('#cdc9c2'), base: wal('#5e4635'), floor: scan('floor', { to: '#6e5643', rough: 0.52, n: 0.85 }), floorKind: 'planks', wood: wal('#77604b'), woodDark: wal('#544233'), front: wal('#6f5845', 0.54), top: wal('#7e6650', 0.44), metal: metal('#4d4e52', 0.4), accent: metal('#a5875c', 0.34), box: wal('#2c211b', 0.42), pot: scan('cement', { to: '#3a3a3c', k: 0.4, rough: 0.62, n: 0.5 }), paper, dark, grille, marble: marble('#d8d5cf'), mull: molded('#17181b', 0.42, { n: 0.2 }), curtain: textile('linen', '#a59a8a', { thin: 0.38, k: 1.1, n: 0.9, double: true, sheen: 0.2 }), glass: ink, rug: ['#8b8274', null], cup: '#dcd6ca', bloom: 0.045 }
}

/** 长绒地毯：十几层壳按绒束形状镂空，近看是一簇簇有高低的绒毛，远看自动过渡为实面 */
function pile(kit: Kit, color: string, map: THREE.Texture | null, w: number, d: number, z: number, layers: number) {
  const top = 0.12, H = 0.17, base = textile('rug', color === '#ffffff' ? '#7b4a38' : color, { k: 0.5, rough: 0.95 }); kit.add(base, slab({ w, d, r: 0.3, y0: 0.01, y1: top, rt: 0.05, seg: 6 }).translate(0, 0, z), ...[-1, 1].map((s) => bx(w - 0.4, 0.05, 0.05, 0, 0.09, z + s * (d / 2 + 0.005), { b: 0.02 })))
  const g = sheet(w - 0.14, d - 0.14, 0.5).rotateX(-Math.PI / 2), c = new THREE.Color(color), m = std({ color: c, roughness: 1, side: THREE.FrontSide }); if (map) { const t = map.clone(); t.repeat.set(1 / w, 1 / d); t.needsUpdate = true; m.map = t } m.userData.alb = map ? c.clone().multiply(new THREE.Color('#7f5348')).toArray() : c.toArray()
  m.onBeforeCompile = (s) => {
    giUniforms(s); s.vertexShader = 'varying float vLy; varying vec2 vPu;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvLy = (float(gl_InstanceID) + 1.0) / ${layers.toFixed(1)}; transformed.y += vLy * ${H}; vPu = position.xz;`)
    s.fragmentShader = `varying float vLy; varying vec2 vPu;
float ph(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float pn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(ph(i), ph(i + vec2(1, 0)), f.x), mix(ph(i + vec2(0, 1)), ph(i + vec2(1, 1)), f.x), f.y); }
` + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
{ vec2 q0 = vPu * 19.0; float w = max(length(dFdx(q0)), length(dFdy(q0))), nr = 1.0 - smoothstep(0.45, 1.3, w), sw = pn(vPu * 0.55 + 3.0) + 0.5 * pn(vPu * 1.7);
  vec2 q = q0 + (vec2(pn(vPu * 1.3), pn(vPu * 1.3 + 9.0)) - 0.5) * vLy * 3.2 + (vec2(pn(vPu * 7.0), pn(vPu * 7.0 + 5.0)) - 0.5) * vLy * 1.4;
  vec2 c = floor(q), f = fract(q) - 0.5; float a = ph(c), b = ph(c + 17.3), ht = 0.5 + 0.5 * ph(c + 41.7), k = vLy / ht; bool fine = nr > ph(c + 7.7);
  if (fine) { if (k > 1.0 || length(f - (vec2(a, b) - 0.5) * 0.42) > 0.6 * (1.0 - 0.62 * k * k)) discard; } else if (vLy > 0.62) discard;
  float sh = fine ? mix(0.32, 1.08, k) : 0.84; diffuseColor.rgb *= sh * (0.9 + 0.2 * a) * (0.86 + 0.2 * sw); }`)
  }
  m.customProgramCacheKey = () => 'pile' + layers; const im = new THREE.InstancedMesh(g, m, layers), I = new THREE.Matrix4(); for (let i = 0; i < layers; i++) im.setMatrixAt(i, I); im.position.set(0, top - 0.03, z); im.receiveShadow = true; im.castShadow = false; im.userData.shell = true; im.frustumCulled = false; kit.parts.get(kit.cur)!.group.add(im)
}

/** 壁炉内膛：熏黑的耐火砖、铁炉架、带树皮的劈柴、余烬，以及体积火焰（在炉膛的盒子里逐步采样噪声密度） */
function hearth(kit: Kit, iron: THREE.Material, tick: ((t: number) => void)[]): V3 {
  const soot = scan('brick', { to: '#2b211c', k: 0.9, rough: 0.95 }), u = { t: { value: 0 } }, NOISE = /* glsl */ `
float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float n3(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }`
  kit.add(soot, bx(0.3, 7.4, 10.9, 31.75, 3.9, -1, { s: 0.6 }), bx(3.6, 7.4, 0.3, 30.1, 3.9, -6.4, { s: 0.6 }), bx(3.6, 7.4, 0.3, 30.1, 3.9, 4.4, { s: 0.6 })); kit.add(scan('cement', { to: '#3a3532', k: 0.8, rough: 0.9, soft: 0.7 }), bx(4.7, 0.42, 10.9, 29.7, 0.21, -1, { s: 0.6 }))
  // 炉架：两根横梁、六根前端上翘的炉条
  for (const x of [28.7, 30.7]) kit.add(iron, rod([V(x, 0.95, -4.6), V(x, 0.95, 2.6)], 0.075, 8, 10)); for (let i = 0; i < 6; i++) { const z = -4.3 + i * 1.32; kit.add(iron, rod([V(31.1, 1.05, z), V(29.6, 1.02, z), V(28.5, 1.06, z), V(28.2, 1.35, z), V(28.16, 1.8, z)], 0.07, 22, 10)) } for (const x of [28.7, 30.7]) for (const z of [-4.2, 2.2]) kit.add(iron, rod([V(x, 0.42, z), V(x, 0.95, z)], 0.08, 4, 10))
  /** 会发红的表面：低处与裂缝里透出暗红，随时间明灭 */
  const ember = (m: THREE.Material, amt: number, low: number, high: number) => { m.onBeforeCompile = (s) => { giUniforms(s); s.uniforms.uT = u.t; s.vertexShader = 'varying vec3 vEw;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvec4 ew = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\new = instanceMatrix * ew;\n#endif\nvEw = (modelMatrix * ew).xyz;'); s.fragmentShader = `varying vec3 vEw; uniform float uT;${NOISE}\n` + s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ float a = n3(vEw * vec3(3.2, 3.2, 1.9)), b = n3(vEw * 8.5 + 5.0), c = 1.0 - abs(2.0 * n3(vEw * vec3(4.2, 4.2, 2.1) + 9.0) - 1.0); float lo = 1.0 - smoothstep(${low.toFixed(2)}, ${high.toFixed(2)}, vEw.y), k = smoothstep(.42, .8, a * .55 + b * .45 + lo * .3) * lo + smoothstep(.86, .98, c) * lo * .8; k *= .72 + .28 * sin(uT * 1.7 + a * 14.0); totalEmissiveRadiance += mix(vec3(1.0, .11, .012), vec3(1.0, .42, .09), k) * k * ${amt.toFixed(2)}; diffuseColor.rgb *= mix(1.0, .35, lo); }`) }; m.customProgramCacheKey = () => 'ember' + low; return m }
  // 劈柴：不规则的圆木，三根在下、两根斜搭在上
  const bark = ember(scan('plantBark', { to: '#4a382b', k: 0.8, n: 1.6 }), 0.9, 1.05, 1.95), cutM = ember(scan('oak', { to: '#8a6a4a', k: 0.4 }), 0.6, 1.0, 1.8), r = rng(41)
  const log = (a: THREE.Vector3, b: THREE.Vector3, rad: number) => { const L = a.distanceTo(b), g = new THREE.CylinderGeometry(rad, rad * 1.06, L, 40, 28, true), p = g.attributes.position, uv = g.attributes.uv, s0 = r() * 9, f = (an: number, y: number) => 1 + 0.07 * Math.sin(an * 2 + s0) + 0.045 * Math.sin(an * 5 + s0 * 2 + y * 0.7) + 0.022 * Math.sin(an * 13 + y * 1.6 + s0), q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()), M4 = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, V(1, 1, 1)); for (let i = 0; i < p.count; i++) { const an = Math.atan2(p.getZ(i), p.getX(i)), y = p.getY(i), k = f(an, y); p.setXYZ(i, p.getX(i) * k, y, p.getZ(i) * k); uv.setXY(i, uv.getX(i) * 3.2, y) } g.computeVertexNormals(); kit.add(bark, g.applyMatrix4(M4)); for (const e of [-1, 1]) { const c = new THREE.CircleGeometry(rad, 40), cp = c.attributes.position; for (let i = 1; i < cp.count; i++) { const an = -Math.atan2(cp.getY(i), cp.getX(i)), k = f(an, (e * L) / 2) * (e < 0 ? 1.06 : 1); cp.setXY(i, cp.getX(i) * k, cp.getY(i) * k) } c.rotateX(-Math.PI / 2); if (e < 0) c.rotateX(Math.PI); c.translate(0, (e * L) / 2, 0); kit.add(cutM, c.applyMatrix4(M4)) } }
  log(V(29.0, 1.62, -4.5), V(29.2, 1.6, 2.4), 0.5); log(V(30.35, 1.66, -4.0), V(30.15, 1.62, 2.7), 0.54); log(V(29.7, 2.5, -4.2), V(29.75, 2.44, 2.1), 0.46); log(V(28.75, 1.95, 0.6), V(30.7, 3.35, -2.6), 0.36); log(V(28.7, 2.0, -3.3), V(30.8, 3.2, 0.5), 0.33)
  // 余烬与炭块
  kit.many(new THREE.IcosahedronGeometry(0.2, 1), ember(std({ color: '#211a17', roughness: 1 }), 1.5, 0.45, 1.25), Array.from({ length: 150 }, () => { const a = r() * 6.28, d = Math.sqrt(r()); return { p: [29.75 + Math.cos(a) * d * 1.15, 0.47 + (1 - d) * 0.32 * r(), -1 + Math.sin(a) * d * 3.5] as V3, r: [r() * 3, r() * 3, r() * 3] as V3, s: [0.55 + r() * 0.9, 0.5 + r() * 0.6, 0.55 + r() * 0.9] as V3 } }), false)
  const C = V(29.75, 4.1, -1), H = V(1.35, 2.9, 3.6), fm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, toneMapped: false, uniforms: { t: u.t, uC: { value: C }, uH: { value: H } }, vertexShader: 'varying vec3 w; void main(){ vec4 q=modelMatrix*vec4(position,1.0); w=q.xyz; gl_Position=projectionMatrix*viewMatrix*q; }', fragmentShader: `varying vec3 w; uniform vec3 uC,uH; uniform float t;${NOISE}
float dens(vec3 q){ float y=q.y*.5+.5; vec3 s=vec3(q.x*1.5,y*1.9-t*1.5,q.z*4.4); s.xz+=(vec2(n3(s*.9+3.),n3(s*.9+11.))-.5)*(1.5*y+.2); float n=n3(s)*.55+n3(s*2.2+vec3(0.,-t*.9,0.))*.3+n3(s*4.6+vec3(0.,-t*1.6,0.))*.15;
 float tg=n3(vec3(q.z*2.3+4.,t*.55,q.x)), h=(.42+.95*tg*tg)*(1.-.55*q.z*q.z), r2=q.x*q.x*1.1+q.z*q.z*.75; return clamp((n*1.75-.42-y/max(h,.05)*.62-r2*.34)*2.6,0.,1.)*smoothstep(0.,.05,y); }
void main(){ vec3 ro=(cameraPosition-uC)/uH, rd=(w-cameraPosition)/uH; vec3 iv=1./rd, a=(-1.-ro)*iv, b=(1.-ro)*iv, mn=min(a,b); float t0=max(max(mn.x,max(mn.y,mn.z)),0.), t1=1.; float N=26., st=(t1-t0)/N, j=h31(vec3(gl_FragCoord.xy,fract(t)*61.)); vec3 c=vec3(0.); float T=1.; float len=length((w-cameraPosition))*st;
 for(float i=0.;i<N;i++){ vec3 q=ro+rd*(t0+st*(i+j)); float d=dens(q); if(d>.004){ float hot=clamp(d*1.05-(q.y*.5+.5)*.8,0.,1.); vec3 e=mix(vec3(.95,.13,.015),vec3(1.,.42,.075),smoothstep(0.,.42,hot)); e=mix(e,vec3(1.,.78,.36),smoothstep(.36,.95,hot)); c+=T*e*d*len*1.9; T*=exp(-d*len*.5); } }
 gl_FragColor=vec4(c,(1.-T)*.55); }` })
  const f = kit.mesh(new THREE.BoxGeometry(H.x * 2, H.y * 2, H.z * 2), fm, { p: C.toArray() as V3, cast: false, ro: 5 }); f.receiveShadow = false; tick.push((t) => { u.t.value = t }); const em = kit.mesh(new THREE.PlaneGeometry(5, 3), led('#ff9a56', 0, 12), { p: [29.2, 3, -1], r: [0, -Math.PI / 2, 0], cast: false }), em2 = kit.mesh(new THREE.PlaneGeometry(6, 3.4), led('#ff8a48', 0, 9), { p: [29.4, 3, -1], r: [0, Math.PI / 2, 0], cast: false }); em.visible = em2.visible = false
  return [27, 3.6, -1]
}

export function buildRoom(id: EnvId, time: DayTime, q: Detail): RoomSet {
  freshCovers(); const group = new THREE.Group(), kit = new Kit(group), S = style(id), M = common(), rgb: THREE.MeshBasicMaterial[] = [], lamps: RoomSet['lamps'] = [], tick: RoomSet['tick'] = [], planes: RoomSet['planes'] = [], spots: Spot[] = []
  const RGB = (lux = 14, show = 1) => { const m = glow('#4d7dff', 1); m.userData.lux = lux; m.userData.show = show; rgb.push(m); return m }, WARM = id === 'white' ? '#fff0de' : id === 'cyber' ? '#ffd9b4' : id === 'wood' ? '#ffe0bd' : '#ffdfc0', LAMP = (k: number, lux: number, c = WARM) => { const m = led(c, k, lux); lamps.push({ m, k }); return m }
  const D = R.z1 - R.z0, CZ = (R.z0 + R.z1) / 2, box3 = (a: V3, b: V3) => new THREE.Box3(new THREE.Vector3(...a), new THREE.Vector3(...b))

  /* —— 地面 —— */
  kit.part('floor', { t: [0, 1.4], from: [0, 0, 0], scale: [0.02, 1, 0.02] }, group, false)
  const floorP = new Planar(q.floor, V(0, 1, 0), 0, null, 1, id === 'white' || id === 'cyber' ? 0.6 : 1.4); noRect(floorP.apply(S.floor)); let floorMesh: THREE.Mesh
  if (S.floorKind === 'planks') { const o = id === 'wood'; floorMesh = kit.mesh(planks(-R.x, R.x, R.z0, R.z1, o ? 20.8 : 17, o ? 12 : 9), S.floor, { cast: false }) } else {
    // 大板：90×90 厘米，留 2 毫米缝
    const n = 9, w = (R.x * 2) / n, m = Math.round(D / w), h = D / m; kit.add(molded(id === 'white' ? '#8b8c8e' : '#15161b', 0.9), sheet(R.x * 2, D, 1).rotateX(-Math.PI / 2).translate(0, -0.012, CZ)); for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) kit.add(S.floor, sheet(w - 0.025, h - 0.025, 0.55).rotateX(-Math.PI / 2).translate(-R.x + (i + 0.5) * w, 0, R.z0 + (k + 0.5) * h)); const p = kit.parts.get('floor')!; let s = 7; p.mats.get(S.floor)!.forEach((g) => { const u = g.attributes.uv; s = (s * 1664525 + 1013904223) >>> 0; const a = (s % 977) / 31, b = (s % 787) / 29; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) + a, u.getY(i) + b) }); floorMesh = null as any
  }

  /* —— 墙与天花（单面，外侧看去透明，像剖开的模型） —— */
  const wallP = (name: string, w: number, h: number, p: V3, ry: number, m: THREE.Material, ap: Appear) => { kit.part(name, ap, group, false); return kit.mesh(sheet(w, h, 0.62), m, { p, r: [0, ry, 0], cast: false }) }
  wallP('wallTv', R.x * 2, R.h, [0, R.h / 2, R.z0], 0, S.wall, { t: [0.6, 1.9], from: [0, -30, 0] })
  wallP('wallR', D, R.h, [R.x, R.h / 2, CZ], -Math.PI / 2, S.wall, { t: [0.9, 2.2], from: [0, -30, 0] })
  wallP('wallB', R.x * 2, R.h, [0, R.h / 2, R.z1], Math.PI, S.wall, { t: [1.1, 2.4], from: [0, -30, 0] })
  if (!S.out) wallP('wallL', D, R.h, [-R.x, R.h / 2, CZ], Math.PI / 2, S.wall, { t: [0.7, 2], from: [0, -30, 0] })
  kit.part('ceil', { t: [1.4, 2.7], from: [0, 22, 0] }, group, false)
  kit.mesh(sheet(R.x * 2, D, 0.62).rotateX(Math.PI / 2), S.ceil, { p: [0, R.h, CZ], cast: false })
  // 踢脚线
  kit.part('base', { t: [1.6, 2.5], from: [0, -2, 0] }, group, false); const bs = { b: 0.03, s: 0.8 }
  kit.add(S.base, bx(R.x * 2, 0.8, 0.14, 0, 0.4, R.z0 + 0.07, bs), bx(0.14, 0.8, D, R.x - 0.07, 0.4, CZ, bs), bx(R.x * 2, 0.8, 0.14, 0, 0.4, R.z1 - 0.07, bs))

  /* —— 落地窗 —— */
  let city: City | null = null
  if (S.out) {
    kit.part('window', { t: [1.6, 3], from: [0, 30, 0] }, group, false)
    const n = 5, st = D / n, X = -R.x, o = { b: 0.05, s: 0.9 }
    for (let i = 0; i <= n; i++) { const z = R.z0 + i * st, e = i === 0 ? 0.2 : i === n ? -0.2 : 0; kit.add(S.mull, bx(0.62, R.h - 2, 0.3, X, R.h / 2, z + e, o), bx(0.2, R.h - 2, 0.52, X + 0.14, R.h / 2, z + e, o)); kit.add(M.rubber, bx(0.1, R.h - 2, 0.6, X + 0.02, R.h / 2, z + e, { b: 0.01, s: 2 })) }
    kit.add(S.mull, bx(0.9, 0.36, D, X, 0.18, CZ, o), bx(0.3, 0.24, D, X + 0.12, 0.48, CZ, o), bx(1, 2.2, D, X, R.h - 1.1, CZ, o), bx(0.3, 0.24, D, X + 0.12, R.h - 2.3, CZ, o))
    const wp = new Planar(q.window, V(1, 0, 0), X + 0.06, box3([X, 0, R.z0], [X + 0.2, R.h, R.z1]), 1, 0), gp = kit.mesh(new THREE.PlaneGeometry(D, R.h - 2.6).rotateY(Math.PI / 2), pane({ mirror: q.window ? wp.u : undefined, absorb: 0.08, k: 0.62 }), { p: [X + 0.06, R.h / 2 - 0.7, CZ], cast: false, ro: 2 }); gp.receiveShadow = false; gp.name = 'windowPane'
    planes.push({ p: wp, hide: [gp] })
    if (id === 'cyber') { // 雨痕
      const rm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, uniforms: { t: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }', fragmentShader: 'varying vec2 u; uniform float t; float h(vec2 q){ return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453); } void main(){ float a=0.0; for(int k=0;k<3;k++){ float s=70.0+float(k)*46.0; float c=floor(u.x*s); float r=h(vec2(c,float(k))); float y=fract(u.y*(1.2+r)+t*(.10+.25*r)+r*7.0); float f=abs(fract(u.x*s)-.5); a+=smoothstep(.32,.0,f)*smoothstep(.86,1.0,y)*step(.5,r)*.5; } gl_FragColor=vec4(vec3(.55,.6,.95)*a*.2,0.0); }' })
      const rn = kit.mesh(new THREE.PlaneGeometry(D, R.h - 2).rotateY(Math.PI / 2), rm, { p: [X + 0.08, R.h / 2, CZ], cast: false, ro: 3 }); rn.receiveShadow = false; tick.push((t) => { rm.uniforms.t.value = t })
    }
    city = new City(S.out, time); kit.part('city', { t: [1.2, 2.6], from: [0, -40, 0] }, group, false).add(city.group); city.group.userData.noBake = true; planes[planes.length - 1].hide.push(city.group)
    if (S.curtain) { kit.part('curtain', { t: [2.8, 4], from: [0, 0, 0], scale: [1, 1, 0.05] }); const h = R.h - 2.55; kit.mesh(curtain(8.4, h, 0.46, 11, 1), S.curtain, { p: [X + 1.55, 0.12, R.z0 + 4.5] }); kit.mesh(curtain(8.4, h, 0.46, 11, 2), S.curtain, { p: [X + 1.55, 0.12, R.z1 - 4.7] }); kit.add(S.metal, bx(0.5, 0.18, D - 0.4, X + 1.55, R.h - 2.3, CZ, { b: 0.03, s: 2 })) }
  }

  /* —— 天花灯与隐藏灯带 —— */
  kit.part('ceilLight', { t: [3.2, 4], from: [0, 3, 0] }, group, false)
  const lens = LAMP(5, 0), beam = (x: number, y: number, z: number, i: number, a = 0.62, d: V3 = [0, -1, 0]) => spots.push({ p: [x, y - 0.1, z], d, a0: a * 0.35, a1: a, c: WARM, i })
  if (id === 'cyber') {
    const a = LAMP(0.95, 56), b = RGB(3, 0.32); for (let i = 0; i < 5; i++) { const x = -20 + i * 10; kit.add(S.metal, bx(0.9, 0.5, D - 13, x, R.h - 0.3, CZ, { b: 0.05, s: 0.9 })); kit.add(i % 2 ? b : a, bx(0.42, 0.06, D - 14, x, R.h - 0.57, CZ, { b: 0.01, s: 1 })) }
  } else if (id === 'wood') {
    kit.add(S.woodDark, ...Array.from({ length: 5 }, (_, i) => bx(1.5, 1.7, D, -24 + i * 12, R.h - 0.85, CZ, { b: 0.08, s: 0.9 }))); const l: V3[] = [-18, -6, 6, 18].flatMap((x) => [-15, -2, 12].map((z) => [x, R.h - 0.02, z] as V3)); downlights(kit, S.metal, lens, l); l.forEach(([x, y, z]) => beam(x, y, z, z < -10 ? 980 : 800, 0.7))
  } else {
    // 四边低、中间高的回字吊顶：灯带藏在低处的灯槽里，只看得到打在天花上的光
    const w = 7.2, y0 = R.h - 2, y1 = R.h - 1.25, hy = (y0 + y1) / 2, X = R.x, o = { b: 0.05, s: 0.62 }, zi0 = R.z0 + w, zi1 = R.z1 - w
    kit.add(S.ceil, bx(X * 2, y1 - y0, w, 0, hy, R.z0 + w / 2, o), bx(X * 2, y1 - y0, w, 0, hy, R.z1 - w / 2, o), bx(w, y1 - y0, zi1 - zi0, -X + w / 2, hy, CZ, o), bx(w, y1 - y0, zi1 - zi0, X - w / 2, hy, CZ, o))
    const e = 0.16, lip = 0.34, ix = X - w, lo = { b: 0.008, s: 0.62 }; kit.add(S.ceil, bx(ix * 2, lip, e, 0, y1 + lip / 2, zi0 - e / 2, lo), bx(ix * 2, lip, e, 0, y1 + lip / 2, zi1 + e / 2, lo), bx(e, lip, zi1 - zi0, -ix - e / 2, y1 + lip / 2, CZ, lo), bx(e, lip, zi1 - zi0, ix + e / 2, y1 + lip / 2, CZ, lo))
    const cove = LAMP(2.1, id === 'white' ? 60 : 190), g = 1.05, u = { b: 0.02, s: 1.2 }; kit.add(cove, bx(ix * 2 + g, 0.06, 0.22, 0, y1 + 0.06, zi0 - g, u), bx(ix * 2 + g, 0.06, 0.22, 0, y1 + 0.06, zi1 + g, u), bx(0.22, 0.06, zi1 - zi0 + g, -ix - g, y1 + 0.06, CZ, u), bx(0.22, 0.06, zi1 - zi0 + g, ix + g, y1 + 0.06, CZ, u))
    const l: V3[] = [-26, -13, 0, 13, 26].flatMap((x) => [[x, y0, R.z0 + 3.4], [x, y0, R.z1 - 3.4]] as V3[]); l.push([-8, R.h - 0.02, 3.4], [8, R.h - 0.02, 3.4]); downlights(kit, S.metal, lens, l); l.forEach(([x, y, z]) => beam(x, y, z, z < 0 ? (Math.abs(x) > 20 ? 1000 : 780) : 700))
  }
  /* —— 电视墙 —— */
  kit.part('tvWall', { t: [2, 3.2], from: [0, -26, 0] }, group, false)
  // 灯带做成铝槽 + 乳白罩：罩子暗一档，中间透出灯芯，看得出层次而不是一条死白
  const graze = LAMP(1.05, id === 'white' ? 14 : id === 'cyber' ? 20 : 24), veil = LAMP(0.5, 0), strip = RGB(15, 0.75), veilC = RGB(0, 0.3)
  if (id === 'white') { for (let i = 0; i < 3; i++) kit.add(S.feature, bx(9.96, R.h - 5, 0.4, -10 + i * 10, R.h / 2 + 0.3, R.z0 + 0.45, { s: 0.6, b: 0.03 })); kit.add(graze, bx(30, 0.08, 0.14, 0, R.h - 2.24, R.z0 + 0.2), bx(0.05, R.h - 5, 0.1, -15.12, R.h / 2 + 0.3, R.z0 + 0.2), bx(0.05, R.h - 5, 0.1, 15.12, R.h / 2 + 0.3, R.z0 + 0.2)); kit.add(veil, bx(0.16, R.h - 5, 0.08, -15.12, R.h / 2 + 0.3, R.z0 + 0.19), bx(0.16, R.h - 5, 0.08, 15.12, R.h / 2 + 0.3, R.z0 + 0.19)); for (const x of [-15.12, 15.12]) for (const s of [-1, 1]) kit.add(S.metal, bx(0.03, R.h - 5, 0.2, x + s * 0.1, R.h / 2 + 0.3, R.z0 + 0.2, { b: 0.008, s: 1.4 })) }
  else if (id === 'cyber') {
    for (let i = 0; i < 6; i++) for (let k = 0; k < 3; k++) kit.add(S.feature, bx(4.94, 8.2, 0.4, -12.5 + i * 5, 5.6 + k * 8.26, R.z0 + 0.3, { s: 0.6, b: 0.03 })); for (const x of [-15.3, 15.3]) { kit.add(strip, bx(0.05, R.h - 4, 0.1, x, R.h / 2, R.z0 + 0.4, { s: 0.8 })); kit.add(veilC, bx(0.18, R.h - 4, 0.08, x, R.h / 2, R.z0 + 0.38, { s: 0.8 })); for (const s of [-1, 1]) kit.add(S.dark, bx(0.05, R.h - 4, 0.3, x + s * 0.13, R.h / 2, R.z0 + 0.36, { b: 0.01, s: 1.4 })) }
    kit.add(graze, bx(30, 0.08, 0.14, 0, R.h - 1.72, R.z0 + 0.62, { s: 0.8, b: 0.01 })); kit.add(S.dark, bx(30.7, 0.5, 0.1, 0, R.h - 1.9, R.z0 + 0.78, { s: 0.9, b: 0.02 }), bx(30.7, 0.06, 0.6, 0, R.h - 1.66, R.z0 + 0.5, { s: 0.9, b: 0.02 }))
    const hex = new THREE.CylinderGeometry(1.46, 1.5, 0.26, 6).rotateX(Math.PI / 2), rim = new THREE.CylinderGeometry(1.56, 1.56, 0.16, 6).rotateX(Math.PI / 2), cols = ['#ffa066', '#ffe2c4', '#3a3a3e', '#ffa066', '#3a3a3e']; for (let i = 0; i < 9; i++) { const m = i % 3 === 0 ? RGB(1, 0.32) : led(cols[i % 5], 0.7, 0.9), a = i % 3, w = Math.floor(i / 3), p: V3 = [20.5 + w * 2.75 + (a % 2) * 1.37 - 0.7, 17.5 + a * 2.4, R.z0 + 0.3]; kit.mesh(hex, m, { p, cast: false }); kit.add(S.dark, rim.clone().translate(p[0], p[1], p[2] - 0.1)) }
  } else if (id === 'wood') {
    for (let i = 0; i < 25; i++) kit.add(S.front, bx(2.53, 8.8, 0.22, -R.x + 1.28 + i * 2.56, 4.8, R.z0 + 0.14, { g: 1, s: 0.7, b: 0.05 })); kit.add(S.woodDark, bx(R.x * 2, 0.45, 0.62, 0, 9.42, R.z0 + 0.31, { s: 0.8 })); kit.mesh(sheet(26, R.h - 9.66, 0.5), S.feature, { p: [0, 9.64 + (R.h - 9.66) / 2, R.z0 + 0.3], cast: false }); for (const x of [-13.1, 13.1]) kit.add(S.woodDark, bx(0.42, R.h - 9.7, 0.5, x, 9.66 + (R.h - 9.7) / 2, R.z0 + 0.25, { s: 0.8 }))
  } else {
    // 微水泥背景墙：三块 80×260 厘米的整板，两侧为胡桃木格栅
    const H = R.h - 2.04; for (let i = 0; i < 3; i++) kit.add(S.feature, bx(7.97, H, 0.42, -8 + i * 8, H / 2, R.z0 + 0.42, { b: 0.025, s: 0.55, g: 0 })); kit.add(S.dark, bx(15, H, 0.12, -19.75, H / 2, R.z0 + 0.08, { s: 1.4 }), bx(15, H, 0.12, 19.75, H / 2, R.z0 + 0.08, { s: 1.4 }))
    for (const s of [-1, 1]) for (let i = 0; i < 24; i++) kit.add(S.wood, bx(0.34, H, 0.42, s * (12.72 + i * 0.62), H / 2, R.z0 + 0.34, { g: 1, s: 0.95, b: 0.03 })); kit.add(graze, bx(0.05, H - 0.3, 0.1, -12.2, H / 2, R.z0 + 0.3, { s: 1, b: 0.01 }), bx(0.05, H - 0.3, 0.1, 12.2, H / 2, R.z0 + 0.3, { s: 1, b: 0.01 })); kit.add(veil, bx(0.2, H - 0.3, 0.08, -12.2, H / 2, R.z0 + 0.29, { s: 1, b: 0.01 }), bx(0.2, H - 0.3, 0.08, 12.2, H / 2, R.z0 + 0.29, { s: 1, b: 0.01 })); for (const x of [-12.2, 12.2]) for (const s of [-1, 1]) kit.add(S.metal, bx(0.03, H - 0.3, 0.26, x + s * 0.12, H / 2, R.z0 + 0.3, { b: 0.008, s: 1.4 }))
  }

  /* —— 电视柜 —— */
  kit.part('cabinet', { t: [0.4, 1.5], from: [0, -8, 0] })
  const under = RGB(id === 'cyber' ? 5 : 9, 0.6), niche = LAMP(1.1, 9); cabinet(kit, S, { fluted: id === 'bangkok' || id === 'wood', under, niche }); amp(kit, S, -1.7, 1.29, -20.7)
  shelfBooks(kit, S, 1.05, 3.9, 1.29, -21, 1.35, 5, id === 'white' ? ['#c9cacb', '#8a94a6', '#b9b2a6'] : ['#7a3f33', '#3d5164', '#b59a6c', '#4b4e52', '#6d7360', '#b8b0a2']); kit.add(S.accent, bx(0.08, 1.5, 1.4, 4.02, 2.05, -21, { b: 0.015 }))
  { const m = at(-2.4, 3.0, -21.4, 0.05); for (const [i, c] of [['0', '#5b4a3c'], ['1', '#8d8f93']] as const) for (const [mt, g] of book(1.5, 2.1, 0.22, textile('knit', c, { k: 0.35, n: 0.5, sheen: 0.1 }), S.paper, m.clone().multiply(at(0, +i * 0.225, 0, +i * 0.12)))) kit.add(mt, ...g) }

  /* —— 家庭影院 —— */
  kit.part('speakers', { t: [2.4, 3.4], from: [0, 14, 0] }); speaker(kit, S, -16.6, -21.2); speaker(kit, S, 16.6, -21.2); subwoofer(kit, S, -20.9, -21)

  /* —— 地毯、茶几 —— */
  kit.part('rug', { t: [2.2, 3.2], from: [0, 0, 0], scale: [0.03, 1, 1] }, group, false); pile(kit, S.rug[0], S.rug[1], 30, 20, 4.5, Math.max(1, q.pile))
  kit.part('coffee', { t: [3, 3.9], from: [0, 12, 0] })
  const tz = 3.6; let y = 3.65
  if (id === 'wood') { y = 3.8; for (let i = 0; i < 5; i++) kit.add(S.top, bx(12, 0.42, 1.18, 0, 3.59, tz - 2.4 + i * 1.2, { b: 0.05, s: 0.6 })); for (const x of [-5.2, 5.2]) for (const z of [-2.3, 2.3]) kit.add(S.wood, bx(0.56, 3.38, 0.56, x, 1.69, tz + z, { g: 1, b: 0.06, s: 0.7 })); kit.add(S.wood, bx(10.2, 0.4, 0.3, 0, 3.12, tz - 2.3), bx(10.2, 0.4, 0.3, 0, 3.12, tz + 2.3), bx(10.4, 0.2, 4.4, 0, 1.1, tz)) }
  else {
    const tp = new Planar(q.table, V(0, 1, 0), y, box3([-6, y - 0.1, tz - 3], [6, y, tz + 3]), 1, 0); noRect(tp.apply(S.glass)); kit.part('coffeeTop', { t: [3, 3.9], from: [0, 12, 0] }); glassTable(kit, S, S.glass, tz, y); planes.push({ p: tp, hide: [kit.parts.get('coffeeTop')!.group] }); kit.part('coffee', { t: [3.2, 4.1], from: [0, 12, 0] })
  }
  { // 托盘、咖啡杯、遥控器、杂志
    const tray = id === 'white' ? S.metal : S.woodDark; kit.add(tray, slab({ w: 4.6, d: 2.8, r: 0.42, y0: y, y1: y + 0.07, rt: 0.02, seg: 8 }).translate(-3, 0, tz + 0.2)); const e = new THREE.CatmullRomCurve3(Array.from({ length: 48 }, (_, i) => { const a = (i / 48) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = Math.pow(Math.pow(Math.abs(c / 2.26), 6) + Math.pow(Math.abs(s / 1.36), 6), -1 / 6); return V(-3 + c * k, y + 0.12, tz + 0.2 + s * k) }), true); kit.add(tray, new THREE.TubeGeometry(e, 120, 0.07, 10, true))
    const cup = glaze(S.cup); mug(kit, cup, -3.95, y + 0.07, tz - 0.05, -0.5); mug(kit, cup, -2.35, y + 0.07, tz + 0.55, 2.3); remote(kit, 2.05, y, tz + 1.15, 0.5)
    const mg = magazine('a' + id, id === 'wood' ? '#c9b48c' : '#cfcac0', '#2a2f38', 'HABITAT'), m2 = magazine('bb' + id, '#28384f', '#e8dcc4', 'SOFA PLAY'); kit.add(S.paper, bx(1.7, 0.055, 2.36, 0, 0, 0, { b: 0.006 }).applyMatrix4(at(3.7, y + 0.03, tz - 0.4, -0.3)), bx(1.62, 0.045, 2.24, 0, 0, 0, { b: 0.006 }).applyMatrix4(at(3.55, y + 0.083, tz - 0.5, -0.1))); kit.add(m2, new THREE.PlaneGeometry(1.69, 2.35, 3, 4).rotateX(-Math.PI / 2).applyMatrix4(at(3.7, y + 0.0585, tz - 0.4, -0.3))); kit.add(mg, new THREE.PlaneGeometry(1.61, 2.23, 3, 4).rotateX(-Math.PI / 2).applyMatrix4(at(3.55, y + 0.1065, tz - 0.5, -0.1)))
  }
  /* —— 沙发 —— */
  kit.part('sofa', { t: [2.6, 3.7], from: [0, 0, 26] }); const sz = 18.5; buildSofa(kit, id, sz)
  if (id === 'cyber') { const s = RGB(3, 0.4); for (const x of [-13.47, 13.47]) kit.add(s, bx(0.06, 0.1, 9, x, 1.1, sz)); kit.add(s, bx(25, 0.1, 0.06, 0, 0.95, sz - 4.8)) }

  /* —— 落地灯 —— */
  kit.part('lamp', { t: [3.4, 4.3], from: [0, 16, 0] })
  if (id === 'wood') {
    for (let i = 0; i < 3; i++) { const a = (i * Math.PI * 2) / 3 + 0.4; kit.add(S.woodDark, rod([V(18 + Math.cos(a) * 2.1, 0, 13 + Math.sin(a) * 2.1), V(18 + Math.cos(a) * 1.15, 6, 13 + Math.sin(a) * 1.15), V(18 + Math.cos(a) * 0.24, 12, 13 + Math.sin(a) * 0.24)], 0.15, 20, 14)) } kit.add(S.accent, post(0.34, 0.6, 18, 12, 13), cyl(0.12, 1.6, 16, 18, 12.8, 13))
    const sh = thin(textile('linen', '#e2cfa8', { double: true, k: 0.8, thin: 0.5 }), 0.5) as THREE.MeshStandardMaterial; sh.emissive.set('#ffc890'); sh.emissiveIntensity = 0.26; lamps.push({ m: sh as any, k: 0.26 }); const u = new THREE.CylinderGeometry(1.7, 2.6, 3.2, 72, 8, true); u.attributes.uv && (() => { const a = u.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * 13.5, a.getY(i) * 3.2) })(); kit.mesh(u, sh, { p: [18, 13.6, 13] }) /* 布面要投影，否则阳光和月光只投出上下两个金属圈；灯自身的光是烘焙的，不会被挡 */; kit.add(S.accent, new THREE.TorusGeometry(1.7, 0.035, 8, 72).rotateX(Math.PI / 2).translate(18, 15.2, 13), new THREE.TorusGeometry(2.6, 0.035, 8, 72).rotateX(Math.PI / 2).translate(18, 12, 13)); kit.mesh(new THREE.SphereGeometry(0.5, 24, 18), LAMP(5, 230, '#ffd2a2'), { p: [18, 13.7, 13], cast: false })
  } else if (id === 'white') { // 环形灯立在窗前，整圈都看得见，也不挡电视
    const q0 = new THREE.Matrix4().makeRotationY(0.92).setPosition(-25.4, 0, -9.4), on = (g: THREE.BufferGeometry) => g.applyMatrix4(q0); kit.add(S.mull, on(cyl(1.5, 0.22, 48, 0, 0.11, 0)), on(cyl(0.16, 0.7, 20, 0, 0.5, 0)), on(new THREE.TorusGeometry(3.96, 0.1, 14, 120).translate(0, 4.75, 0))); kit.mesh(on(new THREE.TorusGeometry(3.86, 0.085, 14, 120).translate(0, 4.75, 0)), LAMP(1.15, 15), { cast: false }) }
  else if (id === 'cyber') { for (let i = 0; i < 3; i++) { kit.mesh(cyl(0.13, 12 - i * 2, 18), i % 2 ? RGB(5, 0.4) : LAMP(1, 12), { p: [28.4 + i * 0.9, 6.5 - i, 21.6], cast: false }); kit.add(S.metal, cyl(0.2, 0.3, 24, 28.4 + i * 0.9, 0.55, 21.6), cyl(0.17, 0.2, 24, 28.4 + i * 0.9, 12.6 - i * 2, 21.6)) } kit.add(S.dark, slab({ w: 3.6, d: 1.6, r: 0.3, y0: 0, y1: 0.42, rt: 0.06 }).translate(29.3, 0, 21.6)) }
  else arcLamp(kit, S, LAMP(6, 330, '#ffc58c'), [27.4, 0, 21], [21.4, 17, 13.4])

  /* —— 各环境特色陈设 —— */
  kit.part('decor', { t: [3.8, 4.9], from: [0, 10, 0] }); let fire: V3 | null = null
  const paint = (k: string, d: (g: CanvasRenderingContext2D) => void) => T.label('art' + k, 1280, 880, (g) => { g.save(); g.scale(2, 880 / 480); d(g); g.restore(); const n = T.noiseCanvas(256, 77, [2, 4]); g.globalAlpha = 0.22; g.globalCompositeOperation = 'overlay'; for (let x = 0; x < 1280; x += 256) for (let y2 = 0; y2 < 880; y2 += 256) g.drawImage(n, x, y2); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over' })
  const side = (h: number) => { kit.add(S.wood, lathe([[0, h], [2.35, h], [2.5, h + 0.06], [2.52, h + 0.2], [2.46, h + 0.28], [0, h + 0.28]], 72).translate(17.4, 0, 20)); kit.add(S.metal, post(0.17, h - 0.2, 17.4, h / 2 + 0.1, 20), lathe([[0, 0], [1.55, 0], [1.6, 0.04], [1.6, 0.14], [1.4, 0.2], [0.3, 0.26], [0, 0.26]], 56).translate(17.4, 0, 20)) }
  if (id === 'bangkok') {
    picture(kit, S, R.x - 0.02, 15.6, 0, 13.4, 9.2, -Math.PI / 2, paint('b1', (g) => { const k = g.createLinearGradient(0, 0, 0, 480); k.addColorStop(0, '#2a3350'); k.addColorStop(0.55, '#a9604a'); k.addColorStop(1, '#d8a566'); g.fillStyle = k; g.fillRect(0, 0, 640, 480); g.fillStyle = '#ecd3a0'; g.beginPath(); g.arc(420, 260, 52, 0, 7); g.fill(); g.fillStyle = '#1b2036'; const r = rng(3); for (let i = 0; i < 26; i++) { const w = 18 + r() * 34, h = 50 + r() * 170; g.fillRect(i * 26, 480 - h - 60, w, h + 60) } g.beginPath(); g.moveTo(170, 420); g.quadraticCurveTo(205, 300, 214, 150); g.quadraticCurveTo(223, 300, 258, 420); g.fill(); g.fillStyle = 'rgba(20,24,44,.75)'; g.fillRect(0, 420, 640, 60) }), S.woodDark, '#7a5348')
    kit.add(S.wood, bx(1.7, 0.36, 18, R.x - 0.87, 8.4, 0, { s: 0.6 })); kit.add(LAMP(2, 10), bx(0.08, 0.05, 17.4, R.x - 1.45, 8.19, 0, { b: 0.01, s: 0.8 })); for (const [x, y2, z, i] of [[29, R.h - 2, 0, 640]] as const) beam(x - 2, y2, z, i, 0.5, V(4, -11, 0).normalize().toArray() as V3)
    const g1 = glaze('#c8bfae'), g2 = glaze('#2f3a3c'); kit.add(g1, lathe([[0, 0], [0.42, 0], [0.62, 0.5], [0.58, 1.1], [0.26, 1.6], [0.2, 2], [0.3, 2.2], [0.24, 2.18], [0.15, 2], [0, 1.9]], 56).translate(R.x - 0.9, 8.58, -6.4)); kit.add(g2, lathe([[0, 0], [0.5, 0], [0.72, 0.35], [0.7, 0.75], [0.42, 1.05], [0.36, 1.02], [0, 0.6]], 56).translate(R.x - 0.9, 8.58, -4.6)); shelfBooks(kit, S, 1.4, 5.4, 8.58, R.x - 0.92, 1.3, 11, ['#6d3a2f', '#2f4250', '#a98d5e', '#3f4143', '#8d8478'], 'z'); kit.add(S.accent, lathe([[0, 0], [0.5, 0], [0.5, 0.1], [0.08, 0.16], [0.07, 1], [0, 1]], 40).translate(R.x - 0.9, 8.58, 7.2), new THREE.TorusGeometry(0.62, 0.05, 14, 60).rotateY(Math.PI / 2).translate(R.x - 0.9, 10.2, 7.2))
    side(4.35)
  } else if (id === 'white') {
    for (const [z, h] of [[-9, 7], [2, 5], [13, 8]] as const) { kit.add(S.feature, bx(5, h, 5, 25.5, h / 2, z, { b: 0.05, s: 0.7 })); beam(25.5, R.h, z, 700, 0.42) }
    const ch = std({ color: '#d9dbde', metalness: 1, roughness: 0.08, roughnessMap: T.smudge() }), tk = kit.mesh(new THREE.TorusKnotGeometry(1.3, 0.42, 200, 32), ch, { p: [25.5, 9.4, -9] }), gb = kit.mesh(new THREE.IcosahedronGeometry(1.7, 0), phys({ color: '#9cc4ff', roughness: 0.03, transparent: true, opacity: 0.42, clearcoat: 1, flatShading: true }), { p: [25.5, 7.4, 2] }), cb = kit.mesh(new THREE.TorusGeometry(1.5, 0.5, 32, 90), phys({ color: '#2458c8', roughness: 0.34, clearcoat: 0.8, clearcoatRoughness: 0.08 }), { p: [25.5, 10.3, 13] }); for (const o of [tk, gb, cb]) o.userData.noBake = true
    tick.push((t) => { tk.rotation.y = t * 0.3; gb.rotation.set(t * 0.2, t * 0.26, 0); cb.rotation.set(0.5, t * 0.35, 0) })
    kit.add(LAMP(2.4, 14), bx(0.1, R.h - 8, 0.12, R.x - 0.1, R.h / 2 - 0.6, -14.6), bx(0.1, R.h - 8, 0.12, R.x - 0.1, R.h / 2 - 0.6, 18.6))
    kit.mesh(new THREE.PlaneGeometry(20, 3.2).rotateY(-Math.PI / 2), new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.5, map: T.label('whall', 1600, 256, (g) => { g.fillStyle = '#4a5160'; g.font = '700 150px "Barlow Condensed",Arial'; g.fillText('SAN GAME ROOM', 20, 150); g.font = '400 54px "Microsoft YaHei UI"'; g.fillText('科技展示厅  ·  以光、玻璃与代码构成', 26, 226) }) }), { p: [R.x - 0.05, 19, 2], cast: false })
  } else if (id === 'cyber') {
    const neon = (k: string, w: number, h: number, d: (g: CanvasRenderingContext2D, W: number, H: number) => void, p: V3, ry: number, c: string, lux: number) => { const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, color: new THREE.Color(c).multiplyScalar(1.5), map: T.label('neon' + k, 1024, Math.round((1024 * h) / w), d) }); kit.mesh(new THREE.PlaneGeometry(w, h), m, { p, r: [0, ry, 0], cast: false }); const em = kit.mesh(new THREE.PlaneGeometry(w * 0.8, h * 0.4), led(c, 0, lux), { p: [p[0] - (ry ? 0.1 : 0), p[1], p[2] + (ry ? 0 : 0.1)], r: [0, ry, 0], cast: false }); em.visible = false; return m }
    const txt = (s: string, f: string) => (g: CanvasRenderingContext2D, W: number, H: number) => { g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = f; const w = g.measureText(s).width + 90; if (w > W) g.font = f.replace(/(\d+)px/, (_, n) => Math.floor((n * W) / w) + 'px'); g.lineJoin = 'round'; g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 34; g.filter = 'blur(12px)'; g.strokeText(s, W / 2, H / 2); g.filter = 'none'; g.strokeStyle = '#fff'; g.lineWidth = 7; g.strokeText(s, W / 2, H / 2) }
    neon('a', 18, 5, txt('游戏开始', '700 200px "Microsoft YaHei UI"'), [R.x - 0.25, 19.5, -4], -Math.PI / 2, '#ff8246', 4); const n2 = neon('b', 15, 3, txt('PRESS  START', '700 150px "Barlow Condensed"'), [R.x - 0.25, 15, -4], -Math.PI / 2, '#6f9cff', 2.4); neon('c', 9, 3.4, txt('SAN 电竞', '700 190px "Microsoft YaHei UI"'), [-23.5, 21, R.z0 + 0.35], 0, '#ff8246', 4); tick.push((t) => { n2.opacity = Math.sin(t * 2.4) > -0.5 ? 1 : 0.25 })
    // 电竞桌与双屏
    kit.add(S.top, slab({ w: 5.4, d: 14, r: 0.3, y0: 7, y1: 7.3, rt: 0.05 }).translate(28.8, 0, 9)); for (const z of [3, 15]) kit.add(S.metal, bx(0.5, 6.7, 0.5, 30.6, 3.6, z), bx(4.6, 0.3, 0.6, 28.8, 0.15, z), bx(4.6, 0.3, 0.5, 28.8, 6.85, z)); for (const z of [5.6, 12]) { kit.add(S.dark, slab({ w: 6.1, d: 3.7, r: 0.1, y0: 0, y1: 0.24, rt: 0.05, rb: 0.08 }).rotateX(Math.PI / 2).rotateY(-Math.PI / 2).translate(30.76, 10, z), bx(1.6, 0.12, 2.2, 30, 7.38, z), bx(0.24, 1.8, 0.5, 30.7, 8.2, z)); kit.mesh(new THREE.PlaneGeometry(5.8, 3.4).rotateY(-Math.PI / 2), new THREE.MeshBasicMaterial({ toneMapped: false, map: T.label('mon' + z, 1140, 660, (g) => { g.scale(2, 2); g.fillStyle = '#070a18'; g.fillRect(0, 0, 570, 330); const r = rng(z * 9 | 0); g.font = '16px Consolas,monospace'; for (let i = 0; i < 17; i++) { g.fillStyle = ['#2fe6a8', '#4aa8ff', '#ff5fae', '#8b93b8'][Math.floor(r() * 4)]; g.fillText('▍'.repeat(1 + r() * 3) + '─'.repeat(4 + r() * 30), 18 + (i % 4) * 14, 28 + i * 18) } }) }), { p: [30.505, 10, z], cast: false }) }
    kit.add(S.dark, slab({ w: 1.5, d: 4.4, r: 0.15, y0: 7.3, y1: 7.48, rt: 0.04 }).translate(28, 0, 8.6)); kit.many(bx(0.22, 0.1, 0.22, 0, 0, 0, { b: 0.025 }), glow('#ffb27a', 0.7), Array.from({ length: 48 }, (_, i) => ({ p: [27.5 + Math.floor(i / 16) * 0.36, 7.53, 6.7 + (i % 16) * 0.25] as V3 })), false)
  } else {
    // 壁炉
    const o = { s: 0.6, b: 0.05 }; kit.add(S.feature, bx(4, 11, 3, 30, 5.5, -8, o), bx(4, 11, 3, 30, 5.5, 6, o), bx(4, 3.4, 11, 30, 9.3, -1, o)); kit.add(S.woodDark, bx(5, 0.7, 18.5, 29.6, 11.35, -1, { b: 0.1, s: 0.7 })); fire = hearth(kit, M.blackMatte, tick)
    picture(kit, S, R.x - 0.02, 17.6, -1, 8.6, 6.6, -Math.PI / 2, paint('w1', (g) => { g.fillStyle = '#e0d5bd'; g.fillRect(0, 0, 640, 480); g.fillStyle = '#7f9a7a'; g.beginPath(); g.moveTo(0, 360); g.quadraticCurveTo(180, 180, 340, 320); g.quadraticCurveTo(460, 210, 640, 330); g.lineTo(640, 480); g.lineTo(0, 480); g.fill(); g.fillStyle = '#b8603e'; g.beginPath(); g.arc(470, 130, 48, 0, 7); g.fill(); g.fillStyle = '#4d6a58'; g.beginPath(); g.moveTo(0, 420); g.quadraticCurveTo(260, 300, 640, 440); g.lineTo(640, 480); g.lineTo(0, 480); g.fill() }), S.woodDark, '#a8a488')
    // 书架
    kit.add(S.wood, bx(3, 20, 0.36, 30.45, 10, 11, { g: 1, s: 0.7 }), bx(3, 20, 0.36, 30.45, 10, 22, { g: 1, s: 0.7 }), bx(0.14, 20, 10.7, 31.85, 10, 16.5, { g: 1, s: 0.9 })); for (let i = 0; i < 6; i++) { kit.add(S.wood, bx(2.9, 0.32, 10.64, 30.42, 1 + i * 3.7, 16.5, { s: 0.7 })); if (i < 5) shelfBooks(kit, S, 11.35, i % 2 ? 18.2 : 20.8, 1.17 + i * 3.7, 30.1, 1.9, 20 + i, ['#8a4433', '#3f5562', '#a98a4e', '#55624a', '#6b4d5e', '#c4b89f'], 'z') } vase(kit, scan('vase'), 30.4, 1.17 + 3.7, 19.8, 0.5); vase(kit, glaze('#5d6b5c'), 30.4, 1.17 + 11.1, 19.9, 0.52)
    // 星星灯串
    kit.many(new THREE.SphereGeometry(0.11, 12, 10), LAMP(3.4, 30, '#ffc67c'), Array.from({ length: 36 }, (_, i) => { const k = (i % 18) / 17, s = Math.floor(i / 18); return { p: [lerp(-13, 13, k), 25.6 - s * 1.2 - Math.sin(k * Math.PI * 3) ** 2 * 1.4, R.z0 + 0.6] as V3 } }), false); side(4.4)
  }
  if (id === 'wood' || id === 'bangkok') vase(kit, scan('vase', { to: id === 'wood' ? '#a9684a' : '#b9ad9a' }), 17.0, id === 'wood' ? 4.68 : 4.63, 20.2, 0.82)
  spots.push({ p: [3, R.h - 2.2, -5], d: V(-3, -(R.h - 5), -12).normalize().toArray() as V3, a0: 0.3, a1: 0.98, c: '#ffe0bd', i: 1150, live: true })
  kit.build(); floorMesh ??= kit.parts.get('floor')!.group.children.find((o) => (o as THREE.Mesh).material === S.floor) as THREE.Mesh; floorMesh.name = 'floorPlane'; planes.unshift({ p: floorP, hide: [kit.parts.get('floor')!.group] })

  let mood = MOOD[id][time]
  const set: RoomSet = {
    id, group, kit, city, rgb, lamps, planes, fire, tick, bloom: S.bloom, bake: { spots, sky: [[0.45, 0.45, 0.45], [1, 1, 1]] },
    get mood() { return mood },
    appear(t) { kit.parts.forEach((p) => { const e = smoother(range(t, p.ap.t[0], p.ap.t[1])), k = 1 - e, s = p.ap.scale; p.group.visible = e > 0.001; p.group.position.set(p.ap.from[0] * k, p.ap.from[1] * k, p.ap.from[2] * k); s ? p.group.scale.set(lerp(s[0], 1, e), lerp(s[1], 1, e), lerp(s[2], 1, e)) : p.group.scale.setScalar(1) }) },
    setTime(t) { mood = MOOD[id][t]; city?.setTime(t) },
    dispose() { city?.dispose(); planes.forEach((x) => x.p.dispose()); group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose() }) },
  }
  set.setTime(time); set.appear(99)
  return set
}
void face; void V2
