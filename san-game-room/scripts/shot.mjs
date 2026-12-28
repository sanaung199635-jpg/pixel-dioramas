// 开发用快速取景：node scripts/shot.mjs <输出目录> [env] [镜头…]  镜头 = 名称 或 x,y,z,tx,ty,tz；环境变量 SGR_URL / TIER / S（房间状态 JSON）
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { boot, launch, open, sleep } from '../tests/lib.mjs'
const [dir, env = 'bangkok', ...pick] = process.argv.slice(2), OUT = resolve(dir); mkdirSync(OUT, { recursive: true })
const CAM = { full: [22, 12.5, 23, -5, 7.4, -10], console: [-14.6, 6.9, -14.2, -9.6, 6.3, -21.2], pad: [6.9, 7.3, -17.4, 9.9, 5.4, -20.9], tv: [-17, 9.5, -6, 2, 9.6, -21.9], floor: [-15, 4.6, 5, 3, 1.4, -8], cloth: [-9, 7.4, 4.2, 1.5, 2.6, 13.6], table: [-6.5, 5.6, 4.6, 0.5, 3.6, -1.6], city: [-16, 11, 6, -80, 6, -14], curtain: [2, 9, 12, -30, 8, -16], plant: [-19, 9, -10, -26.6, 7, -19.6], rug: [-4, 1.7, 9, 1, 0.2, 4], right: [-14, 9, 8, 32, 10, -2], back: [-6, 9, -16, 10, 7, 26], speaker: [-10, 6, -12, -17.5, 5.5, -21], cup: [-1.4, 5.1, 5.6, -3.2, 4, 3.6], shelf: [16, 6, -10, 24, 5, -20.6] }
const b = await launch(), t = await open(b, { w: +(process.env.W || 1600), h: +(process.env.H || 900), tier: process.env.TIER || 'high', view: 'free', prefs: { env, ...(process.env.TIME ? { time: process.env.TIME } : {}) } }); const t0 = Date.now()
await t.until(() => window.__sgr3d?.rig.ready, null, 60000).catch(async (e) => { console.log('未就绪', t.log.errs.slice(0, 6)); await b.close(); process.exit(1) }); console.log('就绪', Date.now() - t0, 'ms')
await boot(t); await t.st((s) => { const e = document.createElement('style'); e.textContent = '.ui{opacity:0!important}'; document.head.append(e); __sgr.setRoom(s) }, JSON.parse(process.env.S || '{}')); await sleep(500)
if (process.env.EVAL) console.log('EVAL', JSON.stringify(await t.p.evaluate(process.env.EVAL)))
// 等镜头真正停稳（帧率低时动画更久）
const calm = async () => { let last = '', n = 0; for (let i = 0; i < 60 && n < 4; i++) { await sleep(180); const c = await t.st(() => __sgr3d.camera.position.toArray().map((v) => v.toFixed(1)).join()); n = c === last ? n + 1 : 0; last = c } await sleep(700) }
for (const n of pick.length ? pick : ['sofa', 'full']) {
  const v = n === 'sofa' ? 'sofa' : 'free'; if ((await t.st(() => __sgr.room().view)) !== v) { await t.st((x) => __sgr.setView(x), v); await sleep(300); await calm() }
  if (v === 'free') await t.st((c) => { void __sgr3d.controls.setLookAt(...c, false) }, CAM[n] ?? n.split(',').map(Number)); await sleep(v === 'free' ? 900 : 700)
  const f = env + '-' + (CAM[n] || n === 'sofa' ? n : 'x' + pick.indexOf(n)) + '.jpg'; writeFileSync(join(OUT, f), await t.p.screenshot({ type: 'jpeg', quality: 92 })); console.log(f, JSON.stringify(await t.st(() => __sgr3d.rig.stats)))
}
if (t.log.errs.length) console.log('脚本错误', [...new Set(t.log.errs)].slice(0, 8)); await b.close()
