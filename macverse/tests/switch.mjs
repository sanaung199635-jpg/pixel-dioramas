// 首次切换到每个场景时主线程最长卡顿。
import { launch, URL_, M, ready } from './lib.mjs'
const { browser, page } = await launch(); await page.addInitScript(() => { window.__l = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__l.push(Math.round(e.duration)))).observe({ type: 'longtask' }) })
await page.goto(URL_); await ready(page); await M(page, { introT: 43 }); await page.waitForTimeout(2500)
const f = async (n) => console.log(n, await page.evaluate(() => `最长卡顿 ${Math.max(0, ...window.__l.splice(0))} ms，着色器 ${window.__macverse3d.gl.info.programs.length}`))
await f('启动'); for (const e of ['white', 'desk', 'night', 'black']) { await M(page, { env: e }); await page.waitForTimeout(2500); await f(e) }
await browser.close()
