// 只用鼠标键盘走完整的递归流程：第 1 层 → Safari 书签 → 第 2 层 → … → 第 3 层，再逐层返回。
import { launch, URL_, ready } from './lib.mjs'
const { browser, page, errors } = await launch({ w: 1600, h: 900 }); page.setDefaultTimeout(12000)
let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'PASS' : 'FAIL', n, v ? '' : x) }
const m = (d) => page.locator(`[data-machine="${d}"]`)
const st = (d) => page.evaluate((d) => { const { machine, os } = window.__macverse.layer(d); const a = machine.getState(), b = os.getState(); return { flat: a.flat, mode: a.mode, power: a.power, lid: a.lid, wins: b.wins.map((w) => w.app), focus: window.__macverse.layers.getState().focus, notes: b.data.notes?.list?.map((n) => n.text), theme: b.settings.theme, wall: b.settings.wallpaper } }, d)
const enter = async (d) => { // 跳过开场 → 登录
  const hud = m(d).locator('.hud').first(); await hud.getByRole('button', { name: '跳过' }).click(); await page.waitForTimeout(700)
  await hud.locator('.cta').click(); await page.waitForFunction((d) => window.__macverse.layer(d).machine.getState().flat, d); await page.waitForTimeout(3900)
}
const typeNote = async (d, text) => { const dock = page.locator(`.os[data-depth="${d}"]`).locator('[data-dock="notes"]').first(); await dock.click(); await page.waitForTimeout(500); await page.locator(`.os[data-depth="${d}"] .win[data-app="notes"]`).first().getByRole('button', { name: '新建备忘录' }).click(); await page.waitForTimeout(200); await page.keyboard.type(text); await page.waitForTimeout(500) }
const dive = async (d) => { await page.locator(`.os[data-depth="${d}"] [data-dock="safari"]`).first().click(); const w = page.locator(`.os[data-depth="${d}"] .win[data-app="safari"]`).first(); await w.locator('.sf-hero').click(); await page.waitForSelector(`[data-machine="${d + 1}"] canvas[data-engine]`); await page.waitForTimeout(1500) }
await page.goto(URL_); await ready(page)
await enter(1); await typeNote(1, 'layer one'); await dive(1)
const a = await page.screenshot(); await page.waitForTimeout(500); ok('第 2 层播放自己的开场动画', !a.equals(await page.screenshot()))
await enter(2); await typeNote(2, 'layer two'); await dive(2); await enter(3); await typeNote(3, 'layer three')
await page.screenshot({ path: 'tests/shots/deep3.jpg', type: 'jpeg', quality: 82 })
const s = [await st(1), await st(2), await st(3)]
ok('键盘输入只进入当前层', [0, 1, 2].every((i) => { const t = ['layer one', 'layer two', 'layer three']; return s[i].notes.join().includes(t[i]) && !t.some((x, k) => k !== i && s[i].notes.join().includes(x)) }), JSON.stringify(s.map((x) => x.notes)))
await page.keyboard.press('Escape'); await page.waitForTimeout(1900)
const s3 = await st(3), s2 = await st(2); ok('第 3 层按 ESC 只退出第 3 层', s3.mode === 'showcase' && s2.flat, JSON.stringify([s3, s2]))
await page.screenshot({ path: 'tests/shots/deep3d.jpg', type: 'jpeg', quality: 82 })
const fps = await page.evaluate(() => new Promise((r) => { let n = 0; const t = performance.now(); const k = () => { n++; performance.now() - t < 1500 ? requestAnimationFrame(k) : r(Math.round(n / 1.5)) }; k() })); ok(`三层嵌套时帧率 ${fps}`, fps >= 55)
await m(3).locator('.hud').first().getByRole('button', { name: /返回上一层/ }).click(); await page.waitForTimeout(700); ok('返回第 2 层', (await st(2)).focus === 2)
await page.locator(`.os[data-depth="2"] > .session > .chrome .menubar`).getByRole('button', { name: /返回第 1 层/ }).click(); await page.waitForTimeout(700); ok('返回第 1 层且窗口都还在', (await st(1)).focus === 1 && (await st(1)).wins.join() === 'notes,safari', JSON.stringify(await st(1)))
await page.screenshot({ path: 'tests/shots/deep1.jpg', type: 'jpeg', quality: 82 })
await page.waitForTimeout(1200); await page.reload(); await ready(page); await page.waitForTimeout(800)
const p1 = await st(1); ok('刷新后第 1 层数据仍在', p1.notes?.join().includes('layer one'))
const l2 = await page.evaluate(() => new Promise((r) => { indexedDB.databases().then((d) => { const o = indexedDB.open(d[0].name); o.onsuccess = () => { const db = o.result, out = []; let c = db.objectStoreNames.length; for (const s of db.objectStoreNames) { const q = db.transaction(s).objectStore(s).getAllKeys(); q.onsuccess = () => { out.push(...q.result.map(String)); --c || r(out) } } } }) })); ok('各层分开存储', ['L1:os', 'L2:os', 'L3:os'].every((k) => l2.includes(k)), l2.join())
const er = errors.filter((e) => !/THREE.Clock/.test(e)); ok('控制台无错误', !er.length, er.join('\n').slice(0, 900))
await browser.close(); process.exit(bad ? 1 : 0)
