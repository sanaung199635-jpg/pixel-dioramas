// 生成产品效果图到 docs/效果图/：正面、背面、45 度、近距离细节、内部拆解，以及电视、沙发和四套房间。
// 用法：node scripts/showcase.mjs [组名…]   组名见 SETS，另有 sofa、room；默认全部。画面取自正在运行的项目（默认 5191），不是另外渲染的假图。
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, boot, launch, open, sleep } from '../tests/lib.mjs'
const OUT = join(ROOT, 'docs/效果图'); mkdirSync(OUT, { recursive: true })
const C = { teardownOf: 'console' }, T = { teardownOf: 'tv' }
// [文件名, 房间状态, 镜位, 是否纯净展示]
const SETS = {
  main: [['01-正面', { ...C, studio: 'gray' }, 'front', 1], ['02-背面', {}, 'back', 1], ['03-45度产品展示', {}, 'hero', 1]],
  close: [['04-近景-USB-C与电源键', { ...C, studio: 'gray' }, 'usb', 1], ['05-近景-光盘口', {}, 'slot', 1], ['06-近景-接缝与蓝光', {}, 'seam', 1], ['07-近景-散热格栅', {}, 'vent', 1], ['08-近景-金属底座', {}, 'base', 1], ['09-近景-后部接口', {}, 'rear', 1]],
  inside: [['10-内部拆解', { ...C, studio: 'gray', explode: 1 }, '', 0], ['11-内部拆解-纯净', {}, '', 1], ['12-电视拆解', { ...T, explode: 1 }, '', 0]],
  env: [['13-纯黑摄影棚', { ...C, studio: 'black', explode: 0 }, 'hero', 1], ['14-纯白摄影棚', { studio: 'white' }, 'hero', 1], ['15-现代客厅', { studio: 'living' }, 'hero', 1]],
  tv: [['16-电视正面', { ...T, studio: 'gray' }, 'hero', 1], ['17-电视背面', {}, 'back', 1]],
}
// 房间：[文件名, 房间, 时段, 视角或相机, 房间状态]
const FULL = [22, 12.5, 23, -5, 7.4, -10], ROOMS = [
  ['19-曼谷-沙发第一人称', 'bangkok', 'night', 'sofa'], ['20-曼谷-夜', 'bangkok', 'night', FULL], ['21-曼谷-关灯', 'bangkok', 'night', FULL, { lampLevel: 0, rgbLevel: 0 }], ['22-曼谷-黄昏', 'bangkok', 'dusk', FULL], ['23-曼谷-白天', 'bangkok', 'day', FULL],
  ['24-白色展厅', 'white', 'night', FULL], ['25-电竞房', 'cyber', 'night', FULL], ['26-温馨木屋', 'wood', 'night', [-20, 11, 20, 10, 7, -12]],
]
const args = process.argv.slice(2), pick = args.filter((x) => SETS[x] || x === 'sofa' || x === 'room'), b = await launch()
const t = await open(b, { w: 1920, h: 1080, tier: 'cinema', view: 'teardown' }); await t.until(() => window.__sgr3d?.rig.ready, null, 60000); await sleep(800)
for (const k of pick.length ? pick.filter((x) => SETS[x]) : Object.keys(SETS)) for (const [name, state, shot, clean] of SETS[k]) {
  const { explode, ...rest } = state; await t.st((s) => __sgr.setRoom({ ...s, clean: false }), rest); await sleep(120) // 切换对象会把拆解进度归零，所以进度要后设
  if (explode !== undefined) await t.st((e) => __sgr.setRoom({ explode: e }), explode)
  await sleep(state.explode !== undefined || state.teardownOf ? 1500 : 200)
  if (shot) await t.st((x) => __sgr3d.rig.shotView(x), shot)
  if (clean) await t.st(() => __sgr.setRoom({ clean: true }))
  await sleep(1300); if (clean) await t.until(() => document.querySelector('.clean.idle'), null, 4000).catch(() => {}); await sleep(clean ? 450 : 0); await t.until(() => __sgr3d.st.still >= 71, null, 9000).catch(() => {}) // 等画面累积到最细腻
  writeFileSync(join(OUT, name + '.jpg'), await t.p.screenshot({ type: 'jpeg', quality: 93 })); console.log('✓', name)
}
if (!pick.length || process.argv.includes('sofa')) { // 沙发：在客厅里近看织物、滚边和缝线
  await t.st(() => __sgr.setRoom({ clean: false, explode: 0 })); await t.st(() => __sgr.setView('free')); await sleep(2500)
  await t.st(() => { const w = __sgr3d.controls, s = document.createElement('style'); s.textContent = '.ui{display:none!important}'; document.head.append(s); void w.setLookAt(-9, 7.4, 4.2, 1.5, 2.6, 13.6, false) }); await sleep(2500)
  writeFileSync(join(OUT, '18-沙发细节.jpg'), await t.p.screenshot({ type: 'jpeg', quality: 93 })); console.log('✓ 18-沙发细节')
}
if (!pick.length || pick.includes('room')) {
  await t.st(() => __sgr.setRoom({ clean: false, explode: 0 })); await t.st(() => __sgr.setView('free')); await sleep(1500); await boot(t) // 先开机登录，电视才有画面
  await t.st(() => { const s = document.createElement('style'); s.textContent = '.ui{display:none!important}'; document.head.append(s) })
  for (const [name, env, time, cam, state] of ROOMS) {
    await t.st((s) => __sgr.setRoom(s), { env, time, lampLevel: 0.7, rgbLevel: 0.8, ...state }); await t.until((e) => __sgr3d.st.set?.id === e, env, 30000); await t.st((v) => __sgr.setView(v), cam === 'sofa' ? 'sofa' : 'free'); await sleep(2200)
    if (cam === 'sofa') await t.until(() => __sgr3d.st.grip[0].k > 0.98, null, 9000).catch(() => {}); // 等双手握住手柄
    if (cam !== 'sofa') { await t.st((c) => { void __sgr3d.controls.setLookAt(...c, false) }, cam); await sleep(600); if (state?.lampLevel === 0) await t.until(() => __sgr3d.st.adapt > 0.97, null, 8000).catch(() => {}); await t.until(() => __sgr3d.st.still > 24, null, 8000).catch(() => {}) }
    writeFileSync(join(OUT, name + '.jpg'), await t.p.screenshot({ type: 'jpeg', quality: 93 })); console.log('✓', name)
  }
}
if (t.log.errs.length) console.log('脚本错误', t.log.errs.slice(0, 3)); await b.close()
