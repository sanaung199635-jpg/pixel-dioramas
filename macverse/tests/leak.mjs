// 反复打开与关闭内层电脑，检查内存是否回落。
import { launch, URL_, M, O, ready } from './lib.mjs'
const { browser, page, ctx, errors } = await launch({ w: 1280, h: 800 })
const cdp = await ctx.newCDPSession(page); await cdp.send('Performance.enable')
const heap = async () => { await cdp.send('HeapProfiler.collectGarbage'); await page.waitForTimeout(200); await cdp.send('HeapProfiler.collectGarbage'); const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value])); return +(m.JSHeapUsedSize / 1e6).toFixed(1) }
await page.goto(URL_); await ready(page); await M(page, { introT: 43 }); await page.waitForTimeout(500)
await M(page, { intro: false, introPower: null, power: 'desktop', mode: 'operate' }); await O(page, (s) => s.set({ welcomed: true })); await page.waitForTimeout(2500)
const L = [await heap()]
for (let i = 0; i < 6; i++) { await O(page, (s) => s.open('safari', { url: 'macverse.local' })); await page.waitForSelector('[data-machine="2"] canvas[data-engine]'); await page.waitForTimeout(1800); await O(page, (s) => s.quit('safari')); await page.waitForTimeout(900); L.push(await heap()) }
await M(page, { mode: 'showcase' }); await page.waitForTimeout(2000); await page.screenshot({ path: 'tests/shots/leak.jpg', type: 'jpeg' })
console.log('heap MB', L.join(' → ')); const g = L[6] - L[2]; console.log(g < 6 ? 'PASS' : 'FAIL', '第 2–6 次开关增长', g.toFixed(1), 'MB')
console.log('errors', errors.filter((e) => !/THREE.Clock/.test(e)).join('\n').slice(0, 800) || 'none')
await browser.close()
