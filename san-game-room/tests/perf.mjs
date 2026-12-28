// 性能测量：各画质档位在 1080p / 4K 下边玩边渲染的帧率；换房间的最长停顿；连续切换后的显存对象数量。
// 用法：node tests/perf.mjs [1080|4k|switch]（请单独运行，不要与其他测试并行）
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, boot, launch, open, sleep, toTier } from './lib.mjs'
import { execSync } from 'node:child_process'
const gpu = () => { try { return execSync('nvidia-smi --query-gpu=name,utilization.gpu --format=csv,noheader').toString().trim() } catch { return '未知' } }
const OUT = join(ROOT, 'tests/results'); mkdirSync(OUT, { recursive: true })
const what = process.argv[2] || '1080', b = await launch(), res = { at: new Date().toISOString(), 显卡与测试前占用: gpu(), rows: [] }
const meter = (o, n = 240) => o.p.evaluate(async (n) => { const a = []; let l = performance.now(); await new Promise((r) => { const f = () => { const t = performance.now(); a.push(t - l); l = t; a.length < n && t - (window.__t0 ??= t) < 9000 ? requestAnimationFrame(f) : r() }; window.__t0 = undefined; requestAnimationFrame(f) }); const s = [...a].sort((x, y) => x - y); return { fps: Math.round((1000 * a.length) / a.reduce((x, y) => x + y, 0)), p95: +s[Math.floor(s.length * 0.95)].toFixed(1), max: +s.at(-1).toFixed(1) } }, n)
if (what === '1080' || what === '4k') {
  for (const [w, h] of [what === '4k' ? [3840, 2160] : [1920, 1080]]) {
    const o = await open(b, { w, h, tier: 'low' }); await o.until(() => __sgr.rig.ready, null, 60000); await boot(o)
    await o.st(() => __sgr.power.play('racing')); await o.until(() => __sgr.room().session?.phase === 'running', null, 25000)
    for (const t of ['low', 'medium', 'high', 'cinema']) {
      await toTier(o, t); await sleep(1000)
      const r = { 分辨率: `${w}×${h}`, 档位: t, 沙发视角: await meter(o), 渲染: await o.st(() => ({ ...__sgr.rig.stats, 像素: document.querySelector('.cv canvas').width + '×' + document.querySelector('.cv canvas').height })), 游戏帧率: await o.st(() => __sgr.room().session.fps) }; res.rows.push(r); console.log(JSON.stringify(r))
    }
    if (what === '4k') { // 默认开启的动态分辨率：帧率不足时自动降低像素比
      await toTier(o, 'high', true); await sleep(8000)
      const r = { 分辨率: `${w}×${h}`, 档位: '高 + 动态分辨率', 沙发视角: await meter(o), 调整后: await o.st(async () => { const q = await __sgr.quality(); return { 档位: q.tier, 倍率: +q.scale.toFixed(2) } }), 游戏帧率: await o.st(() => __sgr.room().session.fps) }; res.rows.push(r); console.log(JSON.stringify(r))
    }
    await o.st(() => __sgr.setView('full')); await o.until(() => __sgr.rig.flat, null, 5000); const r = { 分辨率: `${w}×${h}`, 档位: '电视全屏', 沙发视角: await meter(o), 游戏帧率: await o.st(() => __sgr.room().session.fps) }; res.rows.push(r); console.log(JSON.stringify(r)); await o.ctx.close()
  }
} else if (what === 'switch') {
  const o = await open(b, { w: 1920, h: 1080, tier: 'high' }); await o.until(() => __sgr.rig.ready, null, 60000); await boot(o); await o.st(() => __sgr.setView('free')); await sleep(1500)
  const mem = () => o.st(() => { const i = __sgr3d.gl.info; return { 几何体: i.memory.geometries, 贴图: i.memory.textures, 程序: i.programs.length } })
  const gap = (f) => o.p.evaluate(async (code) => { let m = 0, l = performance.now(), on = true; const g = () => { const t = performance.now(); m = Math.max(m, t - l); l = t; if (on) requestAnimationFrame(g) }; requestAnimationFrame(g); await new Promise((r) => setTimeout(r, 120)); m = 0; (0, eval)(code); await new Promise((r) => setTimeout(r, 3500)); on = false; return Math.round(m) }, f)
  res.rows.push({ 初始: await mem() })
  for (const c of [`__sgr.setRoom({env:'white'})`, `__sgr.setRoom({env:'cyber'})`, `__sgr.setRoom({env:'wood'})`, `__sgr.setRoom({env:'bangkok'})`, `__sgr.setRoom({time:'day'})`, `__sgr.setRoom({color:'clear'})`, `__sgr.setView('teardown')`, `__sgr.setRoom({explode:1})`, `__sgr.setRoom({isolated:'fan',part:'fan'})`, `__sgr.setView('sofa')`]) { const r = { 操作: c, 最长停顿ms: await gap(c) }; res.rows.push(r); console.log(JSON.stringify(r)) }
  const m1 = await mem(); for (let i = 0; i < 2; i++) for (const e of ['white', 'cyber', 'wood', 'bangkok']) { await o.st((e) => __sgr.setRoom({ env: e }), e); await sleep(700) } const m2 = await mem(); res.rows.push({ 一轮后: m1, 再切8次后: m2 }); console.log(JSON.stringify({ m1, m2 }))
}
writeFileSync(join(OUT, `perf-${what}.json`), JSON.stringify(res, null, 1)); await b.close()
