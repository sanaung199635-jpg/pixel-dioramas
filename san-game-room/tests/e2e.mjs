// 全部真实浏览器测试：分组并行（最多 3 个浏览器，按空闲内存自动减少），性能测试单独运行，最后生成测试报告。
// 用法：node tests/e2e.mjs（默认测试 http://localhost:5191/，没有运行时自动启动 dist/ 预览）
import { spawn } from 'node:child_process'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { freemem } from 'node:os'
import { serve } from '../scripts/serve.mjs'
import { ROOT } from './lib.mjs'
const url = process.env.SGR_URL || 'http://localhost:5191/'
const up = await fetch(url).then((r) => r.ok, () => false), srv = up ? null : await serve({ dir: join(ROOT, 'dist'), port: 5191, strict: true })
rmSync(join(ROOT, 'tests/results'), { recursive: true, force: true })
const run = (args) => new Promise((ok) => {
  const t = Date.now(), c = spawn(process.execPath, args, { cwd: ROOT, env: { ...process.env, SGR_URL: url } }); let out = ''
  c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (out += d))
  const kill = setTimeout(() => c.kill(), 170000)
  c.on('close', (code) => { clearTimeout(kill); console.log(`${code ? '✗' : '✓'} ${args.join(' ')}  ${Math.round((Date.now() - t) / 1000)}s${code ? '\n' + out : ''}`); ok(!code) })
})
const G = (...a) => ['tests/games.mjs', ...a], R = (...a) => ['tests/room.mjs', ...a], E = (...a) => ['tests/events.mjs', ...a]
const jobs = [R('look'), R('teardown'), R('views', 'disc'), R('profile'), R('fpv'), R('gamepad', 'power'), R('intro', 'pad', 'duo'), G('racing', 'pixel-pitch', 'avalanche', 'minigolf', 'neon-rumble'), G('rusted-cannon', 'hop-twins', 'antigravity', 'pitch-duel', '2048'), G('q1k3', 'trex', 'tower', 'radius-raid', 'astray'), ['tests/extra.mjs', 'input'], ['tests/extra.mjs', 'look'], E('trex', 'tower', 'neon-rumble'), E('antigravity', 'avalanche', 'pitch-duel'), E('q1k3')]
let ok = true
const work = async () => { while (jobs.length) ok = (await run(jobs.shift())) && ok }
// 每个测试浏览器约需 2.5 GB：按空闲内存决定并行数，内存紧张时（例如正在玩大型游戏）逐个运行，避免浏览器崩溃
const lanes = +process.env.LANES || Math.max(1, Math.min(3, Math.floor(freemem() / 4.5e9))); console.log(`并行 ${lanes} 个浏览器`)
await Promise.all(Array.from({ length: lanes }, work))
if (!process.argv.includes('--no-perf')) for (const k of ['1080', '4k', 'switch']) ok = (await run(['tests/perf.mjs', k])) && ok
await run(['scripts/report.mjs']); srv?.close(); process.exit(ok ? 0 : 1)
