// 预计算几何的紧凑存储：位置与法线用 16 位整数，索引按需 16 / 32 位。
import * as THREE from 'three'

type Tree = { [k: string]: THREE.BufferGeometry | Tree | number | null }
interface Item { path: string; n: number; i: number; w: number; s: number; uv: boolean; skin?: boolean }
/** meta：随几何一起保存的任意 JSON（例如骨骼绑定矩阵），解包后位于 $meta */
export function pack(t: Tree, meta?: unknown) {
  const items: Item[] = [], body: Uint8Array[] = [], num: Record<string, number> = {}
  const walk = (o: Tree, pre: string) => { for (const [k, v] of Object.entries(o)) { if (v == null) continue; if (typeof v === 'number') { num[pre + k] = v; continue } if (!(v as THREE.BufferGeometry).isBufferGeometry) { walk(v as Tree, pre + k + '.'); continue }
    const g = v as THREE.BufferGeometry, p = g.attributes.position.array as Float32Array, N = g.attributes.normal.array as Float32Array, n = p.length / 3, ix = g.index!.array; let s = 0; for (const x of p) s = Math.max(s, Math.abs(x)); const q = new Int16Array(n * 6); for (let i = 0; i < n * 3; i++) { q[i] = Math.round((p[i] / s) * 32767); q[n * 3 + i] = Math.round(N[i] * 32767) }
    const w = n > 65535 ? 4 : 2, I = w === 4 ? Uint32Array.from(ix) : Uint16Array.from(ix); items.push({ path: pre + k, n, i: I.length, w, s, uv: true, skin: !!g.attributes.skinIndex || undefined }); const add = (a: ArrayBufferView) => { const b = new Uint8Array(Math.ceil(a.byteLength / 4) * 4); b.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)); body.push(b) }; add(q); add(I); if (g.attributes.skinIndex) { add(Uint8Array.from(g.attributes.skinIndex.array)); const W = g.attributes.skinWeight.array, u = new Uint8Array(W.length); for (let i = 0; i < u.length; i++) u[i] = Math.round(W[i] * 255); add(u) } } }
  walk(t, ''); let head = JSON.stringify({ items, num, meta }); while (new TextEncoder().encode(head).length % 4) head += ' '
  const h = new TextEncoder().encode(head), out = new Uint8Array(4 + h.length + body.reduce((a, b) => a + b.length, 0)); new DataView(out.buffer).setUint32(0, h.length, true); out.set(h, 4); let at = 4 + h.length; for (const b of body) { out.set(b, at); at += b.length } return out
}
export function unpack(b: ArrayBuffer): Tree {
  const n = new DataView(b).getUint32(0, true), { items, num, meta } = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))) as { items: Item[]; num: Record<string, number>; meta?: unknown }, out: Tree = {}; let at = 4 + n; if (meta) (out as any).$meta = meta
  const put = (path: string, v: THREE.BufferGeometry | number) => { const k = path.split('.'); let o = out; while (k.length > 1) o = (o[k.shift()!] ??= {}) as Tree; o[k[0]] = v }
  for (const t of items) { const q = new Int16Array(b, at, t.n * 6), p = new Float32Array(t.n * 3), N = new Float32Array(t.n * 3), uv = new Float32Array(t.n * 2); for (let i = 0; i < t.n * 3; i++) { p[i] = (q[i] / 32767) * t.s; N[i] = q[t.n * 3 + i] / 32767 } for (let i = 0; i < t.n; i++) { uv[i * 2] = p[i * 3]; uv[i * 2 + 1] = p[i * 3 + 2] } at += Math.ceil((t.n * 12) / 4) * 4
    const I = t.w === 4 ? new Uint32Array(b.slice(at, at + t.i * 4)) : new Uint16Array(b.slice(at, at + t.i * 2)); at += Math.ceil((t.i * t.w) / 4) * 4; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(I, 1)); if (t.skin) { g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(b.slice(at, at + t.n * 4)), 4)); at += t.n * 4; g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(b.slice(at, at + t.n * 4)), 4, true)); at += t.n * 4 } put(t.path, g) }
  for (const [k, v] of Object.entries(num)) put(k, v); return out
}
