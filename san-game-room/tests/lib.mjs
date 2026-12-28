import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
export const SHOTS = join(ROOT, 'tests/shots')
mkdirSync(SHOTS, { recursive: true })
export const URL0 = process.env.SGR_URL || 'http://localhost:5190/'
export const launch = (o = {}) => chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], ...o })
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
/** 打开一个干净的档案页面；默认跳过开场并使用低画质以节省 GPU */
export async function open(b, { w = 1280, h = 720, intro = false, tier = 'low', view, prefs = {}, url = URL0 } = {}) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } })
  const p = await ctx.newPage(), log = { errs: [], ext: [], bad: [] }
  const origin = new URL(url).origin
  p.on('pageerror', (e) => log.errs.push('页面异常 ' + e.message))
  p.on('console', (m) => { if (m.type() === 'error') log.errs.push(m.text().slice(0, 240)) })
  p.on('request', (r) => { const u = r.url(); if (!u.startsWith(origin) && !/^(data|blob|about):/.test(u)) log.ext.push(u.slice(0, 160)) })
  p.on('response', (r) => { if (r.status() >= 400) log.bad.push(r.status() + ' ' + r.url()) })
  await p.addInitScript(({ intro, tier, view, prefs }) => {
    if (window !== window.top || localStorage.getItem('sgr:test')) return
    localStorage.setItem('sgr:test', '1')
    localStorage.setItem('sgr:prefs', JSON.stringify({ skipIntro: !intro, ...prefs }))
    if (tier) localStorage.setItem('sgr:quality', JSON.stringify({ tier, auto: false }))
    if (view) sessionStorage.setItem('sgr:view', view)
  }, { intro, tier, view, prefs })
  await p.goto(url, { waitUntil: 'load', timeout: 30000 })
  await p.waitForFunction(() => window.__sgr, null, { timeout: 30000 })
  await p.evaluate(() => { __sgr.host.test = true })
  const key = async (k, ms = 70) => { await p.keyboard.down(k); await sleep(ms); await p.keyboard.up(k); await sleep(70) }
  const st = (f, a) => p.evaluate(f, a)
  return { ctx, p, log, key, st, room: () => st(() => { const s = __sgr.room(); return { power: s.power, tvOn: s.tvOn, tvInput: s.tvInput, screen: s.screen, view: s.view, front: s.front, quick: s.quick, session: s.session, user: s.user, disc: s.disc, discPhase: s.discPhase } }), until: (f, a, ms = 12000) => p.waitForFunction(f, a, { timeout: ms, polling: 50 }), shot: (n) => p.screenshot({ path: join(SHOTS, n + '.jpg'), type: 'jpeg', quality: 72 }) }
}
/** 切换画质并等新画质真正换上（着色器在后台编译，期间仍显示旧画面）。返回完成用时与期间最长停顿 */
export const toTier = (o, tier, auto = false) => o.st(async ({ tier, auto }) => {
  const Q = await __sgr.quality(), S = __sgr3d.st, set0 = S.set, same = Q.tier === tier, t0 = performance.now(); let gap = 0, l = t0, on = true
  const f = () => { const t = performance.now(); gap = Math.max(gap, t - l); l = t; if (on) requestAnimationFrame(f) }; requestAnimationFrame(f)
  Q.set({ tier, auto, scale: 1 }); while (!same && S.set === set0 && performance.now() - t0 < 60000) await new Promise((r) => setTimeout(r, 30))
  const ok = same || S.set !== set0, ms = Math.round(performance.now() - t0); await new Promise((r) => setTimeout(r, 1200)); on = false; return { 档位: tier, ok, 完成用时: ms, 最长停顿: Math.round(gap) }
}, { tier, auto })
/** 开机并登录到主页 */
export async function boot(o) {
  if ((await o.room()).power === 'off') await o.key('Escape')
  await o.until(() => __sgr.room().power === 'on')
  await o.until(() => document.querySelector('[data-f="u-san"].on'))
  await o.key('Enter')
  await o.until(() => __sgr.room().screen === 'home' && document.querySelector('.card.on'))
}
