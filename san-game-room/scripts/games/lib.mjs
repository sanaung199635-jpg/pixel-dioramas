import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
export const read = (p) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n')
export const write = (p, s) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, s) }
export const copy = (a, b) => { mkdirSync(dirname(b), { recursive: true }); cpSync(a, b, { recursive: true }) }
export const clean = (p) => rmSync(p, { recursive: true, force: true })
export { existsSync, join, readdirSync, statSync, readFileSync, writeFileSync, mkdirSync }

/** 逐条替换，任何一条找不到就报错 —— 上游改动时能立刻发现补丁失效 */
export function patch(src, list, name = '') {
  for (const [a, b, all] of list) {
    const hit = a instanceof RegExp ? a.test(src) : src.includes(a)
    if (a instanceof RegExp) a.lastIndex = 0
    if (!hit) throw new Error(`补丁未命中 ${name}: ${String(a).slice(0, 90)}`)
    src = a instanceof RegExp ? src.replace(a, b) : all ? src.split(a).join(b) : src.replace(a, () => b)
  }
  return src
}
export const patchFile = (from, to, list) => write(to, patch(read(from), list, from))

/** 每款游戏页面最先加载的内容：CSP（禁止任何外部请求）+ 运行时 + 适配器 */
export const HEAD = `<meta http-equiv="Content-Security-Policy" content="default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' data: blob:; style-src 'self' 'unsafe-inline' data:; connect-src 'self' data: blob:; media-src 'self' data: blob:; img-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob: data:; form-action 'none'; base-uri 'none'">
<script src="../_runtime/shim.js"></script>
<script src="adapter.js"></script>
`
export const injectHead = (html) => {
  if (!/<head[^>]*>/i.test(html)) throw new Error('no <head>')
  return html.replace(/<head[^>]*>/i, (m) => m + '\n<meta charset="utf-8">\n' + HEAD)
}
