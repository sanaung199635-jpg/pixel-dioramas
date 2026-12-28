// 渲染游戏封面：npm run art [游戏…]   三维微缩场景 → 路径追踪 → public/art/<id>-{cover,wide,hero}.webp
// 环境变量：SPP 每像素采样数；KINDS=cover,wide,hero；SCALE 缩放；REST=1 每算一小段就让出显卡；OUT 输出目录
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createServer } from 'vite'
import { ROOT, launch } from '../tests/lib.mjs'
const ids = process.argv.slice(2), E = process.env, dir = E.OUT ? resolve(E.OUT) : join(ROOT, 'public/art'); mkdirSync(dir, { recursive: true })
const srv = await createServer({ root: ROOT, server: { port: 5196, strictPort: true, hmr: false }, logLevel: 'error' }); await srv.listen()
const b = await launch()
try {
  const p = await b.newPage(); let bad = ''; p.on('crash', () => { bad = '页面崩溃' }); p.on('response', (r) => { if (r.status() === 500) bad = '编译失败 ' + r.url() }); p.on('pageerror', (e) => { bad = e.stack || e.message }); p.on('console', (m) => { const t = m.text(); if (m.type() === 'error' || !/^\s/.test(t)) console.log(t.slice(0, 1200)) })
  await p.goto(`http://localhost:5196/dev/art.html?ids=${ids.join()}&kinds=${E.KINDS || 'cover,wide,hero'}&spp=${E.SPP || 600}&scale=${E.SCALE || 1}&rest=${E.REST || 0}`)
  const t = Date.now(); while (!(await p.evaluate(() => window.done))) { bad ||= (await p.evaluate(() => window.bad)) || ''; if (bad) throw new Error(bad); if (Date.now() - t > 3e6) throw new Error('渲染超时'); await new Promise((r) => setTimeout(r, 300)) }
  for (const n of await p.evaluate(() => window.names)) { const d = Buffer.from(await p.evaluate((k) => window.get(k), n), 'base64'); writeFileSync(join(dir, n + '.webp'), d); console.log(`✓ ${n}  ${(d.length / 1024).toFixed(0)} KB`) }
} finally { await b.close(); await srv.close() }
