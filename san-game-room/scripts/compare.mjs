// 同角度对照截图：node scripts/compare.mjs <输出目录名> [镜头名…]   例如 node scripts/compare.mjs 修改后
// 第二组（界面、房间、黄昏、拆解）：SET=2 node scripts/compare.mjs 审美提升后
// 画面取自正在运行的项目（SGR_URL，默认 5191）。镜头位置固定，方便与修改前逐张对比。
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, boot, launch, open, sleep } from '../tests/lib.mjs'
const [dir = '修改后', ...pick] = process.argv.slice(2), OUT = join(ROOT, 'docs/对比', dir); mkdirSync(OUT, { recursive: true })
const tier = process.env.TIER || 'cinema'
// [文件名, 视角, 相机 [x,y,z, 目标 x,y,z]，房间状态]
const V = [
  ['01-沙发第一人称', 'sofa'],
  ['02-完整全景', 'free', [22, 12.5, 23, -5, 7.4, -10]],
  ['03-主机45度', 'free', [-14.6, 6.9, -14.2, -9.6, 6.3, -21.2]],
  ['04-手柄近景', 'free', [6.9, 7.3, -17.4, 9.9, 5.4, -20.9]],
  ['05-手柄展示', 'pad', [28, 30, 7.4]],
  ['06-电视玻璃反射', 'free', [-17, 9.5, -6, 2, 9.6, -21.9], { tvOn: false }],
  ['07-木地板与家具', 'free', [-15, 4.6, 5, 3, 1.4, -8]],
  ['08-沙发织物', 'free', [-9, 7.4, 4.2, 1.5, 2.6, 13.6]],
  ['09-茶几桌面', 'free', [-6.5, 5.6, 4.6, 0.5, 3.6, -1.6]],
  ['10-曼谷夜景', 'free', [-16, 11, 6, -80, 6, -14]],
  ['11-窗边与窗帘', 'free', [2, 9, 12, -30, 8, -16]],
  ['12-灯光关闭', 'free', [22, 12.5, 23, -5, 7.4, -10], { lampLevel: 0, rgbLevel: 0 }],
  ['13-灯光开启', 'free', [22, 12.5, 23, -5, 7.4, -10], { lampLevel: 0.7, rgbLevel: 0.8 }],
  ['14-绿植', 'free', [-19, 9, -10, -26.6, 7, -19.6]],
]
// 第二组：先换房间与时段，再取景。ui = 保留界面；key = 进入主页后要按的键
const N = { env: 'bangkok', time: 'night' }, FULL = [22, 12.5, 23, -5, 7.4, -10]
const V2 = [
  ['A1-主界面', 'full', null, N], ['A2-主界面-换一款', 'full', null, N, ['ArrowRight', 'ArrowRight', 'ArrowRight']], ['A3-主界面-亮色背景', 'full', null, N, ['ArrowRight', 'ArrowRight']],
  ['B1-双手', 'sofa', null, N],
  ['C1-主机拆解', 'td', null, { ...N, teardownOf: 'console', studio: 'gray' }], ['C2-手柄拆解', 'td', null, { teardownOf: 'pad' }], ['C3-电视拆解', 'td', null, { teardownOf: 'tv' }],
  ['D1-白色展厅', 'free', FULL, { env: 'white', time: 'night' }], ['D2-电竞房', 'free', FULL, { env: 'cyber', time: 'night' }], ['D3-温馨木屋', 'free', [-20, 11, 20, 10, 7, -12], { env: 'wood', time: 'night' }], ['D4-壁炉', 'free', [12, 6.5, 6, 30, 4, -1], { env: 'wood' }],
  ['E1-曼谷黄昏', 'free', FULL, { env: 'bangkok', time: 'dusk' }], ['E2-黄昏城市', 'free', [-16, 11, 6, -80, 13, -14], { env: 'bangkok', time: 'dusk' }],
  ['F1-灯带与混凝土', 'free', [-4, 9, -8, -11, 12, -24], N],
]
if (process.env.SET === '2') {
  const b = await launch(), t = await open(b, { w: 1920, h: 1080, tier, view: 'full', prefs: { env: 'bangkok' } }); await t.until(() => window.__sgr3d?.rig.ready, null, 60000); await boot(t); await sleep(1500)
  await t.st(() => { const s = document.createElement('style'); s.textContent = '.noui .ui{opacity:0!important}'; document.head.append(s) })
  for (const [name, view, cam, state, keys] of V2) {
    if (pick.length && !pick.some((x) => name.includes(x))) continue
    const env0 = await t.st(() => __sgr.room().env); await t.st((s) => __sgr.setRoom({ explode: 0, clean: false, ...s }), state); if (state.env && state.env !== env0) { await sleep(2500); await t.until(() => window.__sgr3d?.rig.ready, null, 60000) }
    const v = view === 'td' ? 'teardown' : view; if ((await t.st(() => __sgr.room().view)) !== v) { await t.st((x) => __sgr.setView(x), v); await sleep(2300) }
    await t.st((x) => document.body.classList.toggle('noui', x), view !== 'full'); for (const k of keys ?? []) { await t.p.keyboard.press(k); await sleep(260) }
    if (view === 'td') { await t.st(() => __sgr.setRoom({ explode: 1 })); await sleep(2600); await t.until(() => __sgr3d.st.still >= 71, null, 9000).catch(() => {}) }
    if (cam) await t.st((c) => { void __sgr3d.controls.setLookAt(...c, false) }, cam); await sleep(1900); if (view === 'free') await t.until(() => __sgr3d.st.still > 24, null, 6000).catch(() => {})
    writeFileSync(join(OUT, name + '.jpg'), await t.p.screenshot({ type: 'jpeg', quality: 93 })); console.log('✓', name)
  }
  if (t.log.errs.length) console.log('脚本错误', t.log.errs.slice(0, 5)); await b.close(); process.exit(0)
}
const b = await launch(), t = await open(b, { w: 1920, h: 1080, tier, view: 'free' }); await t.until(() => window.__sgr3d?.rig.ready, null, 60000)
await boot(t); await sleep(600)
await t.st(() => { const s = document.createElement('style'); s.textContent = '.ui{opacity:0!important}'; document.head.append(s) })
const base = await t.st(() => { const { tvOn, lampLevel, rgbLevel, explode } = __sgr.room(); return { tvOn, lampLevel, rgbLevel, explode } })
for (const [name, view, cam, state] of V) {
  if (pick.length && !pick.some((x) => name.includes(x))) continue
  await t.st((s) => __sgr.setRoom(s), { ...base, tvOn: true, ...state }); const cur = await t.st(() => __sgr.room().view), want = view === 'pad' ? 'teardown' : view
  if (cur !== want) { await t.st((v) => __sgr.setView(v), want); await sleep(1900) }
  if (view === 'pad') { await t.st(() => __sgr.setRoom({ teardownOf: 'pad', studio: 'gray' })); await sleep(1500); await t.st(([a, e, r]) => { const c = __sgr3d.controls; c.rotateTo(a * Math.PI / 180, Math.PI / 2 - e * Math.PI / 180, false); c.dollyTo(r, false) }, cam); await sleep(300); await t.until(() => __sgr3d.st.still >= 71, null, 9000).catch(() => {}) }
  else if (cam) await t.st((c) => { void __sgr3d.controls.setLookAt(...c, false) }, cam)
  await sleep(view === 'pad' ? 100 : 1700); if (state?.lampLevel === 0) await t.until(() => (__sgr3d.st.adapt ?? 1) > 0.97, null, 8000).catch(() => {}); if (view === 'free') await t.until(() => __sgr3d.st.still > 24, null, 6000).catch(() => {}) // 等画面收敛
  writeFileSync(join(OUT, name + '.jpg'), await t.p.screenshot({ type: 'jpeg', quality: 93 })); console.log('✓', name)
}
if (t.log.errs.length) console.log('脚本错误', t.log.errs.slice(0, 5)); await b.close()
