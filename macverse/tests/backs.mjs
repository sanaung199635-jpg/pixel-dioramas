// 逐个单独查看零件，截取正面与背面（肉眼检查用）。node tests/backs.mjs [零件id,…]
import { launch, URL_, M, ready } from './lib.mjs'
import { spawn } from 'node:child_process'
const [only, shard] = [process.argv[2] ?? '', process.argv[3]]
if (shard === undefined) { await Promise.all([0, 1].map((i) => new Promise((r) => spawn(process.execPath, ['tests/backs.mjs', only, String(i)], { stdio: 'inherit' }).on('exit', r)))); process.exit() }
const { browser, page, errors } = await launch({ w: 1500, h: 800 }); await page.goto(URL_); await ready(page); await M(page, { introT: 43 }); await page.waitForTimeout(500)
await M(page, { mode: 'teardown' }); await page.waitForTimeout(2300)
const all = await page.evaluate(() => [...window.__macverse3d.model.parts.keys()]), ids = only ? only.split(',') : all
const pull = async (dy, dx = 0) => { await page.mouse.move(740, 420 - dy / 2); await page.mouse.down(); for (let i = 1; i <= 10; i++) { await page.mouse.move(740 + (dx * i) / 10, 420 - dy / 2 + (dy * i) / 10); await page.waitForTimeout(14) } await page.waitForTimeout(180); await page.mouse.up() }
for (const [i, id] of ids.entries()) { if (i % 2 !== +shard) continue
  const clip = { x: 340, y: 60, width: 800, height: 640 }, f = (k) => ({ path: `tests/shots/bk_${String(i).padStart(2, '0')}${k}.jpg`, type: 'jpeg', quality: 88, clip })
  await M(page, { selected: id, isolated: id }); await page.waitForTimeout(1250); await pull(45); await page.waitForTimeout(150); await page.screenshot(f('a')); await pull(-245); await page.waitForTimeout(150); await page.screenshot(f('b')) }
const e = errors.filter((x) => !/THREE.Clock/.test(x)); if (e.length) console.log(e.join('\n').slice(0, 800)); await browser.close()
