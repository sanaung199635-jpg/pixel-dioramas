// 程序化几何工具：带解析法线的圆角放样体、胶囊、布尔运算封装。
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Brush, Evaluator, SUBTRACTION } from 'three-bvh-csg'
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh'

;(THREE.BufferGeometry.prototype as any).computeBoundsTree = computeBoundsTree
;(THREE.BufferGeometry.prototype as any).disposeBoundsTree = disposeBoundsTree
THREE.Mesh.prototype.raycast = acceleratedRaycast

/** 轮廓剖面点：i=向内收缩量，y=高度，[no,ny]=剖面法线（外向、上向） */
export interface Prof { i: number; y: number; no: number; ny: number }

/** 近似连续曲率（超椭圆）圆角矩形轮廓 */
function ring(w: number, d: number, r: number, seg: number, inset: number, m = 2.35) {
  const hw = w / 2 - inset, hd = d / 2 - inset
  const rr = Math.max(r - inset, 1e-5)
  const out: { x: number; z: number; nx: number; nz: number }[] = []
  const q = [[1, 1], [-1, 1], [-1, -1], [1, -1]]
  for (let c = 0; c < 4; c++) {
    const [sx, sz] = q[c]
    for (let k = 0; k <= seg; k++) {
      const f = c % 2 === 0 ? k / seg : 1 - k / seg
      const a = (f * Math.PI) / 2
      const cs = Math.max(Math.cos(a), 0), sn = Math.max(Math.sin(a), 0)
      const px = Math.pow(cs, 2 / m), pz = Math.pow(sn, 2 / m)
      let nx = Math.pow(cs, 2 - 2 / m), nz = Math.pow(sn, 2 - 2 / m)
      const l = Math.hypot(nx, nz) || 1
      nx /= l; nz /= l
      out.push({ x: sx * (hw - rr + rr * px), z: sz * (hd - rr + rr * pz), nx: sx * nx, nz: sz * nz })
    }
  }
  return out
}

/** 生成上下边缘带（椭圆）倒角的剖面 */
export function filletProfile(y0: number, y1: number, rb: [number, number], rt: [number, number], arc = 6): Prof[] {
  const p: Prof[] = []
  const add = (cx: number, cy: number, ri: number, rh: number, a0: number, a1: number) => {
    for (let k = 0; k <= arc; k++) {
      const a = lerpN(a0, a1, k / arc)
      const c = Math.cos(a), s = Math.sin(a)
      let no = c / Math.max(ri, 1e-6), ny = s / Math.max(rh, 1e-6)
      const l = Math.hypot(no, ny)
      p.push({ i: cx - ri * c, y: cy + rh * s, no: no / l, ny: ny / l })
    }
  }
  if (rb[0] > 0) add(rb[0], y0 + rb[1], rb[0], rb[1], -Math.PI / 2, 0)
  else p.push({ i: 0, y: y0, no: 1, ny: 0 })
  if (rt[0] > 0) add(rt[0], y1 - rt[1], rt[0], rt[1], 0, Math.PI / 2)
  else p.push({ i: 0, y: y1, no: 1, ny: 0 })
  return p
}
const lerpN = (a: number, b: number, t: number) => a + (b - a) * t

export interface SlabOpt {
  w: number; d: number; r: number; y0: number; y1: number
  rb?: number | [number, number]; rt?: number | [number, number]
  seg?: number; arc?: number; m?: number
}
const pair = (v?: number | [number, number]): [number, number] => (v == null ? [0, 0] : typeof v === 'number' ? [v, v] : v)

/** 封闭的圆角平板（流形，可参与布尔运算） */
export function slab(o: SlabOpt): THREE.BufferGeometry {
  const seg = o.seg ?? 10
  const prof = filletProfile(o.y0, o.y1, pair(o.rb), pair(o.rt), o.arc ?? 5)
  return loft(o.w, o.d, o.r, prof, seg, o.m)
}

export function loft(w: number, d: number, r: number, prof: Prof[], seg = 10, m = 2.35) {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = []
  const rings = prof.map((p) => ring(w, d, r, seg, p.i, m))
  const n = rings[0].length
  rings.forEach((rg, j) => {
    const p = prof[j]
    let per = 0
    for (let k = 0; k <= n; k++) {
      const v = rg[k % n]
      if (k > 0) { const a = rg[k - 1]; per += Math.hypot(v.x - a.x, v.z - a.z) }
      pos.push(v.x, p.y, v.z)
      nor.push(v.nx * p.no, p.ny, v.nz * p.no)
      uv.push(per, p.y)
    }
  })
  const row = n + 1
  for (let j = 0; j < prof.length - 1; j++) {
    for (let k = 0; k < n; k++) {
      const a = j * row + k, b = a + 1, c = a + row, e = c + 1
      idx.push(a, c, b, b, c, e)
    }
  }
  const cap = (j: number, up: number) => {
    const base = pos.length / 3
    const y = prof[j].y
    pos.push(0, y, 0); nor.push(0, up, 0); uv.push(0, 0)
    for (let k = 0; k < n; k++) {
      const v = rings[j][k]
      pos.push(v.x, y, v.z); nor.push(0, up, 0); uv.push(v.x, v.z)
    }
    for (let k = 0; k < n; k++) {
      const a = base + 1 + k, b = base + 1 + ((k + 1) % n)
      up > 0 ? idx.push(base, b, a) : idx.push(base, a, b)
    }
  }
  cap(0, -1)
  cap(prof.length - 1, 1)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}

export function roundedShape(w: number, h: number, r: number | [number, number, number, number], cx = 0, cy = 0) {
  // r: [左上, 右上, 右下, 左下]
  const [tl, tr, br, bl] = typeof r === 'number' ? [r, r, r, r] : r
  const s = new THREE.Shape()
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2
  s.moveTo(x0 + bl, y0)
  s.lineTo(x1 - br, y0)
  if (br) s.absarc(x1 - br, y0 + br, br, -Math.PI / 2, 0, false)
  s.lineTo(x1, y1 - tr)
  if (tr) s.absarc(x1 - tr, y1 - tr, tr, 0, Math.PI / 2, false)
  s.lineTo(x0 + tl, y1)
  if (tl) s.absarc(x0 + tl, y1 - tl, tl, Math.PI / 2, Math.PI, false)
  s.lineTo(x0, y0 + bl)
  if (bl) s.absarc(x0 + bl, y0 + bl, bl, Math.PI, Math.PI * 1.5, false)
  return s
}

/** XY 形状挤出后平放到 XZ 平面，占据 y0..y1 */
export function plate(shape: THREE.Shape | THREE.Shape[], y0: number, y1: number, bevel = 0, curveSegments = 12) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: y1 - y0 - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, bevelOffset: -bevel, curveSegments,
  })
  g.translate(0, 0, bevel)
  g.rotateX(-Math.PI / 2)
  g.translate(0, y0, 0)
  return g
}

/** 沿 X 轴贯穿的胶囊/圆角孔刀具 */
export function sideCutter(width: number, height: number, r: number, x0: number, x1: number, y: number, z: number) {
  const g = new THREE.ExtrudeGeometry(roundedShape(width, height, r), { depth: x1 - x0, bevelEnabled: false, curveSegments: 10 })
  g.rotateY(Math.PI / 2) // 形状 X→-Z，挤出方向→+X
  g.translate(x0, y, z)
  return g
}

export const at = (g: THREE.BufferGeometry, x = 0, y = 0, z = 0) => g.translate(x, y, z)

export function merge(list: THREE.BufferGeometry[]) {
  const l = list.map((g) => {
    const n = g.index ? g.toNonIndexed() : g
    for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k)
    n.clearGroups()
    return n
  })
  return mergeGeometries(l, false)!
}

export function subtract(base: THREE.BufferGeometry, cutters: THREE.BufferGeometry[]) {
  const ev = new Evaluator()
  ev.attributes = ['position', 'normal', 'uv']
  ev.useGroups = false
  let a = new Brush(clean(base))
  a.updateMatrixWorld()
  for (const c of cutters) {
    const b = new Brush(clean(c))
    b.updateMatrixWorld()
    const r = ev.evaluate(a, b, SUBTRACTION)
    a = r as Brush
    a.updateMatrixWorld()
  }
  const g = a.geometry
  g.clearGroups()
  const out = new THREE.BufferGeometry()
  // CSG 结果可能带有 drawRange，拷贝有效部分得到干净几何体
  const src = g.index ? g.toNonIndexed() : g
  const count = Math.min(src.attributes.position.count, g.drawRange.count === Infinity ? Infinity : g.drawRange.count)
  for (const k of ['position', 'normal', 'uv'] as const) {
    const at = src.attributes[k]
    out.setAttribute(k, new THREE.BufferAttribute((at.array as Float32Array).slice(0, count * at.itemSize), at.itemSize))
  }
  return out
}
function clean(g: THREE.BufferGeometry) {
  const c = g.clone()
  c.clearGroups()
  for (const k of Object.keys(c.attributes)) if (!['position', 'normal', 'uv'].includes(k)) c.deleteAttribute(k)
  return c
}

export function box(w: number, h: number, d: number, x = 0, y = 0, z = 0) {
  return new THREE.BoxGeometry(w, h, d).translate(x, y, z)
}
export function cyl(r: number, h: number, seg = 24, x = 0, y = 0, z = 0) {
  return new THREE.CylinderGeometry(r, r, h, seg).translate(x, y, z)
}

export const APPLE_PATH =
  'M150.37 130.25c-2.45 5.66-5.35 10.87-8.71 15.66-4.58 6.53-8.33 11.05-11.22 13.56-4.48 4.12-9.28 6.23-14.42 6.35-3.69 0-8.14-1.05-13.32-3.18-5.197-2.12-9.973-3.17-14.34-3.17-4.58 0-9.492 1.05-14.746 3.17-5.262 2.13-9.501 3.24-12.742 3.35-4.929.21-9.842-1.96-14.746-6.52-3.13-2.73-7.045-7.41-11.735-14.04-5.032-7.08-9.169-15.29-12.41-24.65-3.471-10.11-5.211-19.9-5.211-29.378 0-10.857 2.346-20.221 7.045-28.068 3.693-6.303 8.606-11.275 14.755-14.925s12.793-5.51 19.948-5.629c3.915 0 9.049 1.211 15.429 3.591 6.362 2.388 10.447 3.599 12.238 3.599 1.339 0 5.877-1.416 13.57-4.239 7.275-2.618 13.415-3.702 18.445-3.275 13.63 1.1 23.87 6.473 30.68 16.153-12.19 7.386-18.22 17.731-18.1 31.002.11 10.337 3.86 18.939 11.23 25.769 3.34 3.17 7.07 5.62 11.22 7.36-.9 2.61-1.85 5.11-2.86 7.51zM119.11 7.24c0 8.102-2.96 15.667-8.86 22.669-7.12 8.324-15.732 13.134-25.071 12.375a25.222 25.222 0 0 1-.188-3.07c0-7.778 3.386-16.102 9.399-22.908 3.002-3.446 6.82-6.311 11.45-8.597 4.62-2.252 8.99-3.497 13.1-3.71.12 1.083.17 2.166.17 3.24z'
