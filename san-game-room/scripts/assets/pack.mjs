// 把 glTF 模型里需要的几何体打包成紧凑的二进制（public/models/*.bin）。用法：node scripts/assets/pack.mjs <缓存目录>
// 格式：u32 头长度 + JSON 头 + 各块数据。坐标量化为 u16（相对包围盒），法线 i8，UV u16（可超出 0..1，按 uv0/uv1 还原）。
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
const dir = process.argv[2], OUT = join(fileURLToPath(import.meta.url), '../../../public/models'); mkdirSync(OUT, { recursive: true })
const T = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }
/** 取出模型里指定网格的原始数组 */
function read(folder, bin) {
  const g = JSON.parse(readFileSync(join(folder, 'model.gltf'), 'utf8')), b = readFileSync(join(folder, bin)), buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.length)
  const acc = (i) => { const a = g.accessors[i], v = g.bufferViews[a.bufferView], n = N[a.type], C = T[a.componentType]; if (v.byteStride && v.byteStride !== n * C.BYTES_PER_ELEMENT) throw new Error('不支持交错数据'); return new C(buf, (v.byteOffset ?? 0) + (a.byteOffset ?? 0), a.count * n) }
  return (name) => { const node = g.nodes.find((x) => x.name === name), p = g.meshes[node.mesh].primitives[0], t = node.translation ?? [0, 0, 0]; return { pos: acc(p.attributes.POSITION), nor: acc(p.attributes.NORMAL), uv: acc(p.attributes.TEXCOORD_0), idx: acc(p.indices), t } }
}
function pack(file, parts, k) {
  const chunks = [], head = []; let off = 0; const put = (a) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), o = off, pad = (4 - (b.length % 4)) % 4; chunks.push(b, Buffer.alloc(pad)); off += b.length + pad; return o }
  for (const [name, m] of Object.entries(parts)) {
    const n = m.pos.length / 3, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], u0 = [1e9, 1e9], u1 = [-1e9, -1e9]
    for (let i = 0; i < n; i++) { for (let a = 0; a < 3; a++) { const v = m.pos[i * 3 + a] * k; lo[a] = Math.min(lo[a], v); hi[a] = Math.max(hi[a], v) } for (let a = 0; a < 2; a++) { const v = a ? 1 - m.uv[i * 2 + 1] : m.uv[i * 2]; u0[a] = Math.min(u0[a], v); u1[a] = Math.max(u1[a], v) } }
    const P = new Uint16Array(n * 3), Q = new Int8Array(n * 4), U = new Uint16Array(n * 2)
    for (let i = 0; i < n; i++) { for (let a = 0; a < 3; a++) { P[i * 3 + a] = Math.round(((m.pos[i * 3 + a] * k - lo[a]) / (hi[a] - lo[a])) * 65535); Q[i * 4 + a] = Math.round(m.nor[i * 3 + a] * 127) } for (let a = 0; a < 2; a++) { const v = a ? 1 - m.uv[i * 2 + 1] : m.uv[i * 2]; U[i * 2 + a] = Math.round(((v - u0[a]) / (u1[a] - u0[a])) * 65535) } }
    const I = n > 65535 ? Uint32Array.from(m.idx) : Uint16Array.from(m.idx)
    head.push({ name, n, tri: I.length / 3, lo, hi, u0, u1, pos: put(P), nor: put(Q), uv: put(U), idx: put(I), wide: n > 65535 })
  }
  let j = Buffer.from(JSON.stringify(head)); j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 32)]); const len = Buffer.alloc(4); len.writeUInt32LE(j.length)
  const out = Buffer.concat([len, j, ...chunks]); writeFileSync(join(OUT, file), out); console.log('✓', file, (out.length / 1024).toFixed(0) + 'KB', head.map((h) => `${h.name}: ${h.n}点 ${h.tri}面 高${(h.hi[1] - h.lo[1]).toFixed(2)}`).join('；'))
}
const plant = read(join(dir, 'model/plant'), 'pachira_aquatica_01.bin'), vase = read(join(dir, 'model/vase'), 'ceramic_vase_01.bin')
pack('plant.bin', { bark: plant('pachira_aquatica_01_bark_d'), leaf: plant('pachira_aquatica_01_leaves_d'), barkS: plant('pachira_aquatica_01_bark_b'), leafS: plant('pachira_aquatica_01_leaves_b') }, 10)
pack('vase.bin', { vase: vase('ceramic_vase_01') }, 10)
