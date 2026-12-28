// 逐款验证：从系统界面启动 → 进入实际游玩 → 键盘操作有响应 → 暂停冻结 → 恢复 → 重新开始 → 退出
// 用法：node tests/games.mjs [游戏id…]   环境变量 SGR_URL 指定地址
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, boot, launch, open, sleep } from './lib.mjs'

const K = { a: 'Space', x: 'KeyJ', b: 'KeyL', y: 'KeyI', l: 'KeyA', r: 'KeyD', u: 'KeyW', d: 'KeyS', r2: 'KeyC', rr: 'KeyH', opt: 'KeyP', dl: 'ArrowLeft', dr: 'ArrowRight', du: 'ArrowUp', dd: 'ArrowDown' }
// 每款游戏进入实战后的操作，以及能证明“操作生效”的内部状态读数
export const PLAN = {
  racing: { go: async (t) => { await t.hold('r2', 2200, async () => { await sleep(900); await t.tap('l', 700) }) } },
  'pixel-pitch': { go: async (t) => { for (let i = 0; i < 6; i++) { await t.tap('a'); await sleep(600) } await t.tap('r', 900) } },
  avalanche: { go: async (t) => { await t.tap('a'); await sleep(700); await t.tap('r', 700); await t.tap('a') } },
  minigolf: { go: async (t) => { await t.tap('a'); await sleep(3000); await t.tap('a', 700); await sleep(1500) } },
  'neon-rumble': { go: async (t) => { for (let i = 0; i < 4; i++) { await t.tap('a'); await sleep(550) } await sleep(2600); await t.tap('r', 700); await t.tap('a'); await t.tap('x') } },
  'rusted-cannon': { go: async (t) => { for (let i = 0; i < 8; i++) { await t.tap('a'); await sleep(230) } await t.hold('r', 1200, async () => { await t.tap('x', 700) }) } },
  'hop-twins': { go: async (t) => { await t.tap('a'); await sleep(300); await t.hold('r', 900, async () => { await sleep(300); await t.tap('a', 200) }) } },
  antigravity: { go: async (t) => { await t.tap('a'); await sleep(900); await t.tap('r', 700); await t.tap('a', 300) } },
  'pitch-duel': { go: async (t) => { await t.tap('a'); await sleep(2300); await t.tap('r', 900); await t.tap('x') } },
  2048: { go: async (t) => { for (const k of ['dl', 'du', 'dr', 'dd', 'dl', 'du', 'dr', 'dd']) { await t.tap(k); await sleep(140) } } },
  q1k3: { go: async (t) => { await t.tap('a'); await sleep(2300); await t.tap('u', 800); await t.tap('rr', 400); await t.tap('r2', 150) } },
  trex: { go: async (t) => { await t.tap('a'); await sleep(1600); await t.tap('a') } },
  tower: { go: async (t) => { await t.tap('a'); await sleep(2300); await t.tap('a'); await sleep(1500) } },
  'radius-raid': { go: async (t) => { await sleep(500); await t.tap('a'); await sleep(1300); await t.hold('rr', 1200, async () => { await t.tap('r', 700) }) } },
  astray: { go: async (t) => { await t.tap('r', 1300) } },
}
async function run(o, id) {
  const t0 = Date.now(), c = {}
  o.log.errs.length = o.log.ext.length = o.log.bad.length = 0; await o.st(() => { __sgr.host.log.length = 0 })
  const ck = (k, v) => { c[k] = !!v }
  const tap = async (k, ms = 80) => { await o.p.keyboard.down(K[k]); await sleep(ms); await o.p.keyboard.up(K[k]); await sleep(70) }
  const hold = async (k, ms, during) => { const t = Date.now(); await o.p.keyboard.down(K[k]); await during?.(); await sleep(Math.max(0, ms - (Date.now() - t))); await o.p.keyboard.up(K[k]) }
  const ev = (code) => o.st((x) => __sgr.host.eval(x), code)
  const hash = () => o.st(async () => { const i = new Image(); i.src = await __sgr.host.shot(160); await i.decode(); const k = document.createElement('canvas'); k.width = 160; k.height = 90; const g = k.getContext('2d'); g.drawImage(i, 0, 0, 160, 90); return [...g.getImageData(0, 0, 160, 90).data].filter((_, n) => n % 4 !== 3) })
  const diff = (a, x) => a.reduce((s, v, i) => s + (Math.abs(v - x[i]) > 10 ? 1 : 0), 0) / a.length
  const r = { id, c }
  try {
    await o.until(() => __sgr.room().screen === 'home' && document.querySelector('.card.on'))
    await o.key('KeyE') // R1 → 内容库
    await o.until(() => document.querySelector('.lib'))
    await o.p.locator(`[data-f="g-${id}"]`).click({ timeout: 8000 })
    await o.until(() => document.querySelector('.detail'))
    await o.key('Enter')
    await o.until((id) => __sgr.room().session?.id === id, id); ck('启动', true)
    await o.until(() => { const s = __sgr.room().session; return s.phase === 'running' && s.status !== 'loading' }, null, 20000)
    await sleep(500)
    const before = await hash()
    await PLAN[id].go({ tap, hold, sleep })
    await o.until(() => __sgr.room().session.status === 'playing', null, 8000).catch(() => {})
    ck('进入实际游玩', (await o.room()).session.status === 'playing')
    const after = await hash(); r.change = +diff(before, after).toFixed(3); ck('操作后画面变化', r.change > 0.004); ck('画布尺寸有效', await ev(`[...document.querySelectorAll('canvas')].filter((c) => c.offsetWidth).every((c) => c.width > 0 && c.height > 0)`))
    await o.shot('game-' + id)
    r.fps = (await o.room()).session.fps
    // 暂停：Esc = PS 键
    await o.key('Escape'); await o.until(() => __sgr.room().quick && __sgr.room().session.phase === 'paused')
    const t1 = await ev('performance.now()'), h1 = await hash(); await sleep(450); const t2 = await ev('performance.now()'), h2 = await hash()
    ck('暂停冻结', t1 === t2 && diff(h1, h2) < 0.03)
    await o.until(() => document.querySelector('[data-f="q-resume"].on')); await o.key('Enter')
    await o.until(() => !__sgr.room().quick && __sgr.room().session.phase === 'running'); await sleep(350)
    ck('恢复继续', (await ev('performance.now()')) > t2)
    // 重新开始
    const run0 = (await o.room()).session.run
    await o.key('Escape'); await o.until(() => document.querySelector('[data-f="q-re"]')); await o.p.locator('[data-f="q-re"]').click()
    await o.until((r0) => { const s = __sgr.room().session; return s && s.run !== r0 && s.phase === 'running' && s.status !== 'loading' }, run0, 20000)
    ck('重新开始', true)
    await sleep(300)
    await o.key('Escape'); await o.until(() => document.querySelector('[data-f="q-exit"]')); await o.p.locator('[data-f="q-exit"]').click()
    await o.until(() => !__sgr.room().session && __sgr.room().screen === 'home' && !document.querySelector('iframe')); ck('退出并返回主页', true)
    const st = await o.st((id) => __sgr.profile().stats[id], id); r.time = +st.time.toFixed(1); r.launches = st.launches; ck('计时与次数', st.time > 1 && st.launches === 1)
  } catch (e) { r.err = e.message.split('\n')[0]; await o.shot('fail-' + id).catch(() => {}) }
  r.log = await o.st(() => __sgr.host.log.filter((x) => x.t === 'error').map((x) => x.name)).catch(() => [])
  ck('无外部请求', !o.log.ext.length); ck('无缺失文件', !o.log.bad.length); ck('无脚本错误', !o.log.errs.filter((x) => !/favicon|Autofocus|allow-same-origin/.test(x)).length && !r.log.length)
  if (o.log.ext.length) r.ext = o.log.ext; if (o.log.bad.length) r.bad = o.log.bad; if (o.log.errs.length) r.errs = [...new Set(o.log.errs)].slice(0, 4)
  r.ok = !r.err && Object.values(c).every(Boolean); r.ms = Date.now() - t0
  return r
}
const ids = process.argv.slice(2).filter((x) => PLAN[x]), q = ids.length ? ids : Object.keys(PLAN), out = [], b = await launch()
const enter = async () => { const o = await open(b, { view: 'full' }); await o.until(() => __sgr.rig.ready, null, 60000); await boot(o); return o }
// 只开一页，启动一次后连续测试；某款失败则换一张干净的页面，避免互相影响
let o = await enter()
while (q.length) { const r = await run(o, q.shift()); if (!r.ok && q.length) { await o.ctx.close(); o = await enter() } out.push(r); console.log(`${r.ok ? '✓' : '✗'} ${r.id}  ${r.ms}ms  fps=${r.fps} 变化=${r.change}${r.ok ? '' : '\n   ' + JSON.stringify({ ...r, c: Object.entries(r.c).filter((x) => !x[1]).map((x) => x[0]) })}`) }
await b.close()
mkdirSync(join(ROOT, 'tests/results'), { recursive: true })
for (const r of out) writeFileSync(join(ROOT, 'tests/results', `game-${r.id}.json`), JSON.stringify({ at: new Date().toISOString(), ...r }, null, 1))
console.log(`${out.filter((r) => r.ok).length}/${out.length} 通过`)
process.exit(out.every((r) => r.ok) ? 0 : 1)
