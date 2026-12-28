import * as THREE from 'three'
import * as T from './tex'
import { giUniforms } from './gi'

type P = THREE.MeshPhysicalMaterialParameters
export const std = (p: P) => new THREE.MeshStandardMaterial(p as THREE.MeshStandardMaterialParameters)
export const phys = (p: P) => new THREE.MeshPhysicalMaterial(p)
/** 透明壳：正面清透、掠射角逐渐变实，能看清轮廓 */
export function glassy(p: P & { base?: number; edge?: number }) {
  const { base = 0.1, edge = 0.72, ...rest } = p
  const m = phys({ transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.08, ...rest })
  m.onBeforeCompile = (s) => {
    giUniforms(s)
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `float fz = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.4);\ndiffuseColor.a = clamp(mix(${base.toFixed(3)}, ${edge.toFixed(3)}, fz) + min(0.5, max(max(outgoingLight.r, outgoingLight.g), outgoingLight.b) * 0.12), 0.0, 1.0);\n#include <opaque_fragment>`)
  }
  m.customProgramCacheKey = () => `glassy${base}_${edge}`
  return m
}
export const glow = (color: THREE.ColorRepresentation, i = 1) => { const m = new THREE.MeshBasicMaterial({ color, toneMapped: false }); m.color.multiplyScalar(i); m.userData.base = new THREE.Color(color); return m }
export const setGlow = (m: THREE.MeshBasicMaterial, c: THREE.Color | null, i: number) => { if (c) m.userData.base.copy(c); m.color.copy(m.userData.base).multiplyScalar(i) }

/** 注塑件的微观纹理：在物体空间三向投影一张法线贴图，曲面侧壁不会拉伸；远处由贴图的多级缩小自然变平 */
export function micro<M extends THREE.MeshStandardMaterial>(m: M, t: THREE.Texture, k: number, n: number, rv = 0.12): M {
  const u = { tMi: { value: t }, tSm: { value: T.smudge() } }
  m.onBeforeCompile = (s) => {
    giUniforms(s); Object.assign(s.uniforms, u)
    s.vertexShader = 'varying vec3 vMp, vMn;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvMp = position; vMn = normal;')
    s.fragmentShader = 'uniform mat3 normalMatrix; uniform sampler2D tMi, tSm; varying vec3 vMp, vMn;\n' + s.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor *= 1.0 + ${rv.toFixed(2)} * (texture2D(tSm, vMp.xz * 0.9 + vMp.y * 0.3).g - 0.95) * 10.0;`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec3 w = pow(abs(normalize(vMn)), vec3(5.0)); w /= w.x + w.y + w.z; vec3 q = vMp * ${k.toFixed(3)}; vec2 a = texture2D(tMi, q.zy).xy * 2.0 - 1.0, b = texture2D(tMi, q.xz).xy * 2.0 - 1.0, c = texture2D(tMi, q.xy).xy * 2.0 - 1.0; normal = normalize(normal + normalMatrix * (vec3(0.0, a.y, a.x) * w.x + vec3(b.x, 0.0, b.y) * w.y + vec3(c.x, c.y, 0.0) * w.z) * ${n.toFixed(3)}); }`)
  }
  m.customProgramCacheKey = () => `micro${k}_${n}_${rv}`; return m
}
/** 导光条：中间亮、边缘柔和，看上去是光从半透明材料里透出来，而不是一条平涂的色带 */
export function lightGuide(m: THREE.MeshBasicMaterial) {
  m.onBeforeCompile = (s) => { s.vertexShader = 'varying vec3 vLn, vLv;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvLn = normalMatrix * normal; vLv = -mvPosition.xyz;'); s.fragmentShader = 'varying vec3 vLn, vLv;\n' + s.fragmentShader.replace('#include <opaque_fragment>', 'float lk = clamp(dot(normalize(vLn), normalize(vLv)), 0.0, 1.0); outgoingLight *= 0.42 + 0.78 * lk * lk; outgoingLight += 0.03 * pow(1.0 - lk, 3.0);\n#include <opaque_fragment>') }
  m.customProgramCacheKey = () => 'lightguide'; return m
}
/** 亚克力键帽：视线按 1.49 的折射率弯折后落到键帽底面的印刷层上，字符有真实的深度与视差；侧壁按全反射处理 */
export function acrylic(o: { base: string; ink: string; depth: number; r: number; half: number; map: THREE.Texture; center?: [number, number]; ext?: [number, number] }) {
  const m = phys({ color: '#ffffff', roughness: 0.09, ior: 1.49 }), u = { tSy: { value: o.map }, uB: { value: new THREE.Color(o.base) }, uI: { value: new THREE.Color(o.ink) }, uC: { value: new THREE.Vector2(...(o.center ?? [0, 0])) }, uE: { value: new THREE.Vector2(...(o.ext ?? [0, 0])) } }
  m.onBeforeCompile = (s) => {
    giUniforms(s); Object.assign(s.uniforms, u); s.vertexShader = 'varying vec3 vMp, vMn, vMe;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvMp = position; vMn = normal; vMe = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;')
    s.fragmentShader = 'uniform sampler2D tSy; uniform vec3 uB, uI; uniform vec2 uC, uE; varying vec3 vMp, vMn, vMe;\n' + s.fragmentShader.replace('#include <map_fragment>', `{ vec3 V = normalize(vMp - vMe), N = normalize(vMn), r = refract(V, N, 1.0 / 1.49); float t = max((${o.depth.toFixed(5)} - vMp.y) / min(r.y, -0.05), 0.0); vec2 p = (vMp + r * t).xz - uC; float R = ${o.r.toFixed(5)}, e, g;
  if (R > 0.0) { float l = length(p); e = l - R; g = R; if (e > 0.0) p *= max(2.0 * R - l, 0.0) / l; } else { vec2 q = abs(p) - uE; e = max(q.x, q.y); g = min(uE.x, uE.y); }
  float s = smoothstep(-0.02 * g, 0.12 * g, e), ed = smoothstep(-0.55 * g, 0.0, e); vec4 k = texture2D(tSy, vec2(p.x, -p.y) / ${(o.half * 2).toFixed(5)} + 0.5); vec3 c = mix(uB * (1.0 - 0.22 * ed), uI, k.a * (1.0 - s) * smoothstep(0.8, 0.95, N.y)); c = mix(c, uB * 0.62, s * 0.75); diffuseColor.rgb = c * exp(-t * vec3(2.6, 1.9, 1.6)); }`)
  }
  m.customProgramCacheKey = () => `acrylic${o.depth}_${o.r}_${o.half}`; return m
}

export const common = () => T.once('mats', () => ({
  black: std({ color: '#0b0c0e', roughness: 0.42, metalness: 0.1 }),
  blackMatte: std({ color: '#0c0d0f', roughness: 0.85 }),
  piano: phys({ color: '#050506', roughness: 0.09, clearcoat: 1, clearcoatRoughness: 0.03 }),
  void_: new THREE.MeshBasicMaterial({ color: '#000' }),
  steel: std({ color: '#b9bec6', metalness: 1, roughness: 0.32 }),
  steelDark: std({ color: '#5a5f67', metalness: 1, roughness: 0.45 }),
  alu: std({ color: '#cfd3d9', metalness: 1, roughness: 0.24 }),
  copper: std({ color: '#d98a55', metalness: 1, roughness: 0.28 }),
  gold: std({ color: '#e0b25c', metalness: 1, roughness: 0.3 }),
  chip: std({ color: '#141518', roughness: 0.5, metalness: 0.1 }),
  pcbGreen: std({ color: '#ffffff', map: T.pcbMaps().map, normalMap: T.pcbMaps().normal, roughnessMap: T.pcbMaps().orm, metalnessMap: T.pcbMaps().orm, metalness: 1, roughness: 1 }),
  cap: std({ color: '#c7a26a', roughness: 0.55 }),
  rubber: std({ color: '#111214', roughness: 0.95 }),
  whiteP: std({ color: '#e9eaec', roughness: 0.5 }),
  wire: std({ color: '#16181c', roughness: 0.7 }),
  red: std({ color: '#c23a2b', roughness: 0.5 }), yellow: std({ color: '#d8b23a', roughness: 0.5 }),
}))
