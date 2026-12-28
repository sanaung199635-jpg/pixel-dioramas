// 生成拆解列表里的零件缩略图：先启动 5190 开发服务，再运行 node scripts/thumbs.mjs [console pad tv]
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { launch } from '../tests/lib.mjs'
const out = join(dirname(fileURLToPath(import.meta.url)), '../public/thumbs'), kinds = process.argv.slice(2).length ? process.argv.slice(2) : ['console', 'pad', 'tv']; mkdirSync(out, { recursive: true })
const b = await launch()
await Promise.all(kinds.map(async (k) => {
  const p = await b.newPage({ viewport: { width: 720, height: 516 } }); p.on('pageerror', (e) => console.log('错误', k, e.message))
  await p.goto(`${process.env.SGR_URL || 'http://localhost:5190/'}dev/viewer.html?thumb=1&st=gray&m=${k}`); await p.waitForFunction(() => window.done, null, { timeout: 50000 })
  const r = await p.evaluate(() => window.done); for (const [id, u] of Object.entries(r)) writeFileSync(join(out, `${k}-${id}.webp`), Buffer.from(u.split(',')[1], 'base64')); console.log(k, Object.keys(r).length, '张'); await p.close()
}))
await b.close()
