// 真实扫描素材（CC0，Poly Haven / ambientCG）：贴图后台加载，载入前先用纯色占位，材质特性不变就不会触发重新编译。
import * as THREE from 'three'
import walnutC from '../assets/scan/walnut_c.webp'
import walnutN from '../assets/scan/walnut_n.webp'
import walnutR from '../assets/scan/walnut_r.webp'
import leatherN from '../assets/scan/leather_n.webp'
import plasterN from '../assets/scan/plaster_n.webp'
import cementC from '../assets/scan/cement_c.webp'
import linenN from '../assets/scan/linen_n.webp'
import leafC from '../assets/scan/leaf_c.webp'
import leafN from '../assets/scan/leaf_n.webp'
import barkC from '../assets/scan/bark_c.webp'
import vaseN from '../assets/scan/vase_n.webp'
import plantBin from '../assets/scan/plant.bin?url'

const SRC = { walnutC, walnutN, walnutR, leatherN, plasterN, cementC, linenN, leafC, leafN, barkC, vaseN }
export type Scan = keyof typeof SRC
const HOLD: Partial<Record<Scan, string>> = { walnutC: '#8a6549', cementC: '#a5a5a5', leafC: '#33471d', barkC: '#5d5234', walnutR: '#b4b4b4' }
const tiles = new Map<Scan, THREE.Texture>(), jobs = new Map<string, Promise<unknown>>()
const pixel = (c: string) => { const e = document.createElement('canvas'); e.width = e.height = 1; const g = e.getContext('2d')!; g.fillStyle = c; g.fillRect(0, 0, 1, 1); return e }

export function scan(name: Scan): THREE.Texture {
  let t = tiles.get(name)
  if (!t) {
    t = new THREE.Texture(pixel(HOLD[name] ?? '#8080ff') as any)
    t.colorSpace = name.endsWith('C') ? THREE.SRGBColorSpace : THREE.NoColorSpace
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 12; t.flipY = false; t.needsUpdate = true
    tiles.set(name, t)
    const tex = t
    jobs.set(name, fetch(SRC[name]).then((r) => r.blob()).then((b) => createImageBitmap(b, { colorSpaceConversion: 'none' })).then((im) => { tex.dispose(); tex.image = im as any; tex.needsUpdate = true }).catch((e) => console.warn('素材载入失败', name, e)))
  }
  return t
}

interface Head { name: string; n: number; tri: number; lo: number[]; hi: number[]; u0: number[]; u1: number[]; pos: number; nor: number; uv: number; idx: number; wide: boolean }
const geos = new Map<string, THREE.BufferGeometry>()
const empty = () => { const g = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2]] as const) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(3 * n), n)); return g }
/** 立即返回几何体，数据到达后原地填充 */
export function scanGeo(name: 'barkS' | 'leafS'): THREE.BufferGeometry {
  let g = geos.get(name)
  if (!g) {
    g = empty(); geos.set(name, g)
    const url = plantBin
    if (!jobs.has(url)) jobs.set(url, fetch(url).then((r) => r.arrayBuffer()))
    const out = g
    jobs.set(name, (jobs.get(url) as Promise<ArrayBuffer>).then((b) => {
      const len = new DataView(b).getUint32(0, true), at = 4 + len, h = (JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, len))) as Head[]).find((x) => x.name === name)!
      const P = new Uint16Array(b, at + h.pos, h.n * 3), Q = new Int8Array(b, at + h.nor, h.n * 4), U = new Uint16Array(b, at + h.uv, h.n * 2), pos = new Float32Array(h.n * 3), nor = new Float32Array(h.n * 3), uv = new Float32Array(h.n * 2)
      for (let i = 0; i < h.n; i++) {
        for (let a = 0; a < 3; a++) { pos[i * 3 + a] = h.lo[a] + (P[i * 3 + a] / 65535) * (h.hi[a] - h.lo[a]); nor[i * 3 + a] = Q[i * 4 + a] / 127 }
        for (let a = 0; a < 2; a++) uv[i * 2 + a] = h.u0[a] + (U[i * 2 + a] / 65535) * (h.u1[a] - h.u0[a])
      }
      out.dispose()
      out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
      out.setIndex(new THREE.BufferAttribute(h.wide ? new Uint32Array(b, at + h.idx, h.tri * 3) : new Uint16Array(b, at + h.idx, h.tri * 3), 1))
      out.boundingSphere = out.boundingBox = null
    }).catch((e) => console.warn('模型载入失败', name, e)))
  }
  return g
}
/** 全部已请求的素材就绪（截图与阴影刷新用） */
export const scansReady = () => Promise.all([...jobs.values()])
