// 快速看画面：node tests/look.mjs <前缀> 场景[:颜色[:视角]] ... ；场景可用 black white desk night tear soc iNN（开场秒数）
import { launch, URL_, M, ready } from './lib.mjs'
const [pre, ...jobs] = process.argv.slice(2)
const { browser, page, errors } = await launch({ w: 1920, h: 1080 })
await page.goto(URL_); await ready(page); await page.waitForTimeout(1200)
await M(page, { introT: 43 }); await page.waitForTimeout(1500)
for (const j of jobs) {
  const [n, color, view] = j.split(':')
  if (/^i[\d.]+$/.test(n)) { await M(page, { intro: true, introT: +n.slice(1), introPlaying: false, env: 'black', color: 'black', mode: 'showcase' }); await page.waitForTimeout(700) }
  else {
    await M(page, { intro: false, introPower: null, power: 'login', selected: null, isolated: null, ...(n === 'tear' ? { mode: 'teardown', env: 'black' } : { mode: 'showcase', env: n }), color: color || 'black' })
    if (view) await page.evaluate((v) => { const [az, el, r, x, y, z] = v.split(',').map(Number), c = window.__macverse3d.controls; c.setTarget(x, y, z); c.rotateTo(az * Math.PI / 180, (90 - el) * Math.PI / 180); c.dollyTo(r) }, view)
    await page.waitForTimeout(n === 'tear' ? 3200 : 1600)
  }
  await page.screenshot({ path: `tests/shots/${pre}_${j.replace(/[^\w.]/g, '_')}.jpg`, type: 'jpeg', quality: 92 })
}
const e = errors.filter((x) => !/THREE.Clock/.test(x)); if (e.length) console.log(e.join('\n').slice(0, 1500)); await browser.close()
