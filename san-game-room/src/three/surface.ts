// 由扫描贴图生成材质。UV 以真实尺寸为准（1 = 10 厘米），贴图按自身的真实边长平铺，木纹、织物、水泥的颗粒大小都符合实物。
import * as THREE from 'three'
import { SCAN, maps, type Scan } from './assets'
import * as T from './tex'
import { giUniforms } from './gi'

export interface ScanOpt {
  /** 目标平均颜色：扫描件只提供明暗与色彩起伏，整体色调由设计决定 */ to?: string
  /** 纹理放大倍数 */ k?: number
  /** 平均粗糙度；起伏仍来自扫描 */ rough?: number
  /** 法线强度 */ n?: number
  /** 纹理旋转 90°（让木纹方向对应 U） */ rot?: boolean
  /** 薄布透光比例 */ thin?: number
  /** 图案对比：1 为扫描原样，越小越接近均匀底色（孔洞、斑点变淡） */ soft?: number
  /** 只取扫描图的明暗，颜色完全由 to 决定（深色染色皮革的扫描图放大后会偏色） */ mono?: boolean
  phys?: THREE.MeshPhysicalMaterialParameters; double?: boolean
}
const v2 = (n: number) => new THREE.Vector2(n, n)
export function scan(s: Scan, o: ScanOpt = {}) {
  const m = maps(s), S = SCAN[s], K = o.k ?? 1, to = o.to ? new THREE.Color(o.to) : new THREE.Color().fromArray(S.alb as unknown as number[])
  const use = (t: THREE.Texture) => { const c = t.clone(); c.repeat.set(1 / (S.size[0] * K), 1 / (S.size[1] * K)); if (o.rot) c.rotation = Math.PI / 2; c.needsUpdate = true; return c }
  const a = use(m.a), metal = s === 'brushed', p: THREE.MeshPhysicalMaterialParameters = { color: new THREE.Color(to.r / S.alb[0], to.g / S.alb[1], to.b / S.alb[2]), map: use(m.c), normalMap: use(m.n), normalScale: v2(o.n ?? 1), roughnessMap: a, roughness: (o.rough ?? S.rough) / S.rough, aoMap: a, aoMapIntensity: 0.8, metalness: metal ? 1 : 0, side: o.double ? THREE.DoubleSide : THREE.FrontSide }
  if (S.alb[2] < 0.01) (p.color as THREE.Color).setRGB(to.r / S.alb[0], to.g / S.alb[1], 1) // 蓝通道几乎为零的染色布不做放大
  const mat = o.phys ? new THREE.MeshPhysicalMaterial({ ...p, ...o.phys }) : new THREE.MeshStandardMaterial(p as THREE.MeshStandardMaterialParameters)
  if (o.soft != null || o.mono) { const c3 = `vec3(${to.toArray().map((x) => x.toFixed(4)).join()})`, K = (o.soft ?? 1).toFixed(3), W = 'vec3(.3, .6, .1)'; mat.onBeforeCompile = (q) => { giUniforms(q); q.fragmentShader = q.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>\n${o.mono ? `diffuseColor.rgb = ${c3} * clamp(dot(diffuseColor.rgb, ${W}) / dot(${c3}, ${W}), 0.3, 1.8);` : ''} diffuseColor.rgb = mix(${c3}, min(diffuseColor.rgb, vec3(0.9)), ${K});`) }; mat.customProgramCacheKey = () => `soft${s}${o.to}${o.soft}${o.mono}` }
  mat.userData.alb = to.toArray(); if (o.thin) thin(mat, o.thin); return mat
}
/** 薄片透光：叶片、窗帘、灯罩。背面的光以一定比例透过来 */
export function thin<M extends THREE.Material>(m: M, k: number) { m.defines = { ...m.defines, GI_THIN: k.toFixed(3) }; m.userData.thin = k; return m }
/** 无电视高光（地面由平面反射负责） */
export function noRect<M extends THREE.Material>(m: M) { m.defines = { ...m.defines, GI_NO_RECT: '' }; return m }
/** 织物：带绒面侧光 */
export const textile = (s: Scan, to: string, o: ScanOpt & { sheen?: number } = {}) => { const c = new THREE.Color(to); return scan(s, { to, ...o, phys: { sheen: o.sheen ?? 0.45, sheenRoughness: 0.55, sheenColor: c.clone().lerp(new THREE.Color('#ffffff'), 0.4).multiplyScalar(0.55), specularIntensity: 0.5, ...o.phys } }) }
/** 喷塑 / 注塑表面：没有贴图颜色，但有细腻的皮纹与使用痕迹造成的粗糙度起伏 */
export const molded = (color: string, rough: number, o: { n?: number; k?: number; phys?: THREE.MeshPhysicalMaterialParameters } = {}) => {
  const n = T.satinNormal().clone(), r = T.smudge().clone(); n.repeat.setScalar(o.k ?? 0.35); r.repeat.setScalar(0.12); n.needsUpdate = r.needsUpdate = true
  const p = { color, roughness: rough * 1.06, roughnessMap: r, normalMap: n, normalScale: v2(o.n ?? 0.12), ...o.phys }; return o.phys ? new THREE.MeshPhysicalMaterial(p) : new THREE.MeshStandardMaterial(p as THREE.MeshStandardMaterialParameters)
}
/** 平板玻璃：只叠加反射，几乎不吸收。反射量由菲涅尔决定，正看清透、斜看变亮 */
export function pane(o: { absorb?: number; k?: number; mirror?: Record<string, THREE.IUniform> } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color: '#000000', roughness: 0.03, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }), k = o.k ?? 1.9
  m.onBeforeCompile = (s) => { giUniforms(s); if (o.mirror) Object.assign(s.uniforms, o.mirror)
    if (o.mirror) s.vertexShader = 'uniform mat4 mRf; varying vec4 vRf;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvRf = mRf * modelMatrix * vec4(transformed, 1.0);')
    s.fragmentShader = (o.mirror ? 'uniform sampler2D tRf; uniform float kRf; varying vec4 vRf;\n' : '') + s.fragmentShader.replace('#include <opaque_fragment>', `${o.mirror ? `if (kRf > 0.0) { float fz = 0.04 + 0.96 * pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 5.0); vec2 ru = vRf.xy / vRf.w; vec3 rs = vec3(0.0); vec2 rp = 1.1 / vec2(textureSize(tRf, 0)); for (int i = 0; i < 9; i++) { vec2 ro = vec2(float(i % 3) - 1.0, float(i / 3) - 1.0) * rp; float rw = i == 4 ? 0.2 : 0.1; rs += min(textureLod(tRf, ru + ro, 0.6).rgb, vec3(1.7)) * rw + 0.3 * min(textureLod(tRf, ru + vec2(0.004, 0.002) + ro, 1.0).rgb, vec3(1.7)) * rw; } outgoingLight = rs * fz; }` : ''}\n gl_FragColor = vec4(outgoingLight * ${k.toFixed(2)}, ${(o.absorb ?? 0.06).toFixed(3)});`) }
  m.customProgramCacheKey = () => `pane${k}_${o.absorb}_${!!o.mirror}`; return m
}
