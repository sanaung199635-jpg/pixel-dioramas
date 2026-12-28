// 16 英寸笔记本的程序化模型。单位：分米（1 unit = 10cm）。
// 几何体与贴图在模块级缓存，多层电脑之间共享；材质按机器独立创建以支持不同颜色与背光。
import { BODY, type BodyColor } from './meta'
import * as THREE from 'three'
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js'
import { APPLE_PATH, at, box, cyl, merge, plate, roundedShape, sideCutter, slab, subtract } from './geometry'
import { KEYS, KB_Z, PITCH_X, PITCH_Z, keyRect } from './keys'
import * as T from './textures'
import { backGeometry, backLabels, scissorGeo } from './backs'
import { PARTS, type PartInfo } from './partsInfo'
import { rng } from '../core/util'

export const DIM = {
  W: 3.557, D: 2.481, R: 0.128,
  base0: 0.013, baseTop: 0.118, plateH: 0.0125,
  lidT: 0.046, gap: 0.003,
  screenW: 3.446, screenH: 2.2276, foot: 0.011,
}
const { W, D, R } = DIM
export const HINGE = new THREE.Vector3(0, DIM.baseTop + DIM.gap + DIM.lidT / 2, -D / 2 + DIM.lidT / 2)
const LID_CZ = D / 2 - DIM.lidT / 2 // 屏幕盖中心（转轴坐标系）
export const SCREEN_CZ = D - DIM.lidT / 2 - 0.052 - DIM.screenH / 2

const G = <T,>(k: string, f: () => T) => T.once('geo:' + k, f)

/* ---------- 共享几何体 ---------- */
const appleShapes = () => G('appleShapes', () => {
  const d = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${APPLE_PATH}"/></svg>`)
  return d.paths.flatMap((p) => SVGLoader.createShapes(p))
})
const appleGeo = () => G('apple', () => {
  const g = new THREE.ShapeGeometry(appleShapes(), 24)
  g.computeBoundingBox()
  const b = g.boundingBox!
  g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, 0)
  const s = 0.4 / (b.max.y - b.min.y)
  // SVG 的 Y 轴朝下：SVG 下 → 盖内侧(-Z)，右 → -X，法线 +Y
  g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(-s, 0, 0), new THREE.Vector3(0, 0, -s), new THREE.Vector3(0, s, 0)))
  const ix = g.index!.array // 镜像后翻转绕序
  for (let i = 0; i < ix.length; i += 3) { const a = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = a }
  return g
})

const PORTS = {
  L: [
    { k: 'magsafe', z: -0.93, w: 0.19, h: 0.043, r: 0.021 },
    { k: 'usbc', z: -0.68, w: 0.092, h: 0.034, r: 0.0168 },
    { k: 'usbc', z: -0.5, w: 0.092, h: 0.034, r: 0.0168 },
    { k: 'jack', z: -0.32, w: 0.039, h: 0.039, r: 0.0194 },
  ],
  R: [
    { k: 'sd', z: -0.86, w: 0.25, h: 0.026, r: 0.006 },
    { k: 'usbc', z: -0.6, w: 0.092, h: 0.034, r: 0.0168 },
    { k: 'hdmi', z: -0.4, w: 0.152, h: 0.052, r: 0.012 },
  ],
}
const PORT_Y = 0.064

const topcaseGeo = () => G('topcase', () => {
  const body = slab({ w: W, d: D, r: R, y0: DIM.base0, y1: DIM.baseTop, rb: 0.003, rt: 0.0055, seg: 16, arc: 4 })
  const cut: THREE.BufferGeometry[] = [
    slab({ w: W - 0.11, d: D - 0.11, r: R - 0.05, y0: -0.05, y1: DIM.baseTop - 0.031, seg: 8 }),
    at(slab({ w: 2.79, d: 1.142, r: 0.03, y0: DIM.baseTop - 0.0225, y1: 0.3, seg: 8 }), 0, 0, KB_Z),
    at(slab({ w: 1.616, d: 1.006, r: 0.045, y0: DIM.baseTop - 0.0125, y1: 0.31, seg: 8 }), 0, 0, 0.688),
    // 后缘转轴槽
    at(box(2.98, 0.08, 0.075), 0, DIM.baseTop + 0.004, -D / 2 + 0.062),
    // 前缘开盖凹槽
    at(slab({ w: 0.62, d: 0.075, r: 0.036, y0: DIM.baseTop - 0.011, y1: 0.33, seg: 8, rb: 0.009 }), 0, 0, D / 2 + 0.004),
  ]
  for (const p of PORTS.L) cut.push(sideCutter(p.w, p.h, p.r, -W / 2 - 0.02, -W / 2 + 0.09, PORT_Y, p.z))
  for (const p of PORTS.R) cut.push(sideCutter(p.w, p.h, p.r, W / 2 - 0.09, W / 2 + 0.02, PORT_Y, p.z))
  return subtract(body, cut)
})
const lidGeo = () => G('lid', () => {
  const t = DIM.lidT
  const s = slab({ w: W, d: D, r: R, y0: -t / 2, y1: t / 2, rb: 0.003, rt: [0.03, 0.02], seg: 16, arc: 7 })
  const c = slab({ w: W - 0.022, d: D - 0.022, r: R - 0.01, y0: -t, y1: -t / 2 + 0.02, seg: 14 })
  return at(subtract(s, [c]), 0, 0, LID_CZ)
})
const bottomGeo = () => G('bottom', () => {
  const s = slab({ w: W - 0.004, d: D - 0.004, r: R, y0: 0, y1: DIM.plateH, rb: [0.075, 0.0118], seg: 16, arc: 8 })
  const cut: THREE.BufferGeometry[] = []
  for (const x of [-1, 1]) for (const z of [-1, 1]) cut.push(cyl(0.12, 0.01, 40, x * 1.42, 0, z * 0.9))
  for (const [x, z] of SCREWS) cut.push(cyl(0.022, 0.016, 20, x, 0, z))
  return subtract(s, cut)
})
const SCREWS: [number, number][] = [[-1.62, -1.1], [-0.55, -1.13], [0.55, -1.13], [1.62, -1.1], [-1.62, 1.1], [-0.55, 1.13], [0.55, 1.13], [1.62, 1.1]]

/** 接口金属壳：带内腔的胶囊 */
function receptacle(w: number, h: number, r: number, len: number) {
  const s = roundedShape(w, h, r)
  const t = 0.0035
  s.holes.push(roundedShape(w - t * 2, h - t * 2, Math.max(r - t, 0.001)))
  const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false, curveSegments: 10 })
  g.rotateY(Math.PI / 2)
  return g
}

/* ---------- 模型装配 ---------- */
export interface Part { info: PartInfo; obj: THREE.Group; home: THREE.Vector3 }
export interface MacModel {
  root: THREE.Group
  lid: THREE.Group
  screen: THREE.Mesh
  screenAnchor: THREE.Object3D
  parts: Map<string, Part>
  keyMeshes: THREE.InstancedMesh[]
  deckTargets: THREE.Object3D[]
  setColor(c: BodyColor): void
  setScreenOn(v: number): void
  setBacklight(v: number): void
  pressKey(i: number, v: number): void
  flushKeys(): void
  spinFans(rad: number): void
  setLOD(far: boolean): void
  /** 显示零件背面细节（仅拆解时需要） */
  setDetail(on: boolean): void
  highlight(id: string | null): void
  dispose(): void
}

const M4 = new THREE.Matrix4()
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const DUMMY = new THREE.Object3D()
function instances(geo: THREE.BufferGeometry, mat: THREE.Material, list: { p: [number, number, number]; s?: [number, number, number]; r?: number }[]) {
  const m = new THREE.InstancedMesh(geo, mat, list.length)
  list.forEach((l, i) => {
    DUMMY.position.set(...l.p); DUMMY.scale.set(...(l.s ?? [1, 1, 1])); DUMMY.rotation.set(0, l.r ?? 0, 0)
    DUMMY.updateMatrix(); m.setMatrixAt(i, DUMMY.matrix)
  })
  m.computeBoundingSphere()
  return m
}

export function buildMacBook(): MacModel {
  const mats: THREE.Material[] = []
  const std = (o: THREE.MeshPhysicalMaterialParameters & { physical?: boolean }) => {
    const { physical, ...p } = o
    const m = physical ? new THREE.MeshPhysicalMaterial(p) : new THREE.MeshStandardMaterial(p as THREE.MeshStandardMaterialParameters)
    mats.push(m)
    return m
  }
  const ns = (v: number) => new THREE.Vector2(v, v)
  const M = {
    body: std({ metalness: 1, roughness: 0.5, normalMap: T.blastNormal(), normalScale: ns(0.16), roughnessMap: T.blastRough() }),
    bodyDark: std({ metalness: 1, roughness: 0.6, normalMap: T.blastNormal(), normalScale: ns(0.2) }),
    logo: std({ metalness: 1, roughness: 0.09 }),
    well: std({ color: '#0b0b0c', metalness: 0.2, roughness: 0.7 }),
    key: std({ color: '#0e0e10', metalness: 0, roughness: 0.52, normalMap: T.plasticNormal(), normalScale: ns(0.16) }),
    glassPad: std({ physical: true, metalness: 0.55, roughness: 0.36, clearcoat: 0.55, clearcoatRoughness: 0.28 }),
    black: std({ color: '#060607', metalness: 0.1, roughness: 0.42 }),
    rubber: std({ color: '#0c0c0d', roughness: 0.92, metalness: 0 }),
    bezel: std({ physical: true, color: '#020203', metalness: 0, roughness: 0.07, clearcoat: 1, clearcoatRoughness: 0.03 }),
    steel: std({ color: '#a9abb0', metalness: 1, roughness: 0.28 }),
    darkSteel: std({ color: '#3b3d42', metalness: 1, roughness: 0.4 }),
    gold: std({ color: '#d9a552', metalness: 1, roughness: 0.24 }),
    copper: std({ color: '#c8764a', metalness: 1, roughness: 0.27, normalMap: T.blastNormal(), normalScale: ns(0.08) }),
    pcb: std({ map: T.pcbMaps().map, normalMap: T.pcbMaps().normal, metalnessMap: T.pcbMaps().orm, roughnessMap: T.pcbMaps().orm, metalness: 1, roughness: 1, normalScale: ns(0.8) }),
    chip: std({ color: '#131417', metalness: 0.15, roughness: 0.46 }),
    ceramic: std({ color: '#8f7a5c', metalness: 0, roughness: 0.6 }),
    die: std({ physical: true, map: T.dieMaps().map, normalMap: T.dieMaps().normal, normalScale: ns(0.75), metalness: 0.92, roughness: 0.27, iridescence: 1, iridescenceIOR: 1.9, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 520, clearcoat: 0.5, clearcoatRoughness: 0.08 }),
    etch: std({ map: T.chipLabel(), alphaMap: null, transparent: true, metalness: 0.9, roughness: 0.2, color: '#ffffff', emissive: '#cfe0ff', emissiveIntensity: 0.22, emissiveMap: T.chipLabel(), polygonOffset: true, polygonOffsetFactor: -2 }),
    battery: std({ physical: true, color: '#17181b', metalness: 0.35, roughness: 0.42, clearcoat: 0.3, clearcoatRoughness: 0.4 }),
    batteryLabel: std({ map: T.batteryLabel(), metalness: 0.1, roughness: 0.5 }),
    led: std({ color: '#e9edf5', roughness: 0.6, metalness: 0, emissive: '#bcd2ff', emissiveIntensity: 0.35 }),
    lcd: std({ physical: true, color: '#0a0d18', metalness: 0.6, roughness: 0.16, iridescence: 0.4, iridescenceIOR: 1.6, iridescenceThicknessMinimum: 220, iridescenceThicknessMaximum: 460 }),
    lens: std({ physical: true, color: '#0a1024', metalness: 0.4, roughness: 0.05, clearcoat: 1 }),
    fan: std({ color: '#1d1f23', metalness: 0.35, roughness: 0.44 }),
    port: std({ color: '#121214', metalness: 0.7, roughness: 0.55 }),
    touch: std({ physical: true, color: '#070708', metalness: 0, roughness: 0.4, clearcoat: 0.25, clearcoatRoughness: 0.35 }),
    sheet: std({ color: '#6f7278', metalness: 1, roughness: 0.42 }),
    film: std({ color: '#5c5f66', metalness: 0, roughness: 0.8 }),
    thermal: std({ color: '#50545b', metalness: 0, roughness: 0.92 }),
    label: std({ map: backLabels(), color: '#7d7f84', transparent: true, depthWrite: false, metalness: 0, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2 }),
    dot: std({ color: '#050506', metalness: 0, roughness: 0.9 }),
    text: std({ map: T.bottomText(), transparent: true, opacity: 0.4, metalness: 0.4, roughness: 0.6, color: '#c8c8cc', polygonOffset: true, polygonOffsetFactor: -2 }),
  }

  const root = new THREE.Group()
  const lid = new THREE.Group()
  lid.position.copy(HINGE)
  root.add(lid)
  const parts = new Map<string, Part>()
  const LID_PARTS = new Set(['lidHousing', 'backlight', 'lcd', 'glass', 'camera'])
  for (const info of PARTS) {
    const obj = new THREE.Group()
    obj.name = info.id
    obj.userData.part = info.id
    ;(LID_PARTS.has(info.id) ? lid : root).add(obj)
    parts.set(info.id, { info, obj, home: V(0, 0, 0) })
  }
  const P = (id: string) => parts.get(id)!.obj
  const add = (id: string, geo: THREE.BufferGeometry, mat: THREE.Material, shadow = true) => {
    const m = new THREE.Mesh(geo, mat)
    m.castShadow = shadow; m.receiveShadow = true
    P(id).add(m)
    return m
  }
  const addI = (id: string, m: THREE.InstancedMesh, shadow = false) => { m.castShadow = shadow; m.receiveShadow = true; P(id).add(m); return m }

  /* ===== 屏幕盖 ===== */
  const t = DIM.lidT
  add('lidHousing', lidGeo(), M.body)
  const logo = add('lidHousing', appleGeo(), M.logo, false)
  logo.position.set(0, t / 2 + 0.0004, LID_CZ)

  const inner = (y0: number, y1: number, inset: number, key: string) => G(key, () => at(slab({ w: W - inset * 2, d: D - inset * 2, r: R - inset, y0, y1, seg: 14, rb: 0.0012 }), 0, 0, LID_CZ))
  add('backlight', inner(-t / 2 + 0.013, -t / 2 + 0.019, 0.05, 'bl'), M.sheet)
  {
    const l: { p: [number, number, number] }[] = []
    for (let i = 0; i < 72; i++) for (let j = 0; j < 46; j++) l.push({ p: [(i - 35.5) * 0.0475, -t / 2 + 0.0126, SCREEN_CZ + (j - 22.5) * 0.0478] })
    addI('backlight', instances(G('ledG', () => new THREE.CircleGeometry(0.006, 8).rotateX(Math.PI / 2)), M.led, l))
  }
  add('lcd', inner(-t / 2 + 0.0075, -t / 2 + 0.012, 0.045, 'lcdG'), M.lcd)
  add('lcd', G('lcdFlex', () => merge([-0.9, -0.3, 0.3, 0.9].map((x) => box(0.3, 0.004, 0.06, x, -t / 2 + 0.014, 0.06)))), M.gold)

  add('glass', inner(-t / 2 + 0.0004, -t / 2 + 0.0065, 0.013, 'glassG'), M.bezel)
  // 橡胶密封圈
  add('glass', G('gasket', () => {
    const s = roundedShape(W - 0.02, D - 0.02, R - 0.01)
    s.holes.push(roundedShape(W - 0.034, D - 0.034, R - 0.018))
    return at(plate(s, -t / 2 - 0.0012, -t / 2 + 0.003, 0, 20), 0, 0, LID_CZ)
  }), M.rubber, false)

  const screenAnchor = new THREE.Object3D()
  screenAnchor.position.set(0, -t / 2 - 0.0002, SCREEN_CZ)
  screenAnchor.rotation.x = Math.PI / 2
  P('glass').add(screenAnchor)
  // “打孔”屏幕：输出 alpha=0，让画布后方的实时 DOM 系统透出来，同时叠加真实玻璃反射
  const screenOff = { value: 1 }
  const holeMat = new THREE.MeshPhysicalMaterial({ color: '#000', roughness: 0.06, metalness: 0, specularIntensity: 0.55, polygonOffset: true, polygonOffsetFactor: -1 })
  holeMat.onBeforeCompile = (s) => {
    s.uniforms.uOff = screenOff
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uOff;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.rgb *= mix(0.42, 1.0, uOff);\n gl_FragColor.a = uOff;')
  }
  mats.push(holeMat)
  const screen = new THREE.Mesh(G('screen', () => new THREE.ShapeGeometry(roundedShape(DIM.screenW, DIM.screenH, [0.062, 0.062, 0.004, 0.004]), 12)), holeMat)
  screen.name = 'screen'
  screenAnchor.add(screen)
  // 刘海
  const notch = new THREE.Mesh(G('notch', () => {
    const w = 0.372, h = 0.064, r = 0.022, y1 = DIM.screenH / 2 + 0.001, s = new THREE.Shape()
    s.moveTo(-w / 2 - r, y1); s.absarc(-w / 2 - r, y1 - r, r, Math.PI / 2, 0, true)
    s.lineTo(-w / 2, y1 - h + r); s.absarc(-w / 2 + r, y1 - h + r, r, Math.PI, Math.PI * 1.5, false)
    s.lineTo(w / 2 - r, y1 - h); s.absarc(w / 2 - r, y1 - h + r, r, -Math.PI / 2, 0, false)
    s.lineTo(w / 2, y1 - r); s.absarc(w / 2 + r, y1 - r, r, Math.PI, Math.PI / 2, true)
    return new THREE.ShapeGeometry(s, 10)
  }), M.black)
  notch.position.z = 0.0006
  screenAnchor.add(notch)

  // 摄像头
  const camY = -t / 2 - 0.0011, camZ = SCREEN_CZ + DIM.screenH / 2 - 0.028
  add('camera', G('camBody', () => at(slab({ w: 0.3, d: 0.05, r: 0.012, y0: -t / 2 + 0.004, y1: -t / 2 + 0.014, seg: 6 }), 0, 0, camZ)), M.chip)
  add('camera', G('camRing', () => at(new THREE.TorusGeometry(0.0125, 0.0014, 10, 36).rotateX(Math.PI / 2), 0, camY, camZ)), M.darkSteel, false)
  add('camera', G('camLens', () => at(new THREE.SphereGeometry(0.0118, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.16, 1).rotateX(Math.PI), 0, camY, camZ)), M.lens, false)
  add('camera', G('camSensor', () => merge([at(new THREE.CircleGeometry(0.004, 16).rotateX(Math.PI / 2), 0.045, camY, camZ), at(new THREE.CircleGeometry(0.003, 16).rotateX(Math.PI / 2), -0.045, camY, camZ)])), M.lens, false)

  /* ===== 转轴 ===== */
  add('hinge', G('hinge', () => at(new THREE.CylinderGeometry(0.0195, 0.0195, 2.92, 28).rotateZ(Math.PI / 2), 0, HINGE.y - 0.012, HINGE.z + 0.022)), M.black)
  add('hinge', G('hingeArm', () => merge([-1, 1].flatMap((s) => [
    new THREE.CylinderGeometry(0.0135, 0.0135, 0.2, 24).rotateZ(Math.PI / 2).translate(s * 1.36, HINGE.y - 0.024, HINGE.z + 0.03),
    box(0.17, 0.006, 0.15, s * 1.34, DIM.baseTop - 0.038, HINGE.z + 0.12),
  ]))), M.steel)
  add('hinge', G('hingeScrew', () => merge([-1, 1].flatMap((s) => [-0.05, 0.05].map((dx) => cyl(0.014, 0.006, 20, s * 1.34 + dx, DIM.baseTop - 0.033, HINGE.z + 0.15))))), M.darkSteel)

  /* ===== 机身 ===== */
  const topcase = add('topcase', topcaseGeo(), M.body)
  const wellFloor = add('topcase', G('wellFloor', () => {
    const s = roundedShape(2.788, 1.14, 0.03)
    return at(plate(s, DIM.baseTop - 0.0224, DIM.baseTop - 0.0211, 0), 0, 0, KB_Z)
  }), M.well, false)
  // 扬声器微孔（实例化）与远景 LOD 条带
  const holes: { p: [number, number, number] }[] = []
  for (const s of [-1, 1]) for (let i = 0; i < 20; i++) for (let j = 0; j < 98; j++) holes.push({ p: [s * (1.462 + i * 0.0117), DIM.baseTop + 0.0004, KB_Z + (j - 48.5) * 0.0116 + (i % 2) * 0.0058] })
  const grille = addI('topcase', instances(G('hole', () => new THREE.CircleGeometry(0.0033, 8).rotateX(-Math.PI / 2)), M.dot, holes))
  const grilleFar = add('topcase', G('grilleFar', () => merge([-1, 1].map((s) => new THREE.PlaneGeometry(0.232, 1.14).rotateX(-Math.PI / 2).translate(s * 1.573, DIM.baseTop + 0.0004, KB_Z)))), std({ color: '#000', transparent: true, opacity: 0.22, roughness: 0.9 }), false)
  grilleFar.visible = false

  /* ===== 键盘 ===== */
  const glowMat = new THREE.MeshBasicMaterial({ map: T.keyGlow(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false })
  mats.push(glowMat)
  const kbPlane = (y: number) => {
    const g = new THREE.PlaneGeometry(T.KB_W, T.KB_D).rotateX(-Math.PI / 2).translate(0, y, KB_Z)
    return g // flipY=false + 平面 UV：v 由远端 1 → 近端 0，这里翻转
  }
  add('kbSheet', G('kbSheet', () => at(slab({ w: 2.77, d: 1.12, r: 0.028, y0: DIM.baseTop - 0.0286, y1: DIM.baseTop - 0.0232, seg: 5 }), 0, 0, KB_Z)), M.darkSteel)
  const glow = add('kbSheet', G('kbGlow', () => { const g = kbPlane(DIM.baseTop - 0.02); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i)); return g }), glowMat, false)
  glow.receiveShadow = false

  const capH = 0.0165, capY = DIM.baseTop - 0.0178
  const classes = new Map<string, number[]>()
  KEYS.forEach((k, i) => { if (k.code === 'Power') return; const q = keyRect(k); const c = `${q.w.toFixed(4)}x${q.d.toFixed(4)}`; classes.set(c, [...(classes.get(c) ?? []), i]) })
  const keyMeshes: THREE.InstancedMesh[] = []
  const slot: ({ m: THREE.InstancedMesh; j: number } | null)[] = KEYS.map(() => null)
  classes.forEach((ids, c) => {
    const [w, d] = c.split('x').map(Number)
    const g = G('key' + c, () => slab({ w, d, r: 0.021, y0: 0, y1: capH, rt: [0.0045, 0.0032], seg: 6, arc: 4 }))
    const m = addI('keyboard', new THREE.InstancedMesh(g, M.key, ids.length))
    m.userData.keys = ids
    ids.forEach((i, j) => (slot[i] = { m, j }))
    keyMeshes.push(m)
  })
  // 字符：每个键一个小平面，实例属性提供 UV 区域，随按键一起下压
  const legendMat = new THREE.MeshStandardMaterial({ map: T.keyLegends(), transparent: true, roughness: 0.5, metalness: 0, color: '#b9bac0', emissive: '#ffffff', emissiveMap: T.keyLegends(), emissiveIntensity: 0, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false })
  legendMat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aRect;').replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv = aRect.xy + uv * aRect.zw;\n vEmissiveMapUv = vMapUv;')
  }
  mats.push(legendMat)
  const legendGeo = G('legendG', () => {
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    const uv = g.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i))
    const a = new Float32Array(KEYS.length * 4)
    KEYS.forEach((k, i) => { const q = keyRect(k); a.set([(q.x - q.w / 2 + T.KB_W / 2) / T.KB_W, (q.z - q.d / 2 - KB_Z + T.KB_D / 2) / T.KB_D, q.w / T.KB_W, q.d / T.KB_D], i * 4) })
    g.setAttribute('aRect', new THREE.InstancedBufferAttribute(a, 4))
    return g
  })
  const legends = addI('keyboard', new THREE.InstancedMesh(legendGeo, legendMat, KEYS.length))
  legends.castShadow = false
  legends.renderOrder = 2

  // Touch ID / 电源键
  const pk = KEYS.findIndex((k) => k.code === 'Power'), pr = keyRect(KEYS[pk])
  const power = new THREE.Group()
  power.position.set(pr.x, capY, pr.z)
  P('touchid').add(power)
  const pw = (g: THREE.BufferGeometry, m: THREE.Material) => { const x = new THREE.Mesh(g, m); x.receiveShadow = true; x.userData.power = true; power.add(x); return x }
  pw(G('pwCap', () => slab({ w: pr.w, d: pr.d, r: 0.021, y0: 0, y1: capH, rt: [0.0045, 0.0032], seg: 6, arc: 4 })), M.key)
  pw(G('pwRing', () => new THREE.TorusGeometry(0.056, 0.0026, 12, 56).rotateX(Math.PI / 2).scale(1, 0.6, 1).translate(0, capH, 0)), M.darkSteel)
  pw(G('pwGlass', () => new THREE.CircleGeometry(0.0545, 48).rotateX(-Math.PI / 2).translate(0, capH + 0.0004, 0)), M.touch)
  add('touchid', G('pwFlex', () => box(0.05, 0.003, 0.2, pr.x, DIM.baseTop - 0.0235, pr.z + 0.02)), M.gold)

  const clips = addI('keyboard', new THREE.InstancedMesh(scissorGeo(), M.film, KEYS.length))
  clips.castShadow = false
  clips.userData.back = true

  const press = new Float32Array(KEYS.length)
  let keysDirty = true
  const flushKeys = () => {
    if (!keysDirty) return
    keysDirty = false
    KEYS.forEach((k, i) => {
      const q = keyRect(k), y = capY - press[i] * 0.0095, s = slot[i]
      if (s) s.m.setMatrixAt(s.j, M4.makeTranslation(q.x, y, q.z))
      M4.makeScale(q.w, 1, q.d).setPosition(q.x, y + capH + 0.0003, q.z)
      legends.setMatrixAt(i, M4)
      const k1 = i === pk ? 0 : Math.min(1, q.d / 0.15, q.w / 0.13)
      clips.setMatrixAt(i, M4.makeScale(k1, 1, k1).setPosition(q.x, y, q.z))
    })
    power.position.y = capY - press[pk] * 0.0085
    keyMeshes.forEach((m) => (m.instanceMatrix.needsUpdate = true))
    legends.instanceMatrix.needsUpdate = clips.instanceMatrix.needsUpdate = true
  }
  flushKeys()
  keyMeshes.forEach((m) => m.computeBoundingSphere())
  legends.computeBoundingSphere(); clips.computeBoundingSphere()

  /* ===== 触控板 ===== */
  const pad = add('trackpad', G('pad', () => at(slab({ w: 1.604, d: 0.994, r: 0.041, y0: DIM.baseTop - 0.0118, y1: DIM.baseTop - 0.0007, rt: 0.0016, seg: 10, arc: 3 }), 0, 0, 0.688)), M.glassPad)
  pad.name = 'trackpad'
  add('trackpad', G('padBack', () => merge([
    at(slab({ w: 1.5, d: 0.88, r: 0.03, y0: DIM.baseTop - 0.0165, y1: DIM.baseTop - 0.0122, seg: 4 }), 0, 0, 0.688),
    box(0.34, 0.006, 0.2, 0, DIM.baseTop - 0.0185, 0.688),
  ])), M.darkSteel)

  /* ===== 主板 ===== */
  const boardY = 0.05
  add('logic', G('board', () => {
    const s = new THREE.Shape()
    const pts: [number, number][] = [[-1.6, 1.12], [1.6, 1.12], [1.6, 0.12], [1.3, 0.12], [1.22, 0.2], [0.66, 0.2], [0.58, 0.1], [-0.58, 0.1], [-0.66, 0.2], [-1.22, 0.2], [-1.3, 0.12], [-1.6, 0.12]]
    pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)))
    s.closePath()
    for (const x of [-1.08, 1.08]) { const h = new THREE.Path(); h.absarc(x, 0.66, 0.318, 0, Math.PI * 2, true); s.holes.push(h) }
    for (const [x, y] of [[-1.52, 1.04], [1.52, 1.04], [-0.5, 0.18], [0.5, 0.18], [0, 1.05]]) { const h = new THREE.Path(); h.absarc(x, y, 0.026, 0, Math.PI * 2, true); s.holes.push(h) }
    return plate(s, boardY, boardY + 0.008, 0, 28)
  }), M.pcb)
  {
    const r = rng(12)
    const free = (x: number, z: number, m = 0.02) => {
      if (Math.abs(x) > 1.56 || z < -1.09 || z > -0.14) return false
      if (Math.abs(x) < 0.37 + m && Math.abs(z + 0.55) < 0.3 + m) return false
      for (const fx of [-1.08, 1.08]) if (Math.hypot(x - fx, z + 0.66) < 0.35 + m) return false
      return true
    }
    const caps: any[] = [], res: any[] = [], ics: any[] = [], ends: any[] = []
    let guard = 0
    while (caps.length < 520 && guard++ < 6000) {
      const x = (r() - 0.5) * 3.2, z = -1.1 + r() * 0.98
      const n = 1 + ((r() * 6) | 0), v = r() < 0.5
      for (let k = 0; k < n; k++) {
        const px = x + (v ? k * 0.021 : 0), pz = z + (v ? 0 : k * 0.021)
        if (!free(px, pz)) continue
        const s = 0.8 + r() * 0.7
        ;(r() < 0.72 ? caps : res).push({ p: [px, boardY + 0.008 + 0.004 * s, pz], s: [s, s, s], r: v ? 0 : Math.PI / 2 })
        ends.push({ p: [px, boardY + 0.008 + 0.0038 * s, pz], s: [s, s, s], r: v ? 0 : Math.PI / 2 })
      }
    }
    guard = 0
    while (ics.length < 46 && guard++ < 900) {
      const x = (r() - 0.5) * 3.1, z = -1.08 + r() * 0.94, s = 0.6 + r() * 1.7
      if (free(x, z, 0.05 * s)) ics.push({ p: [x, boardY + 0.0125, z], s: [s, 1, s * (0.7 + r() * 0.5)] })
    }
    const c = G('smd', () => box(0.008, 0.008, 0.012)), e = G('smdEnd', () => merge([box(0.0084, 0.0084, 0.003, 0, 0, 0.0062), box(0.0084, 0.0084, 0.003, 0, 0, -0.0062)]))
    addI('logic', instances(c, M.ceramic, caps)); addI('logic', instances(c, M.chip, res)); addI('logic', instances(e, M.steel, ends))
    addI('logic', instances(G('ic', () => slab({ w: 0.07, d: 0.07, r: 0.003, y0: -0.0045, y1: 0.0055, rt: 0.0012, seg: 2, arc: 1 })), M.chip, ics))
  }
  add('logic', G('conn', () => merge([[-0.5, -0.2, 0.26], [0.5, -0.2, 0.26], [0, -0.17, 0.3], [-0.5, -1.03, 0.22], [0.52, -1.03, 0.22]].map(([x, z, w]) => box(w, 0.013, 0.035, x, boardY + 0.0145, z)))), M.black)
  add('logic', G('connPin', () => merge([[-0.5, -0.2, 0.24], [0.5, -0.2, 0.24], [0, -0.17, 0.28], [-0.5, -1.03, 0.2], [0.52, -1.03, 0.2]].map(([x, z, w]) => box(w, 0.003, 0.012, x, boardY + 0.0215, z)))), M.gold)
  const shield = (x: number, z: number, w: number, d: number) => at(slab({ w, d, r: 0.012, y0: boardY + 0.008, y1: boardY + 0.022, rt: 0.003, seg: 3, arc: 2 }), x, 0, z)
  add('logic', G('shields', () => merge([shield(-0.54, -0.88, 0.2, 0.16), shield(0.54, -0.88, 0.2, 0.16)])), M.steel)

  /* ===== SoC ===== */
  const sy = boardY + 0.008
  const soc = P('soc')
  soc.position.set(0, 0, 0)
  add('soc', G('socSub', () => {
    const g = at(slab({ w: 0.68, d: 0.52, r: 0.014, y0: sy, y1: sy + 0.0085, rt: 0.0015, seg: 5, arc: 2 }), 0, 0, -0.55), uv = g.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setY(i, -uv.getY(i)) // 端盖 UV 的 v 朝向观察者，翻转后丝印才是正的
    return g
  }), M.pcb)
  add('soc', G('socFrame', () => {
    const s = roundedShape(0.36, 0.36, 0.012); s.holes.push(roundedShape(0.312, 0.312, 0.006))
    return at(plate(s, sy + 0.0085, sy + 0.0135, 0.0008), 0, 0, -0.55)
  }), M.darkSteel)
  add('soc', G('die', () => {
    const g = at(slab({ w: 0.306, d: 0.306, r: 0.004, y0: sy + 0.0085, y1: sy + 0.0128, seg: 3 }), 0, 0, -0.55)
    const p = g.attributes.position, uv = g.attributes.uv
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 0.306 + 0.5, 0.5 - (p.getZ(i) + 0.55) / 0.306)
    return g
  }), M.die)
  add('soc', G('dieLabel', () => new THREE.PlaneGeometry(0.306, 0.306).rotateX(-Math.PI / 2).translate(0, sy + 0.01315, -0.55)), M.etch, false).renderOrder = 3
  add('soc', G('mem', () => merge([-1, 1].flatMap((x) => [-1, 1].map((z) => at(slab({ w: 0.118, d: 0.206, r: 0.004, y0: sy + 0.0085, y1: sy + 0.017, rt: 0.0012, seg: 2, arc: 2 }), x * 0.255, 0, -0.55 + z * 0.116))))), M.chip)
  {
    const l: any[] = []
    for (let i = 0; i < 26; i++) for (const s of [-1, 1]) l.push({ p: [(i - 12.5) * 0.0135, sy + 0.0115, -0.55 + s * 0.2], r: 0 }, { p: [(i - 12.5) * 0.0135, sy + 0.0115, -0.55 + s * 0.226], r: 0 })
    addI('soc', instances(G('smd2', () => box(0.0066, 0.006, 0.013)), M.ceramic, l))
    addI('soc', instances(G('smd2e', () => merge([box(0.0069, 0.0062, 0.0032, 0, 0, 0.0056), box(0.0069, 0.0062, 0.0032, 0, 0, -0.0056)])), M.gold, l))
    const pads: any[] = []
    for (let i = 0; i < 46; i++) for (const s of [-1, 1]) pads.push({ p: [(i - 22.5) * 0.0145, sy + 0.0087, -0.55 + s * 0.25] })
    for (let i = 0; i < 34; i++) for (const s of [-1, 1]) pads.push({ p: [s * 0.331, sy + 0.0087, -0.55 + (i - 16.5) * 0.0145], r: Math.PI / 2 })
    addI('soc', instances(G('pad2', () => box(0.0078, 0.0008, 0.011)), M.gold, pads))
  }

  /* ===== 闪存 / 无线 ===== */
  add('ssd', G('nand', () => merge([[0.52, -0.42], [0.52, -0.6]].map(([x, z]) => at(slab({ w: 0.17, d: 0.13, r: 0.004, y0: boardY + 0.008, y1: boardY + 0.018, rt: 0.0014, seg: 2, arc: 2 }), x, 0, z)))), M.chip)
  add('ssd', G('nandMark', () => merge([[0.52, -0.42], [0.52, -0.6]].map(([x, z]) => new THREE.CircleGeometry(0.006, 14).rotateX(-Math.PI / 2).translate(x - 0.066, boardY + 0.0183, z - 0.045)))), M.steel, false)
  add('wifi', G('wifi', () => shield(-0.52, -0.5, 0.18, 0.24)), M.steel)
  add('wifi', G('wifiCo', () => merge([0, 1, 2].map((i) => cyl(0.0085, 0.008, 18, -0.58 + i * 0.05, boardY + 0.014, -0.33)))), M.gold)

  /* ===== 散热 ===== */
  const fans: THREE.Group[] = []
  for (const [id, s] of [['fanL', -1], ['fanR', 1]] as const) {
    const fx = s * 1.08, fz = -0.66
    add(id, G('fanCase' + s, () => {
      const sh = new THREE.Shape()
      sh.moveTo(-0.3, 0.42); sh.lineTo(0.3, 0.42); sh.lineTo(0.3, 0); sh.absarc(0, 0, 0.3, 0, -Math.PI, true); sh.lineTo(-0.3, 0.42)
      const h = new THREE.Path(); h.absarc(0, 0, 0.2, 0, Math.PI * 2, true)
      const top = sh.clone(); top.holes.push(h)
      return at(merge([plate(top, 0.08, 0.0835, 0.0006, 30), plate(sh, 0.016, 0.0185, 0, 30), at(new THREE.CylinderGeometry(0.298, 0.298, 0.062, 60, 1, true, -Math.PI / 2, Math.PI), 0, 0.049, 0)]), fx, 0, fz)
    }), M.fan)
    const imp = new THREE.Group()
    imp.position.set(fx, 0.049, fz)
    P(id).add(imp)
    const hub = new THREE.Mesh(G('hub', () => merge([slabCyl(0.105, 0.054, 0.006), at(new THREE.TorusGeometry(0.262, 0.0035, 8, 60).rotateX(Math.PI / 2), 0, 0.016, 0)])), M.black)
    imp.add(hub)
    imp.add(new THREE.Mesh(G('hubCap', () => new THREE.CircleGeometry(0.052, 36).rotateX(-Math.PI / 2).translate(0, 0.0275, 0)), M.steel))
    const blades: any[] = []
    const n = 47
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + Math.sin(i * 2.4) * 0.02; blades.push({ p: [Math.cos(a) * 0.18, 0, Math.sin(a) * 0.18], r: -a + s * 0.42 }) }
    const b = instances(G('blade', () => box(0.17, 0.042, 0.0038)), M.fan, blades)
    b.castShadow = false
    imp.add(b)
    fans.push(imp)
  }
  add('heatpipe', G('pipe', () => {
    const mk = (s: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, 0, -0.5), V(s * 0.24, 0, -0.52), V(s * 0.46, 0, -0.72), V(s * 0.62, 0, -0.98), V(s * 0.86, 0, -1.09), V(s * 1.44, 0, -1.1)], false, 'catmullrom', 0.5), 80, 0.034, 14)
      .scale(1, 0.25, 1).translate(0, 0.0803, 0)
    return merge([mk(-1), mk(1)])
  }), M.copper)
  add('heatpipe', G('cold', () => at(slab({ w: 0.46, d: 0.38, r: 0.02, y0: 0.0762, y1: 0.0815, rt: 0.001, seg: 5, arc: 2 }), 0, 0, -0.55)), M.copper)
  add('heatpipe', G('spring', () => merge([[-1, -1], [1, -1], [-1, 1], [1, 1]].map<THREE.BufferGeometry>(([x, z]) => box(0.09, 0.0022, 0.03, x * 0.26, 0.083, -0.55 + z * 0.16)).concat([[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => cyl(0.013, 0.006, 18, x * 0.29, 0.0855, -0.55 + z * 0.16))))), M.steel)
  {
    const l: any[] = []
    for (const s of [-1, 1]) for (let i = 0; i < 74; i++) l.push({ p: [s * 1.12 + (i - 36.5) * 0.0084, 0.066, -1.125] })
    addI('heatpipe', instances(G('fin', () => box(0.0016, 0.03, 0.1)), M.copper, l), false)
  }

  /* ===== 电池 / 扬声器 ===== */
  const cells: [number, number, number, number][] = [[-0.525, 0.67, 0.5, 0.9], [0, 0.67, 0.5, 0.9], [0.525, 0.67, 0.5, 0.9], [-1.045, 0.6, 0.48, 1.04], [1.045, 0.6, 0.48, 1.04]]
  add('battery', G('cells', () => merge(cells.map(([x, z, w, d]) => at(slab({ w, d, r: 0.025, y0: 0.016, y1: 0.066, rt: [0.014, 0.011], rb: 0.008, seg: 6, arc: 5 }), x, 0, z)))), M.battery)
  add('battery', G('cellLabel', () => merge(cells.map(([x, z, w, d]) => new THREE.PlaneGeometry(w - 0.09, d - 0.16).rotateX(-Math.PI / 2).translate(x, 0.0664, z + 0.02)))), M.batteryLabel, false)
  add('battery', G('bms', () => merge([box(1.5, 0.006, 0.05, 0, 0.056, 0.17), box(0.2, 0.014, 0.05, 0, 0.064, 0.165)])), M.pcb)
  add('battery', G('tabs', () => merge([-0.6, -0.42, -0.1, 0.1, 0.42, 0.6].map((x) => box(0.07, 0.002, 0.05, x, 0.0605, 0.2)))), M.gold)
  for (const [id, s] of [['speakerL', -1], ['speakerR', 1]] as const) {
    const x = s * 1.555
    add(id, G('spk' + s, () => at(slab({ w: 0.28, d: 1.16, r: 0.04, y0: 0.016, y1: 0.07, rt: 0.008, seg: 6, arc: 3 }), x, 0, 0.5)), M.black)
    add(id, G('spkCone' + s, () => merge([0.2, 0.62].flatMap((z) => [
      at(slab({ w: 0.19, d: 0.3, r: 0.09, y0: 0.07, y1: 0.0735, rt: 0.002, seg: 12, arc: 2 }), x, 0, z),
    ]))), M.darkSteel)
    add(id, G('spkIn' + s, () => merge([0.2, 0.62].map<THREE.BufferGeometry>((z) => at(slab({ w: 0.13, d: 0.23, r: 0.06, y0: 0.0735, y1: 0.0762, rt: 0.002, seg: 12, arc: 2 }), x, 0, z)).concat([cyl(0.05, 0.005, 36, x, 0.0725, 0.93)]))), M.fan)
    add(id, G('spkMesh' + s, () => new THREE.TorusGeometry(0.055, 0.003, 8, 40).rotateX(Math.PI / 2).translate(x, 0.0735, 0.93)), M.gold, false)
  }

  /* ===== 接口 ===== */
  for (const [id, s, list] of [['ioL', -1, PORTS.L], ['ioR', 1, PORTS.R]] as const) {
    const edge = s * (W / 2)
    const shells: THREE.BufferGeometry[] = [], dark: THREE.BufferGeometry[] = [], gold: THREE.BufferGeometry[] = []
    for (const p of list) {
      const len = p.k === 'sd' ? 0.24 : 0.105, x0 = s < 0 ? edge + 0.012 : edge - 0.012 - len
      const mouth = s < 0 ? x0 : x0 + len
      const put = (g: THREE.BufferGeometry) => at(g, x0, PORT_Y, p.z)
      shells.push(put(receptacle(p.w - 0.001, p.h - 0.001, p.r, len)))
      const back = s < 0 ? x0 + len * 0.86 : x0 + len * 0.1
      if (p.k === 'magsafe') {
        dark.push(at(new THREE.ExtrudeGeometry(roundedShape(p.w - 0.006, p.h - 0.006, p.r - 0.003), { depth: 0.02, bevelEnabled: false }).rotateY(Math.PI / 2), mouth + (s < 0 ? 0.012 : -0.032), PORT_Y, p.z))
        for (let i = -2; i <= 2; i++) gold.push(new THREE.CylinderGeometry(0.0062, 0.0062, 0.006, 16).rotateZ(Math.PI / 2).translate(mouth + (s < 0 ? 0.01 : -0.01), PORT_Y, p.z + i * 0.024))
      } else {
        dark.push(box(0.012, p.h * 0.92, p.w * 0.92, back, PORT_Y, p.z))
        if (p.k === 'usbc') {
          dark.push(box(0.07, 0.0072, 0.064, mouth - s * 0.05, PORT_Y, p.z))
          for (let i = 0; i < 12; i++) gold.push(box(0.04, 0.0082, 0.0026, mouth - s * 0.038, PORT_Y, p.z + (i - 5.5) * 0.0048))
        } else if (p.k === 'hdmi') {
          dark.push(box(0.07, 0.011, 0.11, mouth - s * 0.05, PORT_Y + 0.003, p.z))
          for (let i = 0; i < 10; i++) gold.push(box(0.045, 0.0124, 0.004, mouth - s * 0.04, PORT_Y + 0.003, p.z + (i - 4.5) * 0.0098))
        } else if (p.k === 'jack') gold.push(new THREE.TorusGeometry(0.0145, 0.0016, 8, 30).rotateY(Math.PI / 2).translate(mouth - s * 0.012, PORT_Y, p.z))
      }
    }
    add(id, G(id + 's', () => merge(shells)), M.port)
    add(id, G(id + 'd', () => merge(dark)), M.dot)
    add(id, G(id + 'g', () => merge(gold)), M.gold)
    add(id, G(id + 'b', () => box(0.12, 0.007, s < 0 ? 0.82 : 0.74, edge - s * 0.12, 0.04, -0.62)), M.pcb)
  }

  /* ===== 底部 ===== */
  add('bottom', bottomGeo(), M.bodyDark)
  const label = add('bottom', G('btxt', () => new THREE.PlaneGeometry(1.7, 0.2125).rotateX(Math.PI / 2).translate(0, -0.0003, -0.72)), M.text, false)
  label.renderOrder = 2
  add('bottom', G('vents', () => merge([-1, 1].map((s) => {
    const l: THREE.BufferGeometry[] = []
    for (let i = 0; i < 18; i++) l.push(box(0.022, 0.0012, 0.012, s * (W / 2 - 0.05), 0.0055, -0.1 + i * 0.05))
    return merge(l)
  }))), M.dot, false)
  add('feet', G('feet', () => merge([-1, 1].flatMap((x) => [-1, 1].map((z) => at(slab({ w: 0.23, d: 0.23, r: 0.115, y0: -DIM.foot, y1: 0.004, rb: [0.03, 0.0062], seg: 12, arc: 5, m: 2 }), x * 1.42, 0, z * 0.9))))), M.rubber)
  addI('screws', instances(G('screw', () => merge([slabCyl(0.0195, 0.0055, 0.0012), cyl(0.0085, 0.05, 16, 0, 0.026, 0), at(new THREE.CylinderGeometry(0.0085, 0.0085, 0.0008, 5), 0, -0.0029, 0)])), M.steel, SCREWS.map(([x, z]) => ({ p: [x, 0.0042, z] as [number, number, number] }))), true)
  addI('screws', instances(G('screwHole', () => new THREE.CircleGeometry(0.0088, 5).rotateX(Math.PI / 2)), M.dot, SCREWS.map(([x, z]) => ({ p: [x, 0.0008, z] as [number, number, number] }))))

  /* ===== 背面细节 ===== */
  const details: THREE.Object3D[] = [clips]
  for (const b of G('backs', () => backGeometry({ W, D, lidT: DIM.lidT, lidCZ: LID_CZ, baseTop: DIM.baseTop, plateH: DIM.plateH, foot: DIM.foot, screenCZ: SCREEN_CZ, screenH: DIM.screenH, hingeY: HINGE.y, hingeZ: HINGE.z, screws: SCREWS, power: { x: pr.x, z: pr.z, capY } }))) {
    const m = add(b.id, b.geo, M[b.mat], false)
    if (b.mat === 'label') m.renderOrder = 2
    m.userData.back = true
    details.push(m)
  }

  /* ---------- 控制接口 ---------- */
  let hiId: string | null = null
  const hiCache = new Map<THREE.Material, THREE.Material>()
  const hiMat = (m: THREE.Material) => {
    if (!hiCache.has(m)) {
      const c = m.clone() as THREE.MeshStandardMaterial
      c.onBeforeCompile = m.onBeforeCompile
      if (c.emissive && m !== holeMat && m !== legendMat) { c.emissive.set('#2f7dff'); c.emissiveMap = null; c.emissiveIntensity = 0.42 }
      hiCache.set(m, c)
    }
    const c = hiCache.get(m) as THREE.MeshStandardMaterial
    const o = m as THREE.MeshStandardMaterial
    if (c.color && o.color) c.color.copy(o.color)
    return c
  }
  const highlight = (id: string | null) => {
    if (id === hiId) return
    if (hiId) P(hiId).traverse((o: any) => { if (o.userData.base) { o.material = o.userData.base; o.userData.base = null } })
    hiId = id
    if (id) P(id).traverse((o: any) => { if (o.isMesh && o !== screen) { o.userData.base = o.material; o.material = hiMat(o.material) } })
  }
  let screenOn = -1
  const api: MacModel = {
    root, lid, screen, screenAnchor, parts, keyMeshes,
    deckTargets: [topcase, wellFloor, pad],
    setColor(c) {
      const b = BODY[c]
      const h = hiId; highlight(null)
      ;(M.body as THREE.MeshStandardMaterial).color.set(b.body); (M.body as THREE.MeshStandardMaterial).roughness = b.rough
      ;(M.bodyDark as THREE.MeshStandardMaterial).color.set(b.dark)
      ;(M.logo as THREE.MeshStandardMaterial).color.set(b.logo)
      ;(M.glassPad as THREE.MeshStandardMaterial).color.set(b.dark)
      highlight(h)
    },
    setScreenOn(v) { if (v !== screenOn) { screenOn = v; screenOff.value = 1 - v } },
    setBacklight(v) {
      glowMat.color.setScalar(v * 0.6)
      glow.visible = v > 0.01
      legendMat.emissiveIntensity = v * 1.7
    },
    pressKey(i, v) { if (press[i] !== v) { press[i] = v; keysDirty = true } },
    flushKeys,
    spinFans(r) { fans[0].rotation.y = r; fans[1].rotation.y = -r },
    setLOD(far) { grille.visible = !far; grilleFar.visible = far },
    setDetail(on) { if (details[0].visible !== on) details.forEach((d) => (d.visible = on)) },
    highlight,
    dispose() {
      mats.forEach((m) => m.dispose()); hiCache.forEach((m) => m.dispose())
      root.traverse((o) => { if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose() })
    },
  }
  api.setColor('black')
  api.setBacklight(0)
  return api
}
function slabCyl(r: number, h: number, f: number) {
  return slab({ w: r * 2, d: r * 2, r, y0: -h / 2, y1: h / 2, rb: f, rt: f, seg: 8, arc: 2, m: 2 })
}
/** 释放所有 WebGL 上下文中的共享几何/贴图显存（CPU 数据保留，下次使用时自动重传） */
export function releaseSharedGPU() {
  T.eachCached((v) => { if (v?.isBufferGeometry || v?.isTexture) v.dispose(); else if (Array.isArray(v)) v.forEach((x) => x?.geo?.isBufferGeometry && x.geo.dispose()); else if (v && typeof v === 'object') Object.values(v).forEach((x: any) => x?.isTexture && x.dispose()) })
}
