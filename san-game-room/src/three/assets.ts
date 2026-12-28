// 扫描材质与模型的运行时加载。贴图是 KTX2（UASTC），由 WebAssembly 转码成显卡原生压缩格式（BC7），显存约为原图的四分之一。
// 每种材质三张：颜色、法线、ARM（R=遮蔽 G=粗糙度 B=金属度）。同一张图被多个材质以不同缩放使用时共享显存。
import * as THREE from 'three'
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js'
import type { EnvId } from '../core/store'

/** 平均反照率（线性）与平均粗糙度：给材质调色、给间接光烘焙使用。size 为一格对应的真实尺寸（单位 10 厘米） */
export const SCAN = {
  walnut: { alb: [0.341, 0.201, 0.12], rough: 0.55, size: [10, 10] },
  floor: { alb: [0.219, 0.118, 0.056], rough: 0.47, size: [17, 17] },
  cement: { alb: [0.482, 0.482, 0.482], rough: 0.51, size: [22, 11] },
  paint: { alb: [0.68, 0.653, 0.63], rough: 0.79, size: [16, 16] },
  sofa: { alb: [0.116, 0.114, 0.115], rough: 0.72, size: [3.6, 3.6] },
  linen: { alb: [0.287, 0.41, 0.615], rough: 0.66, size: [2.7, 2.7] },
  rug: { alb: [0.502, 0.437, 0.295], rough: 0.64, size: [6.4, 6.4] },
  wool: { alb: [0.616, 0.132, 0.001], rough: 0.82, size: [2.7, 2.7] },
  knit: { alb: [0.556, 0.551, 0.539], rough: 0.51, size: [2.6, 2.6] },
  brushed: { alb: [0.289, 0.299, 0.314], rough: 0.47, size: [2.4, 2.4] },
  grille: { alb: [0.076, 0.076, 0.076], rough: 0.84, size: [0.8, 0.8] },
  oak: { alb: [0.36, 0.211, 0.098], rough: 0.54, size: [18, 18] },
  oakFloor: { alb: [0.328, 0.17, 0.065], rough: 0.51, size: [20.8, 20.8] },
  brick: { alb: [0.155, 0.1, 0.083], rough: 0.51, size: [10, 10] },
  leather: { alb: [0.0102, 0.0096, 0.0094], rough: 0.37, size: [3.4, 3.4] },
  boucle: { alb: [0.815, 0.651, 0.503], rough: 0.69, size: [3.4, 3.4] },
  plantLeaf: { alb: [0.07, 0.13, 0.03], rough: 0.5, size: [1, 1] },
  plantBark: { alb: [0.14, 0.11, 0.05], rough: 0.7, size: [1, 1] },
  vase: { alb: [0.6, 0.56, 0.5], rough: 0.5, size: [1, 1] },
} as const
export type Scan = keyof typeof SCAN
export interface Maps { c: THREE.CompressedTexture; n: THREE.CompressedTexture; a: THREE.CompressedTexture }
const COMMON: Scan[] = ['brushed', 'grille', 'plantLeaf', 'plantBark', 'vase', 'walnut']
const NEED: Record<EnvId, Scan[]> = {
  bangkok: ['floor', 'cement', 'paint', 'sofa', 'linen', 'rug', 'wool', 'knit'],
  white: ['cement', 'paint', 'boucle', 'linen', 'rug', 'knit'],
  cyber: ['cement', 'paint', 'leather', 'rug', 'knit'],
  wood: ['oak', 'oakFloor', 'paint', 'brick', 'boucle', 'linen', 'rug', 'knit', 'cement'],
}
const BASE = import.meta.env.BASE_URL
let loader: KTX2Loader | null = null
/** 只用来探测显卡支持的压缩格式，用完立即释放 */
function ktx() {
  if (loader) return loader
  const gl = document.createElement('canvas').getContext('webgl2'); if (!gl) throw new Error('需要 WebGL2')
  const ext = { has: (n: string) => !!gl.getExtension(n), get: (n: string) => gl.getExtension(n) }
  loader = new KTX2Loader().setTranscoderPath(new URL(BASE + 'basis/', location.href).href).setWorkerLimit(4).detectSupport({ extensions: ext } as unknown as THREE.WebGLRenderer)
  ext.get('WEBGL_lose_context')?.loseContext(); return loader
}
/** 低画质档丢掉最大的一级，边长减半、显存四分之一 */
let drop = 0
export const setTextureDrop = (n: number) => { drop = n }
export async function loadTex(name: string, srgb: boolean, repeat = true) {
  const t = await ktx().loadAsync(BASE + 'tex/' + name + '.ktx2') as THREE.CompressedTexture
  if (drop && t.mipmaps!.length > drop + 3) { const m = t.mipmaps!.slice(drop); t.mipmaps = m as any; (t as any).image = { width: (m[0] as any).width, height: (m[0] as any).height } }
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 16; t.name = name; return t
}
const got = new Map<string, Maps>(), jobs = new Map<string, Promise<void>>()
const one = (s: Scan) => { let j = jobs.get(s); if (!j) { j = Promise.all([loadTex(s + '_c', true), loadTex(s + '_n', false), loadTex(s + '_a', false)]).then(([c, n, a]) => { got.set(s, { c, n, a }) }); jobs.set(s, j) } return j }
export const maps = (s: Scan): Maps => { const m = got.get(s); if (!m) throw new Error('材质尚未载入：' + s); return m }

/* ———— 模型 ———— */
interface Head { name: string; n: number; tri: number; lo: number[]; hi: number[]; u0: number[]; u1: number[]; pos: number; nor: number; uv: number; idx: number; wide: boolean }
const geos = new Map<string, THREE.BufferGeometry>()
async function model(file: string) {
  const b = await (await fetch(BASE + 'models/' + file)).arrayBuffer(), len = new DataView(b).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, len))) as Head[], at = 4 + len
  for (const h of head) {
    const P = new Uint16Array(b, at + h.pos, h.n * 3), Q = new Int8Array(b, at + h.nor, h.n * 4), U = new Uint16Array(b, at + h.uv, h.n * 2), pos = new Float32Array(h.n * 3), nor = new Float32Array(h.n * 3), uv = new Float32Array(h.n * 2)
    for (let i = 0; i < h.n; i++) { for (let a = 0; a < 3; a++) { pos[i * 3 + a] = h.lo[a] + (P[i * 3 + a] / 65535) * (h.hi[a] - h.lo[a]); nor[i * 3 + a] = Q[i * 4 + a] / 127 } for (let a = 0; a < 2; a++) uv[i * 2 + a] = h.u0[a] + (U[i * 2 + a] / 65535) * (h.u1[a] - h.u0[a]) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(h.wide ? new Uint32Array(b, at + h.idx, h.tri * 3) : new Uint16Array(b, at + h.idx, h.tri * 3), 1)); geos.set(h.name, g)
  }
}
export const geo = (name: string) => { const g = geos.get(name); if (!g) throw new Error('模型尚未载入：' + name); return g }
let base: Promise<unknown> | null = null
/** 载入某个房间需要的全部素材；已载入的不会重复请求 */
export async function loadRoomAssets(env: EnvId) {
  base ??= Promise.all([model('plant.bin'), model('vase.bin')])
  await Promise.all([base, env === 'bangkok' || env === 'cyber' ? loadFacades() : null, ...[...COMMON, ...NEED[env]].map(one)])
}

/* ———— 夜景楼面：11 种真实立面，合并为贴图数组，一次绘制即可画出整座城市 ———— */
/** 每种立面一格包含的 [层数, 开间数] */
export const FACADES: [number, number][] = [[32, 32], [32, 32], [12, 12], [6, 6], [6, 6], [6, 6], [12, 16], [12, 12], [8, 16], [12, 8], [12, 12]]
let fac: Promise<{ c: THREE.CompressedArrayTexture; e: THREE.CompressedArrayTexture }> | null = null, facT: { c: THREE.CompressedArrayTexture; e: THREE.CompressedArrayTexture } | null = null
export const facades = () => facT
export function loadFacades() {
  const pack = async (k: string) => {
    const l = await Promise.all(FACADES.map((_, i) => ktx().loadAsync(`${BASE}tex/facade${String(i).padStart(2, '0')}_${k}.ktx2`) as Promise<THREE.CompressedTexture>)), lv = l[0].mipmaps!.length
    const mips = Array.from({ length: lv }, (_, m) => { const p = l.map((t) => t.mipmaps![m] as { data: Uint8Array; width: number; height: number }), n = p[0].data.length, d = new Uint8Array(n * l.length); p.forEach((x, i) => d.set(new Uint8Array(x.data.buffer, x.data.byteOffset, x.data.byteLength), i * n)); return { data: d, width: p[0].width, height: p[0].height } })
    const t = new THREE.CompressedArrayTexture(mips as any, mips[0].width, mips[0].height, l.length, l[0].format as THREE.CompressedPixelFormat, l[0].type); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; l.forEach((x) => x.dispose()); return t
  }
  return (fac ??= Promise.all([pack('c'), pack('e')]).then(([c, e]) => (facT = { c, e })))
}
