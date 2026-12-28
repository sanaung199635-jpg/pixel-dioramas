// 补充核对：按键映射、音量、输入延迟、暂停菜单默认焦点、续玩存档、画质档外观。
// 用法：node tests/extra.mjs [input|look]
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, boot, launch, open, sleep, toTier } from './lib.mjs'
const what = process.argv[2] || 'input', b = await launch(), out = [], ck = (n, v, x) => { out.push({ n, ok: !!v, x }); console.log((v ? '  ✓ ' : '  ✗ ') + n + (x === undefined ? '' : ' ' + JSON.stringify(x))) }
const running = (o) => o.until(() => __sgr.room().session?.phase === 'running' && __sgr.room().session.status !== 'loading', null, 25000)
if (what === 'input') {
  const o = await open(b, { view: 'full' }); await o.until(() => __sgr.rig.ready, null, 60000); await boot(o)
  const ev = (c) => o.st((x) => __sgr.host.eval(x), c), click = (f) => o.p.locator(`[data-f="${f}"]`).click({ timeout: 8000 })
  // 映射
  await o.st(() => __sgr.setRoom({ screen: 'pads', stack: ['home'] })); await o.until(() => document.querySelector('.padsv')); await o.shot('ui-pads')
  await o.p.locator('.padsv [data-f]', { hasText: '映射' }).first().click(); await o.until(() => document.querySelector('.mapgrid')); await o.shot('ui-map')
  await click('mp-a'); await sleep(420); ck('映射：进入等待按键', await o.st(() => !!document.querySelector('.mp.wait'))); await o.key('KeyM'); await sleep(200)
  ck('映射：✕ 改为 M 键', (await o.st(() => document.querySelector('[data-f="mp-a"]').textContent)).includes('M'))
  await o.p.keyboard.down('KeyM'); await sleep(40); const on = await o.st(() => __sgr.hub.pads[0].b[0]); await o.p.keyboard.up('KeyM'); ck('映射：新按键生效', on === 1); await sleep(400); if (await o.st(() => !!document.querySelector('.mp.wait'))) await o.key('Escape')
  await o.st(() => __sgr.hub.cancel?.()); await sleep(150); await click('mp-reset'); await o.p.keyboard.down('Space'); await sleep(40); ck('映射：恢复默认', (await o.st(() => __sgr.hub.pads[0].b[0])) === 1); await o.p.keyboard.up('Space'); await sleep(200)
  await o.st(() => __sgr.setRoom({ screen: 'home', stack: [] })); await sleep(300)
  // 输入延迟：真实键盘事件 → 游戏内手柄状态（含跨 iframe 往返，是上限值）
  await o.st(() => __sgr.power.play('q1k3')); await running(o); for (let i = 0; i < 8 && (await o.room()).session.status !== 'playing'; i++) { await o.key('Space'); await sleep(900) } await o.until(() => __sgr.room().session.status === 'playing'); await sleep(1500)
  const lat = await o.st(async () => { const a = []; for (let i = 0; i < 24; i++) { const v = i % 2 ? 0 : 1, t = performance.now(); dispatchEvent(new KeyboardEvent(v ? 'keydown' : 'keyup', { code: 'KeyQ', bubbles: true })); while ((await __sgr.host.eval('Room.pads[0].b[4]')) !== v && performance.now() - t < 500); a.push(performance.now() - t); await new Promise((r) => setTimeout(r, 30)) } return a.sort((x, y) => x - y) })
  ck('输入延迟（按下 → 游戏收到，毫秒）', lat[12] < 20, { 中位: +lat[12].toFixed(1), 最大: +lat.at(-1).toFixed(1) })
  const pic = () => o.st(async () => { const i = new Image(); i.src = await __sgr.host.shot(160); await i.decode(); const c = document.createElement('canvas'); c.width = 160; c.height = 90; const g = c.getContext('2d'); g.drawImage(i, 0, 0, 160, 90); return [...g.getImageData(0, 0, 160, 90).data] }), dif = (a, c) => a.reduce((s, v, i) => s + (Math.abs(v - c[i]) > 14 ? 1 : 0), 0) / a.length
  const p0 = await pic(); await o.p.keyboard.down('KeyH'); await sleep(500); await o.p.keyboard.up('KeyH'); await sleep(120); ck('量子回廊：右摇杆转向', dif(p0, await pic()) > 0.15)
  // 音量
  await o.st(() => __sgr.setRoom({ volume: 0.3 })); await sleep(200); const v1 = await ev('Room.audio ? Room.audio() : null'); ck('音量调节传入游戏', v1 && v1.volume === 0.3 && v1.gains.length && v1.gains.every((g) => Math.abs(g - 0.3) < 0.01), v1)
  ck('音频已运行', v1?.states.includes('running'), v1?.states)
  await o.key('Escape'); await o.until(() => __sgr.room().quick); await sleep(150); ck('暂停时声音停止', (await ev('Room.audio().states')).every((s) => s !== 'running')); ck('暂停菜单默认停在“继续”', await o.st(() => !!document.querySelector('[data-f="q-resume"].on')))
  await click('q-exit'); await o.until(() => !__sgr.room().session)
  // 续玩
  await o.st(() => __sgr.power.play('2048')); await running(o); await sleep(300); for (const k of ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowDown']) await o.key(k); await sleep(300); const g1 = await ev('JSON.stringify(__2048.grid.serialize())')
  await o.st(() => __sgr.power.quitGame()); await sleep(600); await o.st(() => __sgr.power.play('2048')); await running(o); await sleep(300); ck('退出后重新进入，2048 棋局仍在', (await ev('JSON.stringify(__2048.grid.serialize())')) === g1)
  await o.st(() => __sgr.power.quitGame()); await sleep(300)
  for (const [s, n] of [['library', 'ui-library'], ['settings', 'ui-settings'], ['profile', 'ui-profile'], ['home', 'ui-home']]) { await o.st((s) => __sgr.setRoom({ screen: s, stack: s === 'home' ? [] : ['home'] }), s); await sleep(700); await o.shot(n) }
  ck('无脚本错误', !o.log.errs.length, o.log.errs.slice(0, 3)); ck('无外部请求', !o.log.ext.length)
} else {
  const o = await open(b, { w: 1920, h: 1080, tier: 'low' }); await o.until(() => __sgr.rig.ready, null, 60000); await boot(o)
  for (const t of ['low', 'medium', 'high', 'cinema']) { await o.st(() => __sgr.setView('free')); const r = await toTier(o, t); await sleep(1500); await o.shot('tier-' + t); ck('画质 ' + t, r.ok, r); ck(`切到 ${t} 时画面不卡住（停顿 < 2 秒）`, r.最长停顿 < 2000, r) }
  ck('无脚本错误', !o.log.errs.length, o.log.errs.slice(0, 3))
}
mkdirSync(join(ROOT, 'tests/results'), { recursive: true }); writeFileSync(join(ROOT, 'tests/results', `extra-${what}.json`), JSON.stringify({ at: new Date().toISOString(), out }, null, 1)); await b.close(); process.exit(out.every((x) => x.ok) ? 0 : 1)
