// 各画质档位帧率（3D 展示，自动环绕）。
import { launch, URL_, M, ready } from './lib.mjs'
const { browser, page } = await launch({ w: 1920, h: 1080 })
await page.goto(URL_); await ready(page); await M(page, { introT: 43 }); await page.waitForTimeout(1000); await M(page, { autoRotate: true })
const fps = () => page.evaluate(() => new Promise((r) => { const a = []; let l = performance.now(); const t = l; const k = () => { const n = performance.now(); a.push(n - l); l = n; n - t < 2000 ? requestAnimationFrame(k) : (a.sort((x, y) => x - y), r([Math.round(a.length / 2), +a[Math.floor(a.length * 0.99)].toFixed(1)])) }; k() }))
for (const [n, l] of ['极致', '高', '中', '低'].map((x) => [x])) { if (!(await page.locator('.hpop').count())) await page.locator('.hb.text').first().click(); await page.locator('.hpop button', { hasText: n }).first().click(); await page.waitForTimeout(1300); const [f, p] = await fps(); const s = await page.evaluate(() => { const i = window.__macverse3d.gl; return [i.domElement.width, i.domElement.height] }); console.log(n, f, 'FPS，99% 帧耗时', p, 'ms，画布', s.join('×')) }
await browser.close()
