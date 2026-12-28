// 下载素材原始文件到缓存目录：node scripts/assets/fetch.mjs <缓存目录>。只访问 polyhaven.com 与 ambientcg.com。
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { FACADE, MODEL, TEX } from './list.mjs'
const OUT = process.argv[2], UA = { headers: { 'User-Agent': 'asset-fetch/1.0' } }; if (!OUT) throw new Error('请指定缓存目录')
const HOSTS = /^https:\/\/(api\.polyhaven\.com|dl\.polyhaven\.org|ambientcg\.com|[\w-]+\.struffelproductions\.com)\//
const get = async (url, file) => { if (!HOSTS.test(url)) throw new Error('不允许的地址 ' + url); if (existsSync(file) && statSync(file).size) return 0; const r = await fetch(url, UA); if (!r.ok || !HOSTS.test(r.url)) throw new Error(r.status + ' ' + url); const b = Buffer.from(await r.arrayBuffer()); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, b); return b.length }
const files = async (id) => (await fetch('https://api.polyhaven.com/files/' + id, UA)).json()
const jobs = []
for (const [k, t] of Object.entries(TEX)) jobs.push([k, async () => {
  const d = join(OUT, 'tex', k); if (t.src === 'acg') return get(`https://ambientcg.com/get?file=${t.id}_${t.res}-JPG.zip`, join(d, 'a.zip'))
  const f = await files(t.id); let n = 0; for (const [name, key] of [['color', ['Diffuse', 'Color']], ['normal', ['nor_gl']], ['arm', ['arm', 'ARM']], ['rough', ['Rough']], ['ao', ['AO']]]) { const m = key.map((x) => f[x]).find(Boolean); if (!m) { console.log('  缺', k, name, Object.keys(f).join(',')); continue } const e = m[t.res] ?? m['1k']; n += await get((e.jpg ?? e.png).url, join(d, name + (e.jpg ? '.jpg' : '.png'))) } return n
}])
for (const f of FACADE) jobs.push([f, () => get(`https://ambientcg.com/get?file=${f}_1K-JPG.zip`, join(OUT, 'facade', f, 'a.zip'))])
for (const [k, m] of Object.entries(MODEL)) jobs.push([k, async () => { const g = (await files(m.id)).gltf[m.res].gltf; let n = await get(g.url, join(OUT, 'model', k, 'model.gltf')); for (const [p, x] of Object.entries(g.include)) { if (p.includes('..')) throw new Error('路径异常 ' + p); n += await get(x.url, join(OUT, 'model', k, p)) } return n }])
let i = 0, tot = 0; await Promise.all(Array.from({ length: 6 }, async () => { while (i < jobs.length) { const [k, f] = jobs[i++]; try { const n = await f(); tot += n; console.log('✓', k, (n / 1e6).toFixed(1) + 'MB') } catch (e) { console.log('✗', k, e.message); process.exitCode = 1 } } })); console.log('合计', (tot / 1e6).toFixed(0) + 'MB')
