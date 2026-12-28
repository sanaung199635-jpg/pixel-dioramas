// 重新计算间接光：npm run bake [房间…]   例如 npm run bake -- bangkok；npm run bake -- models 重新预计算手柄等模型几何
// 电脑正在运行游戏时加上 REST=1.5：每算一小段就休息 1.5 倍的时间，不抢显卡。
// 改动房间里的家具、灯位或材质颜色之后需要运行。会自动启动一个临时的 vite 服务，用显卡做路径追踪，结果写入 public/gi/。
import { gzipSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createServer } from 'vite'
import { ROOT, launch } from '../tests/lib.mjs'
const list = process.argv.slice(2).filter((x) => !x.startsWith('-')), envs = list.length ? list : ['models', 'bangkok', 'white', 'cyber', 'wood'], spp = process.env.SPP || '1024', pspp = process.env.PSPP || '768'
const srv = await createServer({ root: ROOT, server: { port: 5196, strictPort: true, hmr: false }, logLevel: 'error' }); await srv.listen(); for (const d of ['gi', 'models']) mkdirSync(join(ROOT, 'public', d), { recursive: true })
const b = await launch()
try {
  for (const e of envs) {
    const p = await (await b.newContext()).newPage(); let bad = ''; p.on('pageerror', (x) => { bad = x.message }); p.on('console', (m) => { const t = m.text(); if (process.env.V || m.type() === 'error' || !/^ {2}/.test(t)) console.log(t.slice(0, 1500)); if (/Shader Error|VALIDATE_STATUS false/.test(t)) bad = '着色器编译失败' })
    if (e === 'models') { await p.goto('http://localhost:5196/dev/models.html'); await p.waitForFunction(() => window.done, null, { timeout: 90000 }); const note = await p.evaluate(() => window.note); if (note) console.log(note); for (const n of await p.evaluate(() => window.names)) { const raw = Buffer.from(await p.evaluate((k) => window.get(k), n), 'base64'), z = gzipSync(raw, { level: 9 }); writeFileSync(join(ROOT, 'public/models', n + '.bin'), z); console.log(`✓ 模型 ${n}  ${(raw.length / 1e6).toFixed(1)}MB → ${(z.length / 1e6).toFixed(1)}MB`) } await p.close(); continue }
    await p.goto(`http://localhost:5196/dev/bake.html?env=${e}&spp=${spp}&pspp=${pspp}&rest=${process.env.REST || 0}${process.env.V ? "&v" : ""}`); const t = Date.now()
    while (!(await p.evaluate(() => window.done ?? null))) { if (bad) throw new Error(bad); if (Date.now() - t > 9e5) throw new Error('烘焙超时'); await new Promise((r) => setTimeout(r, 400)) }
    const d = await p.evaluate(() => window.done), parts = []; for (let i = 0; i < d.chunks; i++) parts.push(Buffer.from(await p.evaluate((k) => window.chunk(k), i), 'base64'))
    const raw = Buffer.concat(parts); if (raw.length !== d.size) throw new Error(`数据不完整 ${raw.length}/${d.size}`)
    const z = gzipSync(raw, { level: 9 }); writeFileSync(join(ROOT, 'public/gi', e + '.gi'), z); console.log(`✓ ${e}  ${(raw.length / 1e6).toFixed(1)}MB → ${(z.length / 1e6).toFixed(1)}MB  用时 ${((Date.now() - t) / 1000).toFixed(0)} 秒`); await p.close()
  }
} finally { await b.close(); await srv.close() }
