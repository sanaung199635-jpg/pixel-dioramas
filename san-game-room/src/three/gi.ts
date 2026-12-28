// 间接光：离线路径追踪的结果在运行时重组。
// 灯光分四组分别烘焙——A 室内暖光、W 窗外天光、R 氛围灯带、T 电视——运行时按亮度与颜色加权相加，
// 所以开关灯、换灯带颜色、换昼夜、电视画面变化都立即改变整个房间的反弹光，而不需要重新计算。
//   静态家具与建筑：逐顶点的辐照度（四组各一个 RGBE 属性）
//   可移动的物体：  覆盖房间的探针体（32×14×25，一阶球谐，含方向）
// 反射使用从房间中心采样的环境贴图，按房间墙面做视差校正，并用当地的明暗做遮蔽，柜底和墙角不会凭空发亮。
import * as THREE from 'three'
import type { RoomSet } from './rooms'
import type { EnvId } from '../core/store'

export const GRID = { n: [32, 14, 25] as const, lo: [-31, 1, -23] as const, hi: [31, 27, 25] as const }
const [NX, NY, NZ] = GRID.n, NP = NX * NY * NZ
export type Group = 'A' | 'W' | 'R' | 'T'
export const GROUPS: Group[] = ['A', 'W', 'R', 'T']

const vol = new Float32Array(NP * 3 * 4), base = new Float32Array(NP * 3 * 4)
const tex = new THREE.Data3DTexture(vol, NX, NY, NZ * 3); tex.format = THREE.RGBAFormat; tex.type = THREE.FloatType; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true
export const GI = {
  /** 1 = 房间（使用烘焙结果）；0 = 摄影棚（使用普通环境光） */
  giK: { value: 0 }, giVol: { value: tex }, giW: { value: [0, 1, 2, 3].map(() => new THREE.Vector3()) }, giEye: { value: new THREE.Vector3(0, 9, -4) },
}
export const giUniforms = (s: { uniforms: Record<string, THREE.IUniform> }) => { Object.assign(s.uniforms, GI) }

/* ———— 给所有标准 / 物理材质接上间接光（全局改一次引擎的着色器源码） ———— */
const f = (x: number) => x.toFixed(4), vec = (a: readonly number[]) => `vec3(${a.map(f).join(',')})`
const VS_PARS = /* glsl */ `
attribute vec4 gi0, gi1, gi2, gi3; uniform vec3 giW[4]; varying vec4 vGi; varying vec3 vGiP;
vec3 giDec(vec4 c) { return c.rgb * exp2(c.a * 255.0 - 128.0); }
#ifdef GI_PLANAR
uniform mat4 mRf; varying vec4 vRf;
#endif`
const VS_MAIN = /* glsl */ `
{ vec4 giP = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  giP = instanceMatrix * giP;
#endif
  vGiP = (modelMatrix * giP).xyz; }
#ifdef GI_PLANAR
vRf = mRf * vec4(vGiP, 1.0);
#endif
vGi = gi0.w < 0.9985 ? vec4(giDec(gi0) * giW[0] + giDec(gi1) * giW[1] + giDec(gi2) * giW[2] + giDec(gi3) * giW[3], 1.0) : vec4(0.0);`
const FS_PARS = /* glsl */ `
uniform float giK; uniform highp sampler3D giVol; uniform vec3 giEye; varying vec4 vGi; varying vec3 vGiP;
float giEv(vec4 s, vec3 n) { float l = length(s.xyz); if (s.w < 1e-6) return 0.0; float k = min(l / s.w, 0.98), q = 0.5 + 0.5 * dot(s.xyz / max(l, 1e-7), n), p = 1.0 + 2.0 * k, a = (1.0 - k) / (1.0 + k); return s.w * (a + (1.0 - a) * (p + 1.0) * pow(max(q, 0.0), p)); }
vec4 giS0, giS1, giS2;
void giFetch(vec3 p) { vec3 u = clamp((p - ${vec(GRID.lo)}) / ${vec(GRID.hi.map((h, i) => h - GRID.lo[i]))}, 0.0, 1.0); vec2 xy = (u.xy * ${`vec2(${f(NX - 1)},${f(NY - 1)})`} + 0.5) / ${`vec2(${f(NX)},${f(NY)})`}; float z = u.z * ${f(NZ - 1)} + 0.5;
  giS0 = textureLod(giVol, vec3(xy, z / ${f(NZ * 3)}), 0.0); giS1 = textureLod(giVol, vec3(xy, (z + ${f(NZ)}) / ${f(NZ * 3)}), 0.0); giS2 = textureLod(giVol, vec3(xy, (z + ${f(NZ * 2)}) / ${f(NZ * 3)}), 0.0); }
vec3 giE(vec3 n) { return vec3(giEv(giS0, n), giEv(giS1, n), giEv(giS2, n)); }
float giL(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
#ifdef GI_PLANAR
uniform sampler2D tRf; uniform float kRf, bRf; varying vec4 vRf;
#endif
vec3 giNg;
vec3 giRef(vec3 dirV, vec3 nV, float rough, float loc) {
  vec3 n = transformNormalByInverseViewMatrix(nV, viewMatrix), r = transformDirectionByInverseViewMatrix(normalize(mix(reflect(-dirV, nV), nV, pow4(rough))), viewMatrix);
  vec3 ir = 1.0 / (r + sign(r + 1e-9) * 1e-5), a = (vec3(32.0, 28.0, 26.0) - vGiP) * ir, b = (vec3(-32.0, 0.0, -24.0) - vGiP) * ir, m = max(a, b); float t = max(min(min(m.x, m.y), m.z), 0.0);
  vec3 c = textureLod(envMap, envMapRotation * normalize(vGiP + r * t - giEye), roughnessToMip(rough)).rgb;
  float k = loc / (PI * giL(textureLod(envMap, envMapRotation * n, ENVMAP_MAX_LOD).rgb) + 1e-4);
  c *= envMapIntensity * mix(0.25 + 0.75 * min(k * 1.5, 1.0), min(k, 1.5), smoothstep(0.2, 0.65, rough));
#ifdef GI_PLANAR
  // 平面镜：越粗糙取越模糊的一级，并沿竖直方向拉长（粗糙地面上的倒影都是竖向拖尾）
  if (kRf > 0.0) { vec2 u = vRf.xy / vRf.w + (nV.xy - giNg.xy) * vec2(0.05, 0.09); float l = bRf + rough * 5.0, w = 0.0015 + rough * 0.011; vec3 q = vec3(0.0);
    for (int i = -3; i <= 3; i++) { float t = float(i), g = exp(-t * t * 0.22); q += (textureLod(tRf, u + vec2(w * 0.55, w * t * 1.1), l).rgb + textureLod(tRf, u + vec2(-w * 0.55, w * (t + 0.5) * 1.1), l).rgb) * g; }
    c = mix(c, min(q / 7.42, vec3(9.0)), kRf); }
#endif
  return c; }`
const FS_MAPS = /* glsl */ `
#if defined( RE_IndirectDiffuse ) && defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
if (giK > 0.5) {
  vec3 giN = transformNormalByInverseViewMatrix(geometryNormal, viewMatrix), giG = transformNormalByInverseViewMatrix(nonPerturbedNormal, viewMatrix);
  giFetch(vGiP + giG * 0.7); vec3 giI;
  if (vGi.w > 0.5) { giI = vGi.rgb;
    #if defined( USE_NORMALMAP_TANGENTSPACE ) || defined( USE_NORMALMAP_OBJECTSPACE ) || defined( USE_BUMPMAP )
      giI *= clamp(giL(giE(giN)) / (giL(giE(giG)) + 1e-4), 0.35, 1.9);
    #endif
  } else { giI = giE(giN); giI = mix(vec3(giL(giI)), giI, 0.58); } // 主机、手柄等产品：压低木墙反弹的染色，像相机对着产品校过白平衡，白色外壳才是白的
  #ifdef GI_THIN
    giI += giE(-giN) * GI_THIN;
  #endif
  irradiance += giI; float giLoc = giL(giI); giNg = nonPerturbedNormal;
  radiance += giRef(geometryViewDir, geometryNormal, material.roughness, giLoc);
  #ifdef USE_CLEARCOAT
    clearcoatRadiance += giRef(geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness, giLoc);
  #endif
} else {
#include <lights_fragment_maps>
}
#else
#include <lights_fragment_maps>
#endif`
const RECT = /* glsl */ `
// 电视的漫射光已经在烘焙里（含遮挡），实时面光源只负责高光
#ifdef RE_Direct_RectArea
void giRect(const in RectAreaLight l, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial m, inout ReflectedLight o) {
  #ifdef GI_NO_RECT
    if (giK > 0.5) return;
  #endif
  vec3 d = o.directDiffuse; RE_Direct_RectArea_Physical(l, p, n, v, cn, m, o); if (giK > 0.5) o.directDiffuse = d; }
#undef RE_Direct_RectArea
#define RE_Direct_RectArea giRect
#endif`
{
  const L = THREE.ShaderLib.physical, must = (s: string, a: string, b: string) => { if (!s.includes(a)) throw new Error('引擎着色器结构已变化：' + a); return s.replace(a, b) }
  if (!L.vertexShader.includes('vGiP')) {
    L.vertexShader = must(must(L.vertexShader, '#include <common>', '#include <common>' + VS_PARS), '#include <project_vertex>', '#include <project_vertex>' + VS_MAIN)
    L.fragmentShader = must(must(L.fragmentShader, '#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>' + RECT), '#include <lights_fragment_maps>', FS_MAPS)
    // 声明放在全部依赖（环境贴图函数、法线工具）之后、主函数之前
    L.fragmentShader = must(must(L.fragmentShader, 'uniform vec3 diffuse;', 'uniform float giK;\nuniform vec3 diffuse;'), 'void main() {', FS_PARS.replace('uniform float giK; ', '') + '\nvoid main() {')
  }
  // 没有自定义钩子的材质从原型上继承：只需要把共享变量放进去
  THREE.Material.prototype.onBeforeCompile = function (s: any) { giUniforms(s) }
}

/* ———— 哪些网格是烘焙对象：烘焙器与运行时用同一个函数，顺序必须一致 ———— */
export function statics(root: THREE.Object3D) {
  const out: THREE.Mesh[] = []
  const walk = (o: THREE.Object3D) => { if (o.userData.noBake) return; const m = o as THREE.Mesh, mt = m.material as THREE.MeshStandardMaterial; if (m.isMesh && !Array.isArray(mt) && mt.isMeshStandardMaterial && !mt.transparent && (!(m as any).isInstancedMesh || o.userData.shell)) out.push(m); o.children.forEach(walk) }
  walk(root); return out
}
/** 几何体指纹：顶点数 + 抽样坐标，确认烘焙文件与当前模型一致 */
export const print = (m: THREE.Mesh) => { m.updateWorldMatrix(true, false); const p = m.geometry.attributes.position, v = new THREE.Vector3(); let h = p.count; for (let i = 0; i < p.count; i += Math.max(1, Math.floor(p.count / 40))) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); h = (Math.imul(h, 31) + Math.round(v.x * 50) * 7 + Math.round(v.y * 50) * 13 + Math.round(v.z * 50) * 17) | 0 } return h }

export interface Baked { env: EnvId; meshes: { n: number; h: number }[]; vol: Record<Group, Float32Array>; rgbe: Uint8Array; total: number }
const files = new Map<EnvId, Promise<Baked | null>>()
/** 读取某个房间的烘焙结果；缺失时返回 null，画面退回普通环境光而不会报错 */
export function loadGi(env: EnvId) {
  let j = files.get(env)
  if (!j) { j = read(env).catch((e) => { console.warn('间接光数据载入失败，改用普通环境光：', e); return null }); files.set(env, j) }
  return j
}
async function read(env: EnvId): Promise<Baked> {
  const r = await fetch(import.meta.env.BASE_URL + 'gi/' + env + '.gi'); if (!r.ok) throw new Error(env + ' ' + r.status)
  const b = await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), len = new DataView(b).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, len))); let at = 4 + len
  const half = new Uint16Array(b, at, NP * 12 * 4), v = {} as Record<Group, Float32Array>; at += half.byteLength
  GROUPS.forEach((g, i) => { const a = new Float32Array(NP * 12), o = i * NP * 12; for (let k = 0; k < a.length; k++) a[k] = THREE.DataUtils.fromHalfFloat(half[o + k]); v[g] = a })
  return { env, meshes: h.meshes, vol: v, rgbe: new Uint8Array(b, at), total: h.total }
}
/** 把逐顶点结果贴到房间网格上，返回匹配情况 */
export function attach(set: RoomSet, b: Baked | null) {
  if (!b) return { ok: 0, bad: -1 }
  const list = statics(set.group); let at = 0, ok = 0, bad = 0
  if (list.length !== b.meshes.length) { console.warn(`间接光数据与房间不一致（${b.meshes.length} / ${list.length}），需要重新运行 npm run bake`); return { ok: 0, bad: list.length } }
  list.forEach((m, i) => { const { n, h } = b.meshes[i], off = at; at += n; if (n !== m.geometry.attributes.position.count || h !== print(m)) { bad++; return } GROUPS.forEach((_, g) => m.geometry.setAttribute('gi' + g, new THREE.BufferAttribute(b.rgbe.subarray((g * b.total + off) * 4, (g * b.total + off + n) * 4), 4, true))); ok++ })
  if (bad) console.warn(`有 ${bad} 个物体的间接光数据已过期，需要重新运行 npm run bake`)
  return { ok, bad }
}

/* ———— 每帧重组 ———— */
let cur: Baked | null = null, last = '', lastT = [-1, -1, -1]
/** w: 四组灯光的颜色 × 亮度。体数据只在变化时更新；电视变化最频繁，单独叠加 */
export function mixGi(b: Baked | null, w: Record<Group, THREE.Color>) {
  if (!b) { GI.giK.value = 0; return }
  GI.giK.value = 1; GROUPS.forEach((g, i) => GI.giW.value[i].set(w[g].r, w[g].g, w[g].b))
  const key = [w.A, w.W, w.R].map((c) => `${c.r.toFixed(3)},${c.g.toFixed(3)},${c.b.toFixed(3)}`).join('|'), t = [w.T.r, w.T.g, w.T.b], fresh = b !== cur || key !== last
  if (!fresh && t.every((x, i) => Math.abs(x - lastT[i]) < 0.004 + x * 0.012)) return
  const S = NP * 4
  if (fresh) for (let c = 0; c < 3; c++) { const a = w.A.toArray()[c], s = w.W.toArray()[c], r = w.R.toArray()[c], { A, W, R } = b.vol; for (let i = c * S, e = i + S; i < e; i++) base[i] = A[i] * a + W[i] * s + R[i] * r }
  for (let c = 0; c < 3; c++) { const k = t[c], { T } = b.vol; for (let i = c * S, e = i + S; i < e; i++) vol[i] = base[i] + T[i] * k }
  cur = b; last = key; lastT = t; tex.needsUpdate = true
}
