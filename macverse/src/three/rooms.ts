// 两套实景：午后书桌（窗光穿过枝叶落在胡桃木与灰泥墙上）与夜晚落地窗（虚化的城市灯火）。
import * as THREE from 'three'
import { box, cyl, merge, slab } from './geometry'
import { rng } from '../core/util'
import { scan, scanGeo } from './scan'
import { once } from './textures'

const cv = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!] as const }
const lathe = (p: number[][], seg = 72) => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), seg)
const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p)
const uvScale = (g: THREE.BufferGeometry, x: number, y: number) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * x, u.getY(i) * y); return g }

/** 主光投影片。所有场景都带一张，灯的特性恒定，切换场景不触发重新编译 */
export const gobo = (kind: 'plain' | 'window') => once('gobo:' + kind, () => {
  const S = kind === 'plain' ? 4 : 1024, [c, g] = cv(S, S)
  g.fillStyle = kind === 'plain' ? '#fff' : '#0b0a0a'; g.fillRect(0, 0, S, S)
  if (kind === 'window') {
    g.save(); g.translate(S / 2, S / 2); g.rotate(-0.05); g.filter = 'blur(5px)'; g.fillStyle = '#fff'
    for (let x = 0; x < 5; x++) for (let y = 0; y < 4; y++) g.fillRect(-440 + x * 178, -430 + y * 216, 160, 198)
    g.restore()
    // 窗外枝叶：越靠边越密，远近两层虚实不同
    const r = rng(12)
    for (const [blur, n, a, k] of [[17, 46, 0.5, 1.5], [8, 40, 0.62, 1]] as const) {
      g.save(); g.filter = `blur(${blur}px)`; g.fillStyle = `rgba(12,9,8,${a})`; g.strokeStyle = g.fillStyle; g.lineWidth = 7 * k
      for (let b = 0; b < 5; b++) {
        const x0 = 960 - b * 60 * k, y0 = -20 + b * 40, an = 2.0 + r() * 0.5
        g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x0 + Math.cos(an) * 260, y0 + Math.sin(an) * 180, x0 + Math.cos(an) * 520, y0 + Math.sin(an) * 520); g.stroke()
        for (let i = 0; i < n / 5; i++) { const t = r(), px = x0 + Math.cos(an) * 520 * t + (r() - 0.5) * 90, py = y0 + Math.sin(an) * 500 * t + (r() - 0.5) * 90; g.save(); g.translate(px, py); g.rotate(an + (r() - 0.5) * 2.2); g.beginPath(); g.ellipse(34 * k, 0, 46 * k, 13 * k, 0, 0, 7); g.fill(); g.restore() }
      }
      g.restore()
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false
  return t
})

/** 虚化的城市夜景：每个光点都是圆形焦外光斑 */
const bokeh = () => once('bokeh', () => {
  const W = 4096, H = 1024, HZ = 610, [c, g] = cv(W, H), r = rng(41)
  const k = g.createLinearGradient(0, 0, 0, H)
  for (const [o, q] of [[0, '#05070d'], [0.3, '#0a0e16'], [0.48, '#14181f'], [0.57, '#2c2624'], [0.6, '#382b25'], [0.64, '#191615'], [1, '#07080b']] as const) k.addColorStop(o, q)
  g.fillStyle = k; g.fillRect(0, 0, W, H)
  const wrap = (x: number, f: (x: number) => void) => { f(x); if (x < 200) f(x + W); if (x > W - 200) f(x - W) }
  const towers: [number, number, number, number][] = []
  for (const [n, hMax, col, blur] of [[70, 230, 'rgba(34,33,36,.75)', 9], [34, 400, 'rgba(13,15,19,.9)', 14]] as const) {
    g.save(); g.filter = `blur(${blur}px)`; g.fillStyle = col
    for (let i = 0; i < n; i++) { const w = 46 + r() * 110, x = r() * W, h = 60 + Math.pow(r(), 1.7) * hMax; wrap(x, (q) => g.fillRect(q, HZ - h, w, h + 500)); towers.push([x, w, h, blur]) }
    g.restore()
  }
  const disc = (x: number, y: number, R: number, rgb: string, a: number) => wrap(x, (q) => { const d = g.createRadialGradient(q, y, 0, q, y, R); d.addColorStop(0, `rgba(${rgb},${a * 0.72})`); d.addColorStop(0.8, `rgba(${rgb},${a * 0.84})`); d.addColorStop(0.92, `rgba(${rgb},${a})`); d.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = d; g.beginPath(); g.arc(q, y, R, 0, 7); g.fill() })
  const col = () => { const q = r(); return q < 0.52 ? '255,206,150' : q < 0.76 ? '255,170,96' : q < 0.92 ? '226,232,255' : q < 0.965 ? '255,92,70' : '120,214,206' }
  g.globalCompositeOperation = 'lighter'
  for (const [x, w, h, b] of towers) { const near = b > 10, R = near ? 17 : 9.5, n = (w * h) / (near ? 2600 : 1500) * 0.5; for (let i = 0; i < n; i++) disc(x + r() * w, HZ - h + 14 + r() * (h + (near ? 180 : 30)), R * (0.86 + r() * 0.28), col(), (near ? 0.2 : 0.13) + Math.pow(r(), 3) * 0.62) }
  // 街道车流
  for (let i = 0; i < 620; i++) { const t = Math.pow(r(), 1.5); disc(r() * W, HZ + 6 + t * 300, 8 + t * 15, r() < 0.3 ? '255,84,60' : r() < 0.7 ? '255,178,104' : '255,224,186', 0.1 + Math.pow(r(), 2.4) * 0.5) }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.set(2, 1); t.anisotropy = 4
  return t
})
const art = () => once('art', () => {
  const [c, g] = cv(720, 960), r = rng(5)
  g.fillStyle = '#e9e2d6'; g.fillRect(0, 0, 720, 960)
  g.fillStyle = '#c9825b'; g.beginPath(); g.arc(418, 330, 142, 0, 7); g.fill()
  g.fillStyle = '#5d6a5e'; g.beginPath(); g.moveTo(120, 960); g.lineTo(120, 610); g.quadraticCurveTo(250, 470, 380, 610); g.lineTo(380, 960); g.fill()
  g.fillStyle = '#2f3436'; g.beginPath(); g.moveTo(330, 960); g.lineTo(330, 730); g.quadraticCurveTo(460, 600, 592, 730); g.lineTo(592, 960); g.fill()
  g.fillStyle = '#e9e2d6'; g.fillRect(0, 846, 720, 120)
  const im = g.getImageData(0, 0, 720, 960); for (let i = 0; i < im.data.length; i += 4) { const n = (r() - 0.5) * 16; im.data[i] += n; im.data[i + 1] += n; im.data[i + 2] += n } g.putImageData(im, 0, 0)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
})

type Put = (g: THREE.BufferGeometry, m: THREE.Material, cast?: boolean) => THREE.Mesh
const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number, ry = 0) => { o.position.set(x, y, z); o.rotation.y = ry; return o }

/** 蘑菇台灯：乳白玻璃罩 + 拉丝铜立柱 */
/** 灯罩轮廓：略扁的穹顶，从顶点到边缘 */
const arc = (r: number, h: number, y: number, n: number) => Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * Math.PI * 0.5; return [r * Math.pow(Math.sin(a), 0.94), y + h * Math.cos(a)] as [number, number] })
function mushroom(add: Put, x: number, y: number, z: number, glow: number) {
  const brass = std({ color: '#b08a56', metalness: 1, roughness: 0.34 })
  at(add(merge([lathe([[0, 0], [0.3, 0], [0.315, 0.012], [0.315, 0.04], [0.3, 0.055], [0.05, 0.07], [0.036, 0.1], [0.036, 1.18], [0, 1.18]])]), brass), x, y, z)
  const shade = lathe([...arc(0.59, 0.5, 1.12, 40), [0.592, 1.108], [0.588, 1.1], [0.578, 1.1], [0.574, 1.108], ...arc(0.574, 0.484, 1.12, 40).reverse()], 128)
  // 玻璃罩越靠近灯泡越亮：顶点色控制自发光衰减
  const p = shade.attributes.position, col = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const k = 1.12 - 0.62 * Math.min(1, Math.max(0, (p.getY(i) - 1.1) / 0.52)); col.set([k, k * (0.9 + 0.1 * k), k * (0.78 + 0.2 * k)], i * 3) } shade.setAttribute('color', new THREE.BufferAttribute(col, 3))
  const m = at(new THREE.Mesh(shade, new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd9a6').multiplyScalar(glow), vertexColors: true, toneMapped: false, side: THREE.DoubleSide })), x, y, z)
  return m
}
function mug(add: Put, group: THREE.Group, x: number, z: number, color: string, ry = -0.6) {
  const c = std({ color, roughness: 0.42 }), G = new THREE.Group(); at(G, x, 0, z, ry); group.add(G)
  const cup = lathe([[0, 0.03], [0.13, 0.03], [0.14, 0.012], [0.165, 0.012], [0.19, 0.03], [0.206, 0.075], [0.21, 0.2], [0.21, 0.4], [0.2085, 0.416], [0.2, 0.42], [0.192, 0.415], [0.19, 0.4], [0.188, 0.1], [0.16, 0.055], [0, 0.05]], 96)
  const path = new THREE.CatmullRomCurve3([[0.2, 0.34], [0.27, 0.352], [0.325, 0.31], [0.335, 0.235], [0.3, 0.155], [0.2, 0.115]].map(([a, b]) => new THREE.Vector3(a, b, 0)))
  const hd = new THREE.TubeGeometry(path, 40, 0.024, 14).scale(1, 1, 1.25)
  for (const [g, m] of [[cup, c], [hd, c], [new THREE.CircleGeometry(0.189, 64).rotateX(-Math.PI / 2).translate(0, 0.35, 0), std({ color: '#1c0d06', roughness: 0.08 })]] as const) { const q = new THREE.Mesh(g, m); q.castShadow = q.receiveShadow = true; G.add(q) }
  void add
}
function plant(group: THREE.Group, x: number, z: number, s: number, ry: number) {
  const G = new THREE.Group(); at(G, x, 0, z, ry); group.add(G)
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => { const q = new THREE.Mesh(g, m); q.castShadow = q.receiveShadow = true; G.add(q); return q }
  mesh(lathe([[0, 0.02], [0.3, 0.02], [0.335, 0], [0.36, 0.03], [0.43, 0.42], [0.452, 0.66], [0.448, 0.69], [0.425, 0.69], [0.415, 0.66], [0.4, 0.58], [0, 0.58]], 96), std({ color: '#cfc7ba', roughness: 0.82, normalMap: scan('vaseN'), normalScale: new THREE.Vector2(0.6, 0.6) }))
  mesh(new THREE.CircleGeometry(0.41, 48).rotateX(-Math.PI / 2).translate(0, 0.59, 0), std({ color: '#2a211a', roughness: 1 }))
  const bark = mesh(scanGeo('barkS'), std({ map: scan('barkC'), roughness: 0.8 })), leaf = mesh(scanGeo('leafS'), std({ map: scan('leafC'), normalMap: scan('leafN'), roughness: 0.52, side: THREE.DoubleSide, color: '#d6e2c4' }))
  for (const o of [bark, leaf]) { o.scale.setScalar(s); o.position.set(-0.12 * s, 0.56, -0.2 * s); o.frustumCulled = false }
}

export function buildDesk(group: THREE.Group, add: Put) {
  // 桌面：整块胡桃木，边缘倒圆
  const wood = std({ map: scan('walnutC'), normalMap: scan('walnutN'), roughnessMap: scan('walnutR'), roughness: 0.78, color: '#8f8177', normalScale: new THREE.Vector2(0.7, 0.7) })
  const top = slab({ w: 13, d: 5.4, r: 0.1, y0: -0.3, y1: 0, rt: 0.035, rb: 0.035, seg: 8 })
  at(add(uvScale(top, 1 / 8, 1 / 8), wood), 0, 0, -0.45)
  // 灰泥墙与房间
  const wall = std({ color: '#d3ccc2', roughness: 0.94, normalMap: scan('plasterN'), normalScale: new THREE.Vector2(0.55, 0.55) })
  at(add(uvScale(new THREE.PlaneGeometry(26, 15), 26 / 6, 15 / 6), wall, false), 0, 1, -4.3)
  const room = new THREE.Mesh(new THREE.BoxGeometry(26, 15, 22), std({ color: '#c9c2b8', roughness: 0.96, side: THREE.BackSide })); room.position.set(0, 1, 6.68); room.receiveShadow = true; group.add(room)
  at(add(new THREE.PlaneGeometry(26, 22).rotateX(-Math.PI / 2), std({ color: '#57493d', roughness: 0.85 }), false), 0, -6.4, 6.6)
  plant(group, -3.6, -2.5, 0.31, 2.2)
  // 靠墙的画
  const G = new THREE.Group(); at(G, 3.55, 0.02, -3.98); G.rotation.x = -0.075; group.add(G)
  const fr = (g: THREE.BufferGeometry, m: THREE.Material) => { const q = new THREE.Mesh(g, m); q.castShadow = q.receiveShadow = true; G.add(q) }
  const w = 2.25, h = 3, t = 0.055
  fr(merge([box(w, t, 0.12, 0, t / 2, 0), box(w, t, 0.12, 0, h - t / 2, 0), box(t, h, 0.12, -w / 2 + t / 2, h / 2, 0), box(t, h, 0.12, w / 2 - t / 2, h / 2, 0)]), std({ color: '#4a3524', roughness: 0.55 }))
  fr(new THREE.PlaneGeometry(w - 0.06, h - 0.06).translate(0, h / 2, 0), std({ color: '#efe9de', roughness: 0.9 }))
  fr(new THREE.PlaneGeometry(1.5, 2).translate(0, h / 2 + 0.04, 0.004), std({ map: art(), roughness: 0.92 }))
  // 两本书与台灯
  const book = (y: number, bw: number, bd: number, bh: number, c: string, ry: number, x = 2.95, z = -2.35) => {
    at(add(merge([slab({ w: bw, d: bd, r: 0.02, y0: 0, y1: 0.018, seg: 3 }), slab({ w: bw, d: bd, r: 0.02, y0: bh - 0.018, y1: bh, seg: 3 }), box(0.02, bh, bd, -bw / 2 + 0.01, bh / 2, 0)]), std({ color: c, roughness: 0.86, normalMap: scan('linenN'), normalScale: new THREE.Vector2(0.8, 0.8) })), x, y, z, ry)
    at(add(box(bw - 0.05, bh - 0.036, bd - 0.05, 0.004, bh / 2, 0), std({ color: '#e6ddcd', roughness: 0.95 })), x, y, z, ry)
  }
  book(0, 1.75, 1.25, 0.2, '#47504a', 0.06); book(0.2, 1.6, 1.12, 0.15, '#b9a68c', -0.05)
  group.add(mushroom(add, 2.95, 0.35, -2.35, 1.25))
  mug(add, group, 2.72, 0.62, '#ded6c8')
  // 皮面笔记本与笔
  const nx = -2.78, nz = 0.72, nr = 0.16
  at(add(merge([slab({ w: 1.12, d: 1.56, r: 0.06, y0: 0, y1: 0.016, seg: 6 }), slab({ w: 1.12, d: 1.56, r: 0.06, y0: 0.092, y1: 0.108, rt: 0.006, seg: 6 }), box(0.03, 0.1, 1.5, -0.545, 0.054, 0)]), std({ color: '#3b2d25', roughness: 0.6, normalMap: scan('leatherN'), normalScale: new THREE.Vector2(1.1, 1.1) })), nx, 0, nz, nr)
  at(add(box(1.07, 0.078, 1.5, 0.006, 0.054, 0), std({ color: '#ece4d6', roughness: 0.95 })), nx, 0, nz, nr)
  at(add(merge([cyl(0.024, 0.62, 28, 0, 0, 0), new THREE.ConeGeometry(0.024, 0.09, 28).rotateX(Math.PI).translate(0, -0.355, 0), cyl(0.026, 0.02, 28, 0, 0.02, 0), cyl(0.0245, 0.3, 28, 0, 0.44, 0)]).rotateX(Math.PI / 2), std({ color: '#1b1b1d', metalness: 0.7, roughness: 0.32 })), nx + 0.08, 0.134, nz, 0.78)
  return { color: '#ffc78c', intensity: 3.2, distance: 7, pos: [2.95, 1.55, -2.35] as [number, number, number] }
}

export function buildNight(group: THREE.Group, add: Put) {
  const stone = std({ color: '#4a484a', map: scan('cementC'), roughness: 0.62, metalness: 0 })
  at(add(uvScale(slab({ w: 13, d: 5.4, r: 0.1, y0: -0.24, y1: 0, rt: 0.03, seg: 8 }), 1 / 7, 1 / 7), stone), 0, 0, -0.3)
  const city = new THREE.Mesh(new THREE.CylinderGeometry(60, 60, 58, 96, 1, true), new THREE.MeshBasicMaterial({ map: bokeh(), side: THREE.BackSide, color: new THREE.Color(1.75, 1.75, 1.75), toneMapped: false, depthWrite: false })); city.position.y = 3.5; city.renderOrder = -9; group.add(city)
  for (const [y, c] of [[32.4, '#05070d'], [-25.4, '#07080b']] as const) { const p = new THREE.Mesh(new THREE.CircleGeometry(61, 48).rotateX(y > 0 ? Math.PI / 2 : -Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(c), toneMapped: false, depthWrite: false })); p.position.y = y; p.renderOrder = -9; group.add(p) }
  const frame = std({ color: '#0d0d0f', roughness: 0.5, metalness: 0.6 }), F: THREE.BufferGeometry[] = []
  for (let i = -2; i <= 2; i++) F.push(box(0.09, 13, 0.14, i * 5.2 + 2.6, 1, -5.8))
  F.push(box(27, 0.1, 0.14, 0, -4.2, -5.8)); add(merge(F), frame, false)
  group.add(mushroom(add, 3.35, 0, -2.45, 1.15))
  mug(add, group, 2.85, 0.5, '#77757a')
  return { color: '#ffb978', intensity: 3.4, distance: 9, pos: [3.35, 1.02, -2.45] as [number, number, number] }
}
export const bokehMap = bokeh
