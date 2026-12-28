// 单独运行时的启动耗时：打开页面 → “跳过”可点 → 登录按钮可点；以及最长的一次卡顿。
import { launch, URL_ } from './lib.mjs'
for (let i = 0; i < 3; i++) {
  const { browser, page } = await launch()
  await page.addInitScript(() => { window.__long = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(Math.round(e.duration)))).observe({ type: 'longtask', buffered: true }) })
  const t = Date.now(); await page.goto(URL_)
  await page.getByRole('button', { name: '跳过' }).first().click(); const a = Date.now() - t
  await page.locator('.cta').click(); const b = Date.now() - t
  console.log(`第 ${i + 1} 次：跳过 ${a} ms，登录 ${b} ms，最长卡顿 ${await page.evaluate(() => Math.max(0, ...window.__long))} ms`); await browser.close()
}
