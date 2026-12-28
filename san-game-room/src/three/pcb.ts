// 线路板生成器：同一份元件表既画出焊盘、走线、过孔与丝印，也生成对应的三维元件，二者严格对齐。
import * as THREE from 'three'
import { box, merge, roundedShape, slab } from './geometry'
import { common, std } from './mats'
import * as T from './tex'
import { lerp, rng } from '../core/util'

type V3 = [number, number, number]
export type Inst = { p: V3; r?: V3; s?: V3 }
export interface Comp { k: 'qfn' | 'qfp' | 'bga' | 'can' | 'conn' | 'fpc' | 'xtal' | 'choke' | 'poly' | 'coin' | 'fet'; h: number; y: number; w: number; b: number; t?: number; l?: string[]; id: string }
/** 贴片电容阵列：[起点 h, y, 列数, 行数, 列距, 行距, 是否竖放] */
export type Arr = [number, number, number, number, number, number, boolean]
export const passives = (a: Arr[]) => a.flatMap(([h, y, nx, ny, dx, dy, v]) => Array.from({ length: nx * ny }, (_, i) => ({ h: h + (i % nx) * dx, y: y + Math.floor(i / nx) * dy, v })))
export const boardMats = () => T.once('boardMats', () => ({ sheet: std({ color: '#b4b7bb', metalness: 1, roughness: 0.42, roughnessMap: T.smudge(), normalMap: T.satinNormal(), normalScale: new THREE.Vector2(0.12, 0.12) }), epoxy: std({ color: '#17181a', roughness: 0.58 }), tin: std({ color: '#c3c6c9', metalness: 1, roughness: 0.34 }), mlcc: std({ color: '#a98a63', roughness: 0.5 }), nylon: std({ color: '#d9d8d2', roughness: 0.55 }) }))
const side = (shape: THREE.Shape, x0: number, x1: number, bevel = 0, seg = 10) => { const g = new THREE.ExtrudeGeometry(shape, { depth: x1 - x0 - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: seg }); return g.translate(0, 0, bevel).rotateY(Math.PI / 2).translate(x0, 0, 0) }
const rz = (z0: number, z1: number, y0: number, y1: number, r = 0) => roundedShape(z1 - z0, y1 - y0, r, -(z0 + z1) / 2, (y0 + y1) / 2)

/* ———— 贴图 ———— */
export interface BoardCtx { pour(x0: number, y0: number, x1: number, y1: number): void; line(p: [number, number][], w: number, col?: string): void; via(x: number, y: number, s?: number, open?: boolean): void; bus(x0: number, y0: number, x1: number, y1: number, n: number, vert: boolean, gap?: number, k?: number): void; snake(x: number, y: number, w: number, a: number, n: number): void; pad(x: number, y: number, w: number, b: number, tin?: boolean): void }
/** 板子：左下角 (x0,y0)、宽高、像素密度、元件与阵列；pours / traces / after 补充各板特有的铺铜、总线与丝印 */
export interface BoardSpec { w: number; h: number; x0: number; y0: number; px: number; seed: number; comps: Comp[]; arr: Arr[]; pours?(c: BoardCtx): void; traces?(c: BoardCtx): void; text?: [number, number, string, string][]; barcode?: [number, number]; rim?: { h: number; y: number }[]; holes?: [number, number][]; loose?: number }
export function boardTex(o: BoardSpec) {
  const S0 = o.px, BY = o.y0, BH = o.h, W = Math.round(o.w * S0), Hh = Math.round(o.h * S0), r = rng(o.seed), x1 = o.x0 + o.w, y1 = o.y0 + o.h, [c, g] = T.canvas(W, Hh), [hC, h] = T.canvas(W >> 1, Hh >> 1), [mC, m] = T.canvas(W >> 1, Hh >> 1); h.scale(0.5, 0.5); m.scale(0.5, 0.5)
  const X = (x: number) => (x - o.x0) * S0, Y = (y: number) => (BY + BH - y) * S0, all = [g, h, m]
  g.fillStyle = '#11271e'; h.fillStyle = '#6a6a6a'; m.fillStyle = 'rgb(255,104,0)'; all.forEach((x) => { x.fillRect(0, 0, W, Hh); x.lineJoin = x.lineCap = 'round' })
  // 铺铜分区：颜色略浅、边缘有台阶
  const pour = (x0: number, y0: number, x1: number, y1: number) => { const p = new Path2D(), q = 0.03; p.moveTo(X(x0 + q), Y(y0)); p.lineTo(X(x1), Y(y0)); p.lineTo(X(x1), Y(y1 - q)); p.lineTo(X(x1 - q), Y(y1)); p.lineTo(X(x0), Y(y1)); p.lineTo(X(x0), Y(y0 + q)); p.closePath(); g.fillStyle = '#173428'; g.fill(p); h.fillStyle = '#7c7c7c'; h.fill(p) }
  const line = (p: [number, number][], w: number, col = '#2b5e48') => { const q = new Path2D(); p.forEach(([x, y], i) => (i ? q.lineTo(X(x), Y(y)) : q.moveTo(X(x), Y(y)))); g.strokeStyle = col; g.lineWidth = w; g.stroke(q); h.strokeStyle = '#8e8e8e'; h.lineWidth = w * 1.25; h.stroke(q) }
  const via = (x: number, y: number, s = 3, open = false) => { g.fillStyle = open ? '#b9924c' : '#37694f'; g.beginPath(); g.arc(X(x), Y(y), s, 0, 7); g.fill(); g.fillStyle = '#050a08'; g.beginPath(); g.arc(X(x), Y(y), s * 0.45, 0, 7); g.fill(); h.fillStyle = '#9a9a9a'; h.beginPath(); h.arc(X(x), Y(y), s, 0, 7); h.fill(); if (open) { m.fillStyle = 'rgb(255,80,255)'; m.beginPath(); m.arc(X(x), Y(y), s, 0, 7); m.fill() } }
  /** 等间距总线：直线 → 45° → 直线，两端各接过孔；vert 表示起止段为竖直 */
  const bus = (x0: number, y0: number, x1: number, y1: number, n: number, vert: boolean, gap = 0.0056, k = 0.5) => {
    for (let i = 0; i < n; i++) {
      const o = (i - (n - 1) / 2) * gap; let p: [number, number][]
      if (vert) { const d = Math.abs(x1 - x0), s = Math.sign(y1 - y0) || 1, sx = Math.sign(x1 - x0), ym = lerp(y0, y1 - s * d, k) - s * sx * o * 0.414; p = [[x0 + o, y0], [x0 + o, ym], [x1 + o, ym + s * d], [x1 + o, y1]] } else { const d = Math.abs(y1 - y0), s = Math.sign(x1 - x0) || 1, sy = Math.sign(y1 - y0), xm = lerp(x0, x1 - s * d, k) - s * sy * o * 0.414; p = [[x0, y0 + o], [xm, y0 + o], [xm + s * d, y1 + o], [x1, y1 + o]] }
      line(p, 2.1); if (i % 2) { via(p[0][0], p[0][1], 2.6); via(p[3][0], p[3][1], 2.6) }
    }
  }
  /** 蛇形等长线 */
  const snake = (x: number, y: number, w: number, a: number, n: number) => { const p: [number, number][] = []; for (let i = 0; i <= n; i++) { const u = x + (w * i) / n; p.push([u, y + (i % 2 ? a : -a)], [u + w / n, y + (i % 2 ? a : -a)]) } line(p, 1.9) }
  const pad = (x: number, y: number, w: number, b: number, tin = false) => { const a = X(x - w / 2), d = Y(y + b / 2), ww = w * S0, bb = b * S0; g.fillStyle = tin ? '#a9adb0' : '#c29a53'; g.fillRect(a, d, ww, bb); h.fillStyle = '#a8a8a8'; h.fillRect(a, d, ww, bb); m.fillStyle = `rgb(255,${tin ? 96 : 74},255)`; m.fillRect(a, d, ww, bb) }
  const K: BoardCtx = { pour, line, via, bus, snake, pad }; o.pours?.(K); o.traces?.(K)
  for (let i = 0; i < (o.loose ?? 340); i++) { // 零散信号线：落在 0.02 的栅格上
    const q = (x: number) => Math.round(x / 0.02) * 0.02; let x = q(lerp(o.x0 + 0.05, x1 - 0.05, r())), y = q(lerp(o.y0 + 0.05, y1 - 0.05, r())); const p: [number, number][] = [[x, y]]; for (let k = 0; k < 2 + r() * 2; k++) { const a = ((r() * 8) | 0) * Math.PI / 4, l = q(0.04 + r() * 0.16); x += Math.cos(a) * l; y += Math.sin(a) * l; p.push([x, y]) } line(p, 1.7, '#20493a'); via(...p[0], 2.8); via(...p[p.length - 1], 2.8)
  }
  for (let y = o.y0 + 0.06; y < y1 - 0.04; y += 0.046) for (let x = o.x0 + 0.06; x < x1 - 0.04; x += 0.046) if (r() < 0.36) via(x, y, 2.4)
  // 焊盘与丝印
  const silk = (fn: () => void) => { g.strokeStyle = g.fillStyle = 'rgba(214,222,218,.82)'; g.lineWidth = 1.7; g.lineCap = 'butt'; fn(); m.strokeStyle = 'rgb(255,170,0)' }
  for (const k of o.comps) {
    if (k.k === 'qfn' || k.k === 'qfp' || k.k === 'fpc') { const n = Math.round((k.k === 'fpc' ? Math.max(k.w, k.b) : k.w) / 0.0125) - 1, o = k.k === 'qfp' ? 0.018 : 0.006; for (let i = 0; i < n; i++) { const t = (i - (n - 1) / 2) * 0.0125; if (k.k !== 'fpc' || k.w > k.b) { pad(k.h + t, k.y + k.b / 2 + o, 0.0065, 0.018); pad(k.h + t, k.y - k.b / 2 - o, 0.0065, 0.018) } if (k.k !== 'fpc' || k.w < k.b) { if (Math.abs(t) < k.b / 2 - 0.008) { pad(k.h + k.w / 2 + o, k.y + t, 0.018, 0.0065); pad(k.h - k.w / 2 - o, k.y + t, 0.018, 0.0065) } } } }
    if (k.k === 'conn') for (let i = 0; i < 6; i++) pad(k.w > k.b ? k.h + (i - 2.5) * k.w / 6 : k.h, k.w > k.b ? k.y : k.y + (i - 2.5) * k.b / 6, 0.03, 0.03, true)
    const e = k.k === 'qfp' ? 0.034 : 0.014; silk(() => { g.strokeRect(X(k.h - k.w / 2 - e), Y(k.y + k.b / 2 + e), (k.w + e * 2) * S0, (k.b + e * 2) * S0); g.font = '600 12px Consolas,monospace'; g.fillText(k.id, X(k.h - k.w / 2 - e), Y(k.y + k.b / 2 + e) - 4); if (k.k === 'qfn' || k.k === 'bga') { g.beginPath(); g.arc(X(k.h - k.w / 2 - e) - 7, Y(k.y + k.b / 2 + e) + 6, 3, 0, 7); g.fill() } })
  }
  for (const p of passives(o.arr)) { const d = 0.0078; if (p.v) { pad(p.h, p.y + d, 0.0105, 0.006, true); pad(p.h, p.y - d, 0.0105, 0.006, true) } else { pad(p.h + d, p.y, 0.006, 0.0105, true); pad(p.h - d, p.y, 0.006, 0.0105, true) } }
  silk(() => { for (const [x, y, font, t] of o.text ?? []) { g.font = font; g.fillText(t, X(x), Y(y)) } })
  if (o.barcode) { const [x, y] = o.barcode; g.fillStyle = '#e6e6e2'; g.fillRect(X(x), Y(y), 0.3 * S0, 0.1 * S0); m.fillStyle = 'rgb(255,190,0)'; m.fillRect(X(x), Y(y), 0.3 * S0, 0.1 * S0); g.fillStyle = '#15171a'; for (let i = 0; i < 72; i++) if (r() < 0.56) g.fillRect(X(x + 0.01) + i * 3.1 * (S0 / 820), Y(y - 0.01), 2.4 * (S0 / 820), 0.048 * S0); g.font = `600 ${Math.round(13 * S0 / 820)}px Consolas,monospace`; g.fillText('S20 2620 0088 4417 A', X(x + 0.01), Y(y - 0.082)) }
  if (o.rim) { // 板边屏蔽接触带：分段露铜
    const p = new Path2D(); o.rim.forEach((q, i) => (i ? p.lineTo(X(q.h), Y(q.y)) : p.moveTo(X(q.h), Y(q.y)))); p.closePath(); const st = (x: CanvasRenderingContext2D, col: string, w: number) => { x.lineCap = 'butt'; x.setLineDash([46, 12]); x.strokeStyle = col; x.lineWidth = w; x.stroke(p); x.setLineDash([]) }; st(g, '#b7a472', 19); st(m, 'rgb(255,88,255)', 19); st(h, '#9c9c9c', 19)
  }
  for (const [xx, y] of o.holes ?? []) { g.fillStyle = '#b9a062'; g.beginPath(); g.arc(X(xx), Y(y), 0.062 * S0, 0, 7); g.fill(); m.fillStyle = 'rgb(255,84,255)'; m.beginPath(); m.arc(X(xx), Y(y), 0.062 * S0, 0, 7); m.fill(); for (let i = 0; i < 8; i++) via(xx + Math.cos(i * 0.785) * 0.05, y + Math.sin(i * 0.785) * 0.05, 3, true) }
  const out = [T.tex(c, true), T.tex(T.normalFrom(hC, 1.1), false), T.tex(mC, false)]; out.forEach((t) => { t.anisotropy = 16 }); return { map: out[0], normal: out[1], orm: out[2] }
}


/** 生成元件：A 面朝 −x、h = z；B 面朝 +x、h = −z。板厚 0.02，板面在 x = −0.02 与 0 */
export interface Sink { add(g: THREE.BufferGeometry, m: THREE.Material, o?: { cast?: boolean }): unknown; many(g: THREE.BufferGeometry, m: THREE.Material, l: Inst[], cast?: boolean): unknown }
export function mountBoard(out: Sink, comps: Comp[], arr: Arr[], f: 'A' | 'B', key: string) {
  /** 板面坐标 → 空间：lift 为离板高度 */
  const at = (f: 'A' | 'B', h: number, y: number, lift: number): V3 => (f === 'A' ? [-0.02 - lift, y, h] : [lift, y, -h]), M = common(), { sheet, epoxy, tin, mlcc, nylon } = boardMats()
  const AT = 1024, cell = 128, [ac, ag] = T.canvas(AT, AT); ag.fillStyle = '#1b1c1f'; ag.fillRect(0, 0, AT, AT); let ai = 0
  const label = (l: string[] | undefined, can: boolean) => { const i = ai++, x = (i % 8) * cell, y = Math.floor(i / 8) * cell; ag.save(); ag.beginPath(); ag.rect(x, y, cell, cell); ag.clip(); ag.fillStyle = can ? '#b9bcc0' : '#1a1b1e'; ag.fillRect(x, y, cell, cell); ag.fillStyle = can ? '#3c4046' : '#a2a7ad'; ag.textAlign = 'center'; const n = l?.length ?? 0; l?.forEach((t, k) => { ag.font = `600 ${k ? 17 : 21}px "Barlow Condensed",Arial`; ag.fillText(t, x + 64, y + 64 + (k - (n - 1) / 2) * 25 + 6, 112) }); ag.beginPath(); ag.arc(x + 14, y + 14, 5, 0, 7); ag.fill(); ag.restore(); return [x / AT, 1 - (y + cell) / AT, (x + cell) / AT, 1 - y / AT] }
  const face = (f: 'A' | 'B', k: { h: number; y: number; w: number; b: number }, lift: number, uv: number[]) => { const g = new THREE.PlaneGeometry(k.w, k.b), u = g.attributes.uv; for (let i = 0; i < 4; i++) u.setXY(i, lerp(uv[0], uv[2], u.getX(i)), lerp(uv[1], uv[3], u.getY(i))); return g.rotateY(f === 'A' ? -Math.PI / 2 : Math.PI / 2).translate(...at(f, k.h, k.y, lift)) }
  const blk = (f: 'A' | 'B', k: { h: number; y: number; w: number; b: number }, t: number, r = 0.004) => side(rz((f === 'A' ? k.h : -k.h) - k.w / 2, (f === 'A' ? k.h : -k.h) + k.w / 2, k.y - k.b / 2, k.y + k.b / 2, r), f === 'A' ? -0.021 - t : 0.001, f === 'A' ? -0.021 : 0.001 + t, Math.min(0.0025, t * 0.2), 3)
  {
    const body: THREE.BufferGeometry[] = [], tops: THREE.BufferGeometry[] = [], cans: THREE.BufferGeometry[] = [], chokes: THREE.BufferGeometry[] = [], conn: THREE.BufferGeometry[] = [], fpc: THREE.BufferGeometry[] = [], metal: THREE.BufferGeometry[] = [], poly: Inst[] = [], lead: Inst[] = [], gold: Inst[] = [], sg = f === 'A' ? -1 : 1
    for (const k of comps) {
      const t = k.t ?? 0.018
      if (k.k === 'qfn' || k.k === 'qfp' || k.k === 'bga' || k.k === 'fet') { body.push(blk(f, k, t)); if (k.l) tops.push(face(f, { ...k, w: k.w - 0.008, b: k.b - 0.008 }, t + 0.0016, label(k.l, false))) }
      if (k.k === 'qfp') { const n = Math.round(k.w / 0.0125) - 1; for (let i = 0; i < n; i++) for (const e of [-1, 1]) { const o = (i - (n - 1) / 2) * 0.0125; lead.push({ p: at(f, k.h + o, k.y + e * (k.b / 2 + 0.01), 0.006), s: [1, 3.2, 1] }, { p: at(f, k.h + e * (k.w / 2 + 0.01), k.y + o, 0.006), s: [1, 1, 3.2] }) } }
      if (k.k === 'can') { cans.push(blk(f, k, t, 0.012)); tops.push(face(f, { ...k, w: k.w * 0.8, b: k.b * 0.7 }, t + 0.0016, label(k.l, true))) }
      if (k.k === 'choke') { chokes.push(blk(f, k, t, 0.01)) }
      if (k.k === 'xtal') metal.push(blk(f, k, 0.012, 0.012))
      if (k.k === 'poly') poly.push({ p: at(f, k.h, k.y, t / 2), s: [k.w / 0.075, t / 0.06, k.w / 0.075], r: [0, 0, sg < 0 ? Math.PI / 2 : -Math.PI / 2] })
      if (k.k === 'coin') { metal.push(new THREE.CylinderGeometry(0.1, 0.1, 0.026, 48).rotateZ(Math.PI / 2).translate(...at(f, k.h, k.y, 0.02))); conn.push(new THREE.TorusGeometry(0.108, 0.009, 8, 40, 4.4).rotateY(Math.PI / 2).translate(...at(f, k.h, k.y, 0.012))) }
      if (k.k === 'conn') { const z = f === 'A' ? k.h : -k.h, o = rz(z - k.w / 2, z + k.w / 2, k.y - k.b / 2, k.y + k.b / 2, 0.006); o.holes.push(rz(z - k.w / 2 + 0.012, z + k.w / 2 - 0.012, k.y - k.b / 2 + 0.012, k.y + k.b / 2 - 0.012, 0.004) as THREE.Path); conn.push(side(o, f === 'A' ? -0.02 - t : 0, f === 'A' ? -0.02 : t, 0.002), blk(f, { ...k, w: k.w - 0.02, b: k.b - 0.02 }, 0.008)); const n = Math.round(Math.max(k.w, k.b) / 0.03) - 1; for (let i = 0; i < n; i++) { const o2 = (i - (n - 1) / 2) * 0.03; gold.push({ p: at(f, k.w > k.b ? k.h + o2 : k.h, k.w > k.b ? k.y : k.y + o2, t * 0.42), s: [t * 0.8 / 0.01, 1, 1] }) } }
      if (k.k === 'fpc') { fpc.push(blk(f, k, t, 0.003)); const n = Math.round(Math.max(k.w, k.b) / 0.0125) - 2; for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * 0.0125; gold.push({ p: at(f, k.w > k.b ? k.h + o : k.h, k.w > k.b ? k.y : k.y + o, t + 0.0008), s: [0.2, k.w > k.b ? 3 : 0.6, k.w > k.b ? 0.6 : 3] }) } }
    }
    const add = (g: THREE.BufferGeometry[], m: THREE.Material, cast = true) => { if (g.length) out.add(merge(g), m, { cast }) }
    add(body, epoxy); add(cans, sheet); add(chokes, std({ color: '#3f4245', roughness: 0.62, metalness: 0.3 })); add(conn, nylon); add(fpc, std({ color: '#26282b', roughness: 0.5 })); add(metal, tin); tops.forEach((g) => { g.userData.top = 1 })
    if (tops.length) out.add(merge(tops), std({ map: T.once(key, () => T.tex(ac, true)), roughness: 0.62, metalness: 0.05 }), { cast: false })
    out.many(box(0.006, 0.0065, 0.0065), tin, lead); out.many(box(0.01, 0.01, 0.01), M.gold, gold)
    if (poly.length) { out.many(new THREE.CylinderGeometry(0.034, 0.034, 0.056, 28).translate(0, 0.002, 0), M.alu, poly, true); out.many(slab({ w: 0.078, d: 0.078, r: 0.012, y0: -0.03, y1: -0.018 }), M.black, poly); out.many(new THREE.CircleGeometry(0.031, 28, 0, Math.PI * 0.72).rotateX(-Math.PI / 2).translate(0, 0.0306, 0), std({ color: '#35356b', roughness: 0.4 }), poly) }
    const ps = passives(arr).map((p): Inst => ({ p: at(f, p.h, p.y, 0.0055), r: p.v ? [0, 0, 0] : [Math.PI / 2, 0, 0] })); out.many(box(0.0095, 0.0115, 0.0092), mlcc, ps); out.many(merge([box(0.0099, 0.0042, 0.0096, 0, 0.0072, 0), box(0.0099, 0.0042, 0.0096, 0, -0.0072, 0)]), tin, ps)
    T.once(key, () => T.tex(ac, true)).needsUpdate = true
  }
}
/** 平面板面（带 0–1 贴图坐标），朝 −x（A）或 +x（B） */
export function boardFace(o: THREE.Shape, spec: BoardSpec, f: 'A' | 'B') {
  const g = new THREE.ShapeGeometry(o, 14), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) - spec.x0) / spec.w, (uv.getY(i) - spec.y0) / spec.h)
  return g.rotateY(f === 'A' ? -Math.PI / 2 : Math.PI / 2).translate(f === 'A' ? -0.02 : 0, 0, 0)
}
export const boardMat = (key: string, spec: () => BoardSpec) => { const t = T.once(key, () => boardTex(spec())); return std({ map: t.map, normalMap: t.normal, normalScale: new THREE.Vector2(0.7, 0.7), roughnessMap: t.orm, metalnessMap: t.orm, metalness: 1, roughness: 1 }) }
