// 内存与帧率：各状态停留数秒，记录 JS 堆、显存对象数量。
import { launch, URL_, M, O, ready } from './lib.mjs'
const { browser, page, ctx } = await launch()
page.on('crash', () => console.log('CRASH'))
const cdp = await ctx.newCDPSession(page); await cdp.send('Performance.enable')
await page.goto(URL_); await ready(page); await M(page, { introT: 43 }); await page.waitForTimeout(500)
const rep = async (n) => { await cdp.send('HeapProfiler.collectGarbage'); const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value])); const g = await page.evaluate(() => { const i = window.__macverse3d.gl.info; return [i.memory.geometries, i.memory.textures, i.programs.length, document.querySelectorAll('*').length] }); const f = await page.evaluate(() => new Promise((r) => { let n = 0; const t = performance.now(); const k = () => { n++; performance.now() - t < 1000 ? requestAnimationFrame(k) : r(n) }; k() })); console.log(n.padEnd(22), 'heap', (m.JSHeapUsedSize / 1e6).toFixed(1), 'MB  geo/tex/prog/dom', g.join('/'), 'fps', f, 'listeners', m.JSEventListeners) }
await rep('3d login')
await M(page, { intro: false, introPower: null, power: 'desktop' }); await O(page, (s) => { s.set({ welcomed: true }); s.open('calculator'); s.open('clock') })
for (let i = 0; i < 4; i++) { await page.waitForTimeout(4000); await rep('3d desktop ' + (i + 1) * 5 + 's') }
await M(page, { mode: 'operate' }); await page.waitForTimeout(2500)
for (let i = 0; i < 2; i++) { await page.waitForTimeout(3000); await rep('operate ' + i) }
await M(page, { mode: 'showcase' }); await page.waitForTimeout(2000)
for (const e of ['white', 'desk', 'night', 'black', 'white', 'desk', 'night', 'black']) { await M(page, { env: e }); await page.waitForTimeout(500) } await rep('8 env switches')
await browser.close()
