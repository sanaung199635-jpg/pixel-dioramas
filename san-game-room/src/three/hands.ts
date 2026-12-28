// 第一人称双手。骨骼与网格来自 WebXR Input Profiles 的 generic-hand（MIT），经细分平滑后重新建立骨骼层级。
// 握姿不是手工摆的：手掌沿掌心方向贴到手柄曲面上，中指、无名指、小指逐节弯曲直到碰到握把；
// 食指与拇指用阻尼最小二乘求出落在每个按键上的姿势，运行时按真实输入在这些姿势之间过渡。
import * as THREE from 'three'
import { unpack } from './packed'
import { phys } from './mats'
import { textile } from './surface'
import { giUniforms } from './gi'
import * as T from './tex'
import { BTN, type BtnName, type PadState } from '../input/mapping'
import { clamp, damp } from '../core/util'

const D = Math.PI / 180, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
/** 手长约 185 毫米（成年男性中位数附近），1 单位 = 10 厘米 */
export const SIZE = 10.2
export interface Bind { n: string; m: number[] }
interface Src { geo: THREE.BufferGeometry; bind: Bind[]; R: Grip; L: Grip; g?: Rig }
let src: Src | null = null, job: Promise<void> | null = null
export const loadHands = (url: string) => (job ??= (async () => { const r = await fetch(url); if (!r.ok) return; const t = unpack(await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()) as any; const m = t.$meta; src = { geo: t.mesh, bind: m.bind, R: m.R, L: m.L }; src.geo.scale(SIZE, SIZE, SIZE); slim(src) })().catch(() => {}))

/** 收窄手腕：掌根以后逐渐收细成椭圆，前臂藏进袖口 */
function slim(s: Src) {
  const p = s.geo.attributes.position as THREE.BufferAttribute, w = s.bind.find((b) => b.n === 'wrist')!, m = new THREE.Matrix4().fromArray(w.m), o = V(), q = new THREE.Quaternion(), k = V(), v = V(); m.decompose(o, q, k); const W = new THREE.Matrix4().compose(o.multiplyScalar(SIZE), q, V(1, 1, 1)), I = W.clone().invert()
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(I); const t = clamp((v.z + 0.46) / 0.46, 0, 1), e = t * t * (3 - 2 * t); if (e <= 0) continue; v.x *= 1 - 0.2 * e; v.y *= 1 - 0.1 * e; v.applyMatrix4(W); p.setXYZ(i, v.x, v.y, v.z) } p.needsUpdate = true; s.geo.computeVertexNormals()
}

/* ———— 骨骼：手腕 → 掌骨 → 近节 → 中节 → 远节 → 指尖。本地坐标 −Z 指向指尖、+Y 为手背、+X 朝小指 ———— */
const FING = ['thumb', 'index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'] as const
export type Pose = number[] // 拇指 [屈, 展, 旋, 近节, 远节]；其余 [外展, 近节, 中节, 远节]
export interface Rig { names: string[]; parent: number[]; local: THREE.Matrix4[]; bind: THREE.Matrix4[]; chain: number[][]; pulp: THREE.Vector3[]; r: number[][] }
export function rig(s: { geo: THREE.BufferGeometry; bind: Bind[] }): Rig {
  const names = s.bind.map((b) => b.n), at = (n: string) => names.indexOf(n), bind = s.bind.map((b) => { const m = new THREE.Matrix4().fromArray(b.m), p = V(), q = new THREE.Quaternion(), k = V(); m.decompose(p, q, k); return new THREE.Matrix4().compose(p.multiplyScalar(SIZE), q, V(1, 1, 1)) })
  const chain = FING.map((f) => (f === 'thumb' ? ['metacarpal', 'phalanx-proximal', 'phalanx-distal', 'tip'] : ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip']).map((x) => at(`${f}-${x}`))), parent = names.map(() => -1)
  for (const c of chain) c.forEach((j, i) => { parent[j] = i ? c[i - 1] : at('wrist') })
  const local = bind.map((m, i) => (parent[i] < 0 ? new THREE.Matrix4() : bind[parent[i]].clone().invert().multiply(m)))
  // 从网格量出每节手指掌侧的厚度与指腹位置
  const p = s.geo.attributes.position, si = s.geo.attributes.skinIndex, sw = s.geo.attributes.skinWeight, inv = bind.map((m) => m.clone().invert()), v = V(), r = names.map(() => [] as number[]); for (let i = 0; i < p.count; i++) { let b = 0; for (let c = 1; c < 4; c++) if (sw.getComponent(i, c) > sw.getComponent(i, b)) b = c; const j = si.getComponent(i, b); v.fromBufferAttribute(p, i).applyMatrix4(inv[j]); if (v.y < 0 && Math.abs(v.x) < 0.04) r[j].push(-v.y) }
  const thick = (j: number) => { const l = r[j].sort((a, b) => a - b); return l.length ? l[Math.floor(l.length * 0.6)] : 0.075 }, th = names.map((_, i) => thick(i))
  const pulp = chain.map((c) => { const d = c[c.length - 2], len = V().setFromMatrixPosition(local[c[c.length - 1]]).length(); return V(0, -th[d], -len * 0.62) })
  return { names, parent, local, bind, chain, pulp, r: chain.map((c) => c.map((j) => th[j])) }
}
const E1 = new THREE.Euler(0, 0, 0, 'YXZ'), R1 = new THREE.Matrix4()
const rot = (x: number, y = 0, z = 0) => R1.makeRotationFromEuler(E1.set(x, y, z, 'YXZ'))
/** 单根手指的正向运动学：返回各关节矩阵（手腕坐标系） */
export function fk(g: Rig, f: number, a: Pose, out: THREE.Matrix4[]) {
  const c = g.chain[f]; for (let i = 0; i < c.length; i++) { const m = (out[i] ??= new THREE.Matrix4()); m.copy(g.local[c[i]]); if (i) m.premultiply(out[i - 1])
    if (f === 0) { if (i === 0) m.multiply(rot(a[0], a[1], a[2])); else if (i === 1) m.multiply(rot(a[3])); else if (i === 2) m.multiply(rot(a[4])) } else if (i === 1) m.multiply(rot(a[1], a[0])); else if (i === 2) m.multiply(rot(a[2])); else if (i === 3) m.multiply(rot(a[3])) }
  return out
}
/* ———— 皮肤 ———— */
const pores = () => T.once('pores', () => { const N = 1024, [c, g] = T.canvas(N, N), r = (() => { let s = 77; return () => (s = (s * 16807) % 2147483647) / 2147483647 })(); g.fillStyle = '#909090'; g.fillRect(0, 0, N, N); g.lineCap = 'round'
  // 皮肤的细纹：两个主方向交叉的浅沟，围出不规则的小菱形
  for (let i = 0; i < 5200; i++) { const x = r() * N, y = r() * N, a = (r() < 0.5 ? 0.62 : -0.62) + (r() - 0.5) * 0.7, l = 16 + r() * 34; g.strokeStyle = `rgba(30,30,30,${0.1 + r() * 0.22})`; g.lineWidth = 1 + r() * 1.8; for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { if (x + ox < -60 || x + ox > N + 60 || y + oy < -60 || y + oy > N + 60) continue; g.beginPath(); g.moveTo(x + ox - Math.cos(a) * l, y + oy - Math.sin(a) * l); g.quadraticCurveTo(x + ox + (r() - 0.5) * 6, y + oy + (r() - 0.5) * 6, x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); g.stroke() } }
  return T.tex(T.normalFrom(T.blurred(c, 1.2), 1.6), false, true) })
function skin(g: Rig) {
  const m = phys({ color: '#b78c76', roughness: 0.6, specularIntensity: 0.5, sheen: 0.22, sheenRoughness: 0.55, sheenColor: new THREE.Color('#d99a82') }); m.defines = { ...m.defines, GI_THIN: '0.12' }
  // 指甲在远节的局部坐标里画；关节皱褶在每个指节原点附近；肌腱沿掌骨方向，从手腕伸到指根
  const nail = g.chain.map((c) => g.bind[c[c.length - 2]].clone().invert()), tip = g.chain.map((c, i) => { const d = c.length - 2, len = V().setFromMatrixPosition(g.local[c[d + 1]]).length(); return new THREE.Vector4(len, i ? 0.045 - (i === 4 ? 0.008 : 0) : 0.058, i ? 0.094 - (i === 4 ? 0.016 : 0) : 0.112, 0) }), joints = g.chain.flatMap((c) => c.slice(1, -1).map((j) => g.bind[j].clone().invert()))
  const wr = V().setFromMatrixPosition(g.bind[g.names.indexOf('wrist')]), pA = g.chain.map((c) => V().setFromMatrixPosition(g.bind[c[1]])), up = g.chain.map((c) => V(0, 1, 0).transformDirection(g.bind[c[1]]))
  const u = { tPo: { value: pores() }, uN: { value: nail }, uT: { value: tip }, uJ: { value: joints }, tSm: { value: T.smudge() }, uW: { value: wr }, uK: { value: pA }, uU: { value: up } }
  m.onBeforeCompile = (s) => {
    giUniforms(s); Object.assign(s.uniforms, u)
    s.vertexShader = 'varying vec3 vBp, vBn;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBp = position; vBn = normal;')
    s.fragmentShader = `uniform mat3 normalMatrix; uniform sampler2D tPo, tSm; uniform mat4 uN[5], uJ[${joints.length}]; uniform vec4 uT[5]; uniform vec3 uW, uK[5], uU[5]; varying vec3 vBp, vBn; float nl, dry, hh;
float hs(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float ns(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(hs(i), hs(i + vec3(1,0,0)), f.x), mix(hs(i + vec3(0,1,0)), hs(i + vec3(1,1,0)), f.x), f.y), mix(mix(hs(i + vec3(0,0,1)), hs(i + vec3(1,0,1)), f.x), mix(hs(i + vec3(0,1,1)), hs(i + vec3(1,1,1)), f.x), f.y), f.z); }
` + s.fragmentShader.replace('#include <map_fragment>', `
{ // hh 为表面起伏的高度（单位 10 厘米）：指节隆起、肌腱、静脉、关节横纹、甲沟
  vec3 bn = normalize(vBn); float px = length(fwidth(vBp)); nl = 0.0; dry = 0.0; hh = 0.0; float red = 0.0, lun = 0.0, edge = 0.0, ng = 0.0, cr = 0.0, vein = 0.0, dors = smoothstep(0.25, 0.8, dot(bn, normalize(uU[2])));
  for (int i = 0; i < 5; i++) { vec3 q = (uN[i] * vec4(vBp, 1.0)).xyz, d = mat3(uN[i]) * bn; float z = -q.z, e = uT[i].x + 0.05; vec2 h = vec2(uT[i].y, uT[i].z * 0.5), c = vec2(q.x, z - (e - uT[i].z * 0.5 - 0.016)); vec2 k = abs(c) - h + 0.036; float sd = length(max(k, 0.0)) + min(max(k.x, k.y), 0.0) - 0.036, w = fwidth(sd) + 0.001; float on = smoothstep(0.2, 0.42, d.y) * step(-0.02, z); nl = max(nl, (1.0 - smoothstep(-w, w, sd)) * on); ng = max(ng, (1.0 - smoothstep(0.0, 0.014, abs(sd))) * on); if (sd < 0.02 && on > 0.4) { lun = 1.0 - smoothstep(h.y * 0.42, h.y * 0.62, length(vec2(c.x * 0.85, c.y + h.y * 1.08))); edge = smoothstep(h.y * 0.8, h.y * 0.93, c.y); } red = max(red, smoothstep(uT[i].x * 0.1, e, z) * step(length(q.xy), 0.14)); }
  for (int i = 0; i < ${joints.length}; i++) { vec3 q = (uJ[i] * vec4(vBp, 1.0)).xyz, d = mat3(uJ[i]) * bn; float L = length(q); if (L > 0.2) continue; float up = smoothstep(0.3, 0.8, abs(d.y)), g = 0.0; for (int j = -3; j <= 3; j++) { float k = float(j), o = q.z - k * 0.0165 + 0.005 * sin(q.x * (22.0 + 5.0 * k) + k * 2.3); g += exp(-o * o / 0.000021) * (1.0 - 0.18 * abs(k)) * (0.5 + 0.5 * sin(k * 5.3 + q.x * 30.0)); } float zone = 1.0 - smoothstep(0.045, 0.085, abs(q.x)); cr = max(cr, g * up * zone * (1.0 - smoothstep(0.09, 0.15, L)) * (1.0 - smoothstep(0.005, 0.014, px))); float dome = up * step(0.0, d.y) * exp(-dot(q.xz, q.xz) / 0.0062) * (1.0 - smoothstep(0.11, 0.19, L)); red = max(red, dome); dry = max(dry, dome); hh += 0.017 * dome; }
  // 肌腱：手背上从手腕散向四个指根的细长隆起，两侧是浅沟
  for (int i = 1; i < 5; i++) { vec3 a = uW, b = uK[i], ab = b - a; float t = clamp(dot(vBp - a, ab) / dot(ab, ab), 0.0, 1.1); vec3 r = vBp - a - ab * t; vec3 sx = normalize(cross(ab, uU[i])); float x = dot(r, sx) + 0.006 * sin(t * 9.0 + float(i)); float on = dors * smoothstep(0.12, 0.45, t) * (1.0 - smoothstep(0.92, 1.05, t)); hh += (0.017 * exp(-x * x / 0.0007) - 0.011 * exp(-x * x / 0.0046)) * on; dry = max(dry, 0.4 * on * exp(-x * x / 0.0008)); }
  { vec3 q = vBp * vec3(5.2, 5.2, 3.4); float a = ns(q * 0.8 + ns(q * 0.9) * 0.9), v = abs(a - 0.5); vein = exp(-v * v / 0.0042) * dors * smoothstep(0.35, 0.65, ns(vBp * 3.1 + 4.0)); hh += 0.0042 * vein; }
  hh += 0.007 * (ns(vBp * 9.0) - 0.5) + 0.0016 * (ns(vBp * 24.0) - 0.5) - 0.0022 * min(cr, 1.0) - 0.006 * ng + 0.004 * nl;
  float mot = ns(vBp * 6.5) * 0.6 + ns(vBp * 17.0) * 0.4, fr = smoothstep(0.72, 0.92, ns(vBp * 26.0)) * smoothstep(0.4, 0.8, ns(vBp * 5.0 + 9.0)), palm = smoothstep(0.0, 0.7, -dot(bn, normalize(uU[2])));
  vec3 c = diffuse; c *= 0.86 + 0.28 * mot; c = mix(c, c * vec3(1.1, 0.7, 0.62), clamp(red * 0.5 + (mot - 0.42) * 0.55, 0.0, 0.7)); c *= 1.0 - 0.3 * smoothstep(0.55, -0.1, dot(bn, normalize(uU[2]))) * dors; c = mix(c, vec3(0.56, 0.335, 0.26), palm * 0.4); c = mix(c, c * vec3(0.84, 0.94, 1.0), vein * 0.32); c *= 1.0 - 0.1 * fr * dors; c *= 1.0 - 0.15 * min(cr, 1.0); c = mix(c, c * vec3(1.0, 0.86, 0.82), clamp(-hh * 60.0, 0.0, 0.6)); c *= 0.94 + 0.12 * texture2D(tPo, vBp.zy * 1.7).x;
  vec3 nc = mix(vec3(0.53, 0.34, 0.275), vec3(0.62, 0.46, 0.4), lun * 0.55); nc = mix(nc, vec3(0.66, 0.56, 0.49), edge * 0.7); c = mix(c, nc, nl); c *= 1.0 - 0.42 * ng; diffuseColor.rgb = c; }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * (0.84 + 0.34 * ns(vBp * 11.0)) + 0.13 * dry, 0.4, 0.92); roughnessFactor = mix(roughnessFactor, 0.4 + 0.08 * ns(vBp * 40.0), nl);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec3 w = pow(abs(normalize(vBn)), vec3(4.0)); w /= w.x + w.y + w.z; vec3 q = vBp * 5.5; vec2 a = texture2D(tPo, q.zy).xy * 2.0 - 1.0, b = texture2D(tPo, q.xz).xy * 2.0 - 1.0, c = texture2D(tPo, q.xy).xy * 2.0 - 1.0; normal = normalize(normal + normalMatrix * (vec3(0.0, a.y, a.x) * w.x + vec3(b.x, 0.0, b.y) * w.y + vec3(c.x, c.y, 0.0) * w.z) * 0.5 * (1.0 - nl));
  vec3 X = dFdx(-vViewPosition), Y = dFdy(-vViewPosition), r1 = cross(Y, normal), r2 = cross(normal, X); float dt = dot(X, r1) * faceDirection; vec3 gr = sign(dt) * (dFdx(hh) * r1 + dFdy(hh) * r2); normal = normalize(abs(dt) * normal - gr * 1.15 * smoothstep(0.12, 0.5, dot(normal, normalize(vViewPosition)))); }`)
      // 皮下散射的近似：明暗交界处红光比蓝光透得更远，阴影边缘泛红而不是直接变黑
      .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace('vec3 irradiance = dotNL * directLight.color;', 'vec3 irradiance = dotNL * directLight.color; vec3 sW = vec3(.34, .13, .08); vec3 sssI = max((dot(geometryNormal, directLight.direction) + sW) / ((1. + sW) * (1. + sW)), 0.) * directLight.color;').replace('reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );', 'reflectedLight.directDiffuse += sssI * diffuseBRDF * ( 1.0 - F );'))
  }
  m.customProgramCacheKey = () => 'skin'; return m
}
/** 袖口与前臂：罗纹袖口 + 随手臂自然堆起的褶皱 */
function sleeve() {
  const g = new THREE.BufferGeometry(), U = 72, L = 64, len = 3.1, p: number[] = [], uv: number[] = [], ix: number[] = []
  for (let j = 0; j <= L; j++) { const t = j / L, z = -0.1 + t * len, cuff = clamp((0.4 - z) / 0.12, 0, 1), open = clamp((-0.05 - z) / 0.05, 0, 1); for (let i = 0; i <= U; i++) { const a = (i / U) * Math.PI * 2, rib = cuff * 0.008 * Math.sin(a * 44), puff = 0.045 * Math.exp(-(((z - 0.64) / 0.2) ** 2)), f = (1 - cuff) * (0.022 * Math.sin(z * 11 + 2.2 * Math.sin(a + 0.6)) * (0.5 + 0.5 * Math.sin(a * 2 + z * 2.4)) * Math.exp(-z * 0.5) + 0.02 * Math.sin(z * 5.2 + 3 * Math.sin(a - 1)) + 0.012 * Math.sin(a * 5 + z * 3)), rx = 0.36 + z * 0.075 + puff + rib + f - open * 0.03, ry = 0.29 + z * 0.085 + puff + rib + f - open * 0.03; p.push(Math.cos(a) * rx, Math.sin(a) * ry, z); uv.push((a * 0.38), z) } }
  for (let j = 0; j < L; j++) for (let i = 0; i < U; i++) { const a = j * (U + 1) + i, b = a + U + 1; ix.push(a, a + 1, b, b, a + 1, b + 1) }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); const n = g.attributes.normal; for (let j = 0; j <= L; j++) { const a = j * (U + 1), b = a + U, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z); n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l) } return g
}

/* ———— 握姿：由 handfit.ts 离线求出，随模型一起保存 ———— */
export interface Grip { wrist: number[]; fixed: Pose[]; index: Record<'r2' | 'r2p' | 'r1' | 'r1p', Pose>; thumb: Record<string, Pose> }
const mixP = (a: Pose, b: Pose, k: number) => a.map((x, i) => x + (b[i] - x) * k)

export interface Hands { root: THREE.Group; /** away：0 = 握住，1 = 退出画面 */
  update(s: PadState, dt: number, t: number, calm: boolean, away?: number): void; dispose(): void }
/** 建立一双手，作为手柄的子物体使用 */
export function buildHands(parent: THREE.Object3D): Hands | null {
  if (!src) return null
  const S = src, geo = S.geo, g: Rig = (S.g ??= rig(S))
  const root = new THREE.Group(), mat = skin(g), cloth = textile('knit', '#2c3037', { k: 0.3, n: 0.8, rough: 0.85, sheen: 0.3, double: true }), arm = sleeve(), inv = g.bind.map((m) => m.clone().invert()); root.name = 'hands'
  const one = (P: Grip, left: boolean) => {
    const grp = new THREE.Group(); if (left) grp.scale.x = -1; root.add(grp); const bones = g.names.map((n) => { const b = new THREE.Bone(); b.name = n; b.matrixAutoUpdate = false; return b }), w = g.names.indexOf('wrist'); g.parent.forEach((q, i) => { if (q >= 0) bones[q].add(bones[i]); bones[i].matrix.copy(g.local[i]) }); bones[w].matrix.fromArray(P.wrist); grp.add(bones[w])
    const mesh = new THREE.SkinnedMesh(geo, mat); mesh.bind(new THREE.Skeleton(bones, inv), new THREE.Matrix4()); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; grp.add(mesh)
    const sl = new THREE.Mesh(arm, cloth); sl.castShadow = sl.receiveShadow = true; sl.rotation.set(-0.05, 0.1, 0); sl.frustumCulled = false; bones[w].add(sl)
    // 状态：拇指当前所在的位置与过渡
    let key = 'st', cur = P.thumb.st.slice(), idx = P.index.r2.slice(), hop = 0; const near = left ? { up: 'up', left: 'out', down: 'dn', right: 'in' } : { y: 'up', b: 'out', a: 'dn', x: 'in' }, M: THREE.Matrix4[] = []
    const put = (f: number, a: Pose) => { fk(g, f, a, M); g.chain[f].forEach((j, i) => { bones[j].matrix.copy(g.local[j]); if (f === 0) { if (i === 0) bones[j].matrix.multiply(rot(a[0], a[1], a[2])); else if (i === 1) bones[j].matrix.multiply(rot(a[3])); else if (i === 2) bones[j].matrix.multiply(rot(a[4])) } else if (i === 1) bones[j].matrix.multiply(rot(a[1], a[0])); else if (i === 2) bones[j].matrix.multiply(rot(a[2])); else if (i === 3) bones[j].matrix.multiply(rot(a[3])) }) }
    for (const f of [2, 3, 4]) put(f, P.fixed[f])
    return (s: PadState, dt: number, t: number, calm: boolean) => {
      const b = (n: BtnName) => s.b[BTN[n]], x = s.a[left ? 0 : 2] * (left ? -1 : 1), y = s.a[left ? 1 : 3]; let to = key, pr = 0
      for (const [n, k] of Object.entries(near)) if (b(n as BtnName) > 0.02) { to = k; pr = b(n as BtnName) }
      if (b(left ? 'create' : 'options') > 0.02) { to = 'mn'; pr = 1 } else if (!left && b('touch') > 0.02) { to = 'tc'; pr = 1 } else if (!left && b('ps') > 0.02) { to = 'ps'; pr = 1 } else if (Math.hypot(x, y) > 0.05 || b(left ? 'l3' : 'r3') > 0.02) { if (!pr) to = 'st'; pr = to === 'st' ? 0 : pr }
      if (to !== key) { key = to; hop = 1 } hop = damp(hop, 0, 13, dt)
      let T1: Pose; if (key === 'st') { const c = P.thumb.st; T1 = c.map((v, i) => v + (x > 0 ? P.thumb.xp[i] - v : v - P.thumb.xn[i]) * x + (y > 0 ? P.thumb.yp[i] - v : v - P.thumb.yn[i]) * y + (P.thumb.st3[i] - v) * b(left ? 'l3' : 'r3')) } else T1 = mixP(P.thumb[key], P.thumb[key + 'p'], pr)
      T1 = T1.map((v, i) => v + (i === 0 ? 0.16 : i === 3 ? 0.1 : 0) * hop); for (let i = 0; i < 5; i++) cur[i] = damp(cur[i], T1[i], 24, dt); put(0, cur)
      const l1 = b(left ? 'l1' : 'r1'), l2 = b(left ? 'l2' : 'r2'), I1 = l1 > 0.02 ? mixP(P.index.r1, P.index.r1p, l1) : mixP(P.index.r2, P.index.r2p, l2); for (let i = 0; i < 4; i++) idx[i] = damp(idx[i], I1[i], 26, dt); put(1, idx)
      const w1 = calm ? 0 : 1; for (const f of [2, 3, 4]) put(f, P.fixed[f].map((v, i) => v + (i ? 0.012 * w1 * Math.sin(t * 0.7 + f * 0.9 + (left ? 1.3 : 0)) : 0)))
    }
  }
  const fR = one(S.R, false), fL = one(S.L, true)
  parent.add(root)
  return { root, update(s, dt, t, calm, away = 0) { root.position.set(0, -0.9 * away, 2.6 * away); fR(s, dt, t, calm); fL(s, dt, t, calm) }, dispose() { root.removeFromParent(); mat.dispose(); cloth.dispose(); arm.dispose() } }
}
