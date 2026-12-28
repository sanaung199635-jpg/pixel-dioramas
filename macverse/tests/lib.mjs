// 用本机已安装的 Chrome 做真实浏览器测试（启用 GPU）。
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
export const URL_ = process.env.MACVERSE_URL || 'http://localhost:5188/'
export async function launch(o = {}) {
  mkdirSync('tests/shots', { recursive: true })
  const browser = await chromium.launch({ channel: process.env.MACVERSE_BROWSER || 'chrome', headless: true, args: ['--use-angle=' + (process.platform === 'darwin' ? 'metal' : process.platform === 'win32' ? 'd3d11' : 'gl'), '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream'] })
  const ctx = await browser.newContext({ viewport: { width: o.w || 1600, height: o.h || 900 }, colorScheme: o.scheme || 'dark', acceptDownloads: true, locale: 'zh-CN', permissions: ['clipboard-read', 'clipboard-write'] })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + '\n' + (e.stack || '').split('\n').slice(1, 4).join('\n')))
  page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && /THREE|WebGL|shader/i.test(m.text()))) errors.push(m.type() + ': ' + m.text().slice(0, 600)) })
  return { browser, ctx, page, errors }
}
export const M = (page, patch, depth = 1) => page.evaluate(([p, d]) => window.__macverse.layer(d).machine.setState(p), [patch, depth])
export const O = (page, f, arg, depth = 1) => page.evaluate(([src, a, d]) => { const s = window.__macverse.layer(d).os; return new Function('s', 'os', 'a', 'return (' + src + ')(s,os,a)')(s.getState(), s, a) }, [f.toString(), arg, depth])
export const ready = (page) => page.waitForFunction(() => window.__macverse3d && window.__macverse, null, { timeout: 60000 })
