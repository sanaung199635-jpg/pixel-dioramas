// Q1K3 的地图/模型打包器：按上游 pack_map.c、pack_model.php（MIT © Dominic Szablewski）的格式用 Node 重写，
// 免去 gcc / PHP 依赖。输出 build/l（地图容器）与 build/m（模型容器）。
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sub = (a, b) => a.map((v, i) => v - b[i])
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l) }

function parse(txt) {
  const ents = []
  let ent = null, brush = null
  for (let line of txt.split(/\r?\n/)) {
    line = line.trim()
    if (!line || line.startsWith('//')) continue
    if (line === '{') { if (!ent) ents.push((ent = { kv: {}, brushes: [] })); else ent.brushes.push((brush = [])) } else if (line === '}') { if (brush) brush = null; else ent = null } else if (line[0] === '"') { const m = /^"([^"]*)"\s+"([^"]*)"/.exec(line); ent.kv[m[1]] = m[2] } else {
      const m = [...line.matchAll(/\(\s*(\S+)\s+(\S+)\s+(\S+)\s*\)/g)].map((x) => [+x[1], +x[2], +x[3]])
      brush.push({ p: m, tex: line.split(')').pop().trim().split(/\s+/)[0] })
    }
  }
  return ents
}
function bounds(planes, flip) {
  const ps = planes.map(({ p }) => { let n = norm(cross(sub(p[2], p[0]), sub(p[1], p[0]))); if (flip) n = n.map((v) => -v); return { n, d: dot(n, p[1]) } })
  const lo = [1 / 0, 1 / 0, 1 / 0], hi = [-1 / 0, -1 / 0, -1 / 0]
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) for (let k = j + 1; k < ps.length; k++) {
    const a = ps[i], b = ps[j], c = ps[k], den = dot(cross(a.n, b.n), c.n)
    if (Math.abs(den) < 1e-3) continue
    const x = cross(b.n, c.n), y = cross(c.n, a.n), z = cross(a.n, b.n)
    const v = [0, 1, 2].map((q) => (x[q] * a.d + y[q] * b.d + z[q] * c.d) / den)
    if (ps.some((p) => dot(p.n, v) - p.d > 1e-3)) continue
    for (let q = 0; q < 3; q++) { const r = Math.round(v[q]); lo[q] = Math.min(lo[q], r); hi[q] = Math.max(hi[q], r) }
  }
  return lo[0] === 1 / 0 ? null : { lo, hi }
}
const TYPES = ['info_player_start', 'enemy_grunt', 'enemy_enforcer', 'enemy_ogre', 'enemy_zombie', 'enemy_hound', 'pickup_nailgun', 'pickup_grenadelauncher', 'pickup_health', 'pickup_nails', 'pickup_grenades', 'barrel', 'light', 'trigger_levelchange', 'door', 'pickup_key', 'torch']
const int = (s) => parseInt(s, 10) || 0

export function packMap(txt) {
  const ents = parse(txt)
  const blocks = []
  let skipped = 0
  for (const b of ents.find((e) => e.kv.classname === 'worldspawn').brushes) {
    const r = bounds(b, false) || bounds(b, true)
    if (!r) { skipped++; continue }
    const s = sub(r.hi, r.lo)
    if (r.lo.some((v) => v < 0) || s[0] < 32 || s[1] < 32 || s[2] < 16 || r.lo[0] >= 8192 || r.lo[1] >= 8192 || r.lo[2] >= 4096) { skipped++; continue }
    blocks.push({ x: Math.round(r.lo[0] / 32), y: Math.round(r.lo[2] / 16), z: Math.round(r.lo[1] / 32), sx: Math.round(s[0] / 32), sy: Math.round(s[2] / 16), sz: Math.round(s[1] / 32), tex: int(b[0].tex) })
  }
  blocks.sort((a, b) => a.tex - b.tex || a.sx - b.sx)
  const body = []
  let t = 255
  for (const b of blocks) { if (b.tex !== t) { t = b.tex; body.push(255, t) } body.push(b.x, b.y, b.z, b.sx, b.sy, b.sz) }
  const es = []
  for (const { kv } of ents) {
    const type = TYPES.indexOf(kv.classname)
    if (type < 0) continue
    const o = (kv.origin || '0 0 0').split(/\s+/).map(Number)
    let d1 = 0, d2 = 0
    if (type >= 1 && type <= 5) d1 = int(kv.patrol)
    else if (type === 12) { d1 = int(kv.light); const [r, g, b] = (kv.color || '255 255 255').split(/\s+/).map(int); d2 = (r >> 5) | ((g >> 5) << 3) | ((b >> 6) << 6) } else if (type === 14) { d1 = int(kv.texture); d2 = int(kv.dir) }
    es.push([type, Math.trunc(o[0] / 32), Math.trunc(o[2] / 16), Math.trunc(o[1] / 32), d1 & 255, d2 & 255])
  }
  es.sort((a, b) => a[0] - b[0])
  return { bytes: Buffer.from([body.length & 255, body.length >> 8, ...body, es.length & 255, es.length >> 8, ...es.flat()]), blocks: blocks.length, entities: es.length, skipped }
}
export function packModel(files) {
  const verts = [], idx = []
  files.forEach((f, i) => {
    for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
      let m
      if ((m = /^v (\S+) (\S+) (\S+)/.exec(line))) verts.push([+m[1], +m[2], +m[3]])
      else if (i === 0 && (m = /^f (\d+)\S* (\d+)\S* (\d+)/.exec(line))) idx.push([m[1] - 1, m[2] - 1, m[3] - 1])
    }
  })
  const max = Math.max(...verts.flat().map(Math.abs))
  const phpRound = (v) => Math.sign(v) * Math.round(Math.abs(v))
  const out = [files.length, verts.length / files.length, idx.length]
  for (const v of verts) for (const c of v) out.push(phpRound((c / max) * 15) + 15)
  let last = 0
  for (const [a, b, c] of idx) { if (a - last > 3) throw new Error('index increment'); out.push((a - last) & 255, b, c); last = a }
  return Buffer.from(out)
}
export function packAll(dir) {
  const maps = ['m1', 'm2'].map((m) => packMap(readFileSync(join(dir, 'assets/maps', m + '.map'), 'utf8')))
  const M = (...n) => packModel(n.map((f) => join(dir, 'assets/models', f + '.obj')))
  const models = [M('boulder'), M('unit_idle', 'unit_run_1', 'unit_run_2', 'unit_run_3', 'unit_run_4', 'unit_fire'), M('grenade'), M('q'), M('hound_run_1', 'hound_run_2'), M('box'), M('nailgun'), M('torch_1', 'torch_2', 'torch_3')]
  return { l: Buffer.concat(maps.map((m) => m.bytes)), m: Buffer.concat(models), info: maps.map(({ blocks, entities, skipped }) => ({ blocks, entities, skipped })) }
}
