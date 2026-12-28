import { launch, URL_, M, ready } from './lib.mjs'
const { browser, page, errors } = await launch()
const t0 = Date.now()
await page.goto(URL_)
await ready(page)
console.log('ready ms', Date.now() - t0)
const times = (process.argv[2] || '1.5,3,5.6,8,12,19,24,27.5,29.4,31.3,33,36.5,40,42.9').split(',')
await M(page, { introPlaying: false })
for (const t of times) { await M(page, { introT: +t }); await page.waitForTimeout(450); await page.screenshot({ path: `tests/shots/t${t}.jpg`, type: 'jpeg', quality: 80 }) }
console.log(errors.slice(0, 8).join('\n---\n') || 'no errors')
console.log(await page.evaluate(() => { const g = window.__macverse3d.gl, e = g.getContext().getExtension('WEBGL_debug_renderer_info'); return g.getContext().getParameter(e.UNMASKED_RENDERER_WEBGL) }))
await browser.close()
