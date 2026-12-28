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

export const at = (g: THREE.BufferGeometry, x = 0, y = 0, z = 0) => g.translate(x, y, z)

export function merge(list: THREE.BufferGeometry[]) {
  // 保留索引：顶点数约为展开后的三分之一。顶点色只有在全部几何体都带时才保留
  const col = list.every((g) => g.attributes.color), keep = col ? ['position', 'normal', 'uv', 'color'] : ['position', 'normal', 'uv'], l = list.map((g) => {
    const n = new THREE.BufferGeometry(); for (const k of keep) if (g.attributes[k]) n.setAttribute(k, g.attributes[k])
    n.setIndex(g.index ?? new THREE.BufferAttribute(Uint32Array.from({ length: g.attributes.position.count }, (_, i) => i), 1)); return n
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

