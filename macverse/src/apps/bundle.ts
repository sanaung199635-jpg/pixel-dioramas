// 把虚拟文件系统中的 HTML 与其引用的 CSS / JS / 图片合并为单个文档，用于沙箱预览。
import * as fs from '../os/vfs'
import type { Nodes } from '../os/vfs'
import { nodeBlob } from '../os/hooks'

const dataURL = (b: Blob) => new Promise<string>((r) => { const f = new FileReader(); f.onload = () => r(f.result as string); f.readAsDataURL(b) })
/** 注入预览页：把 console 与错误转发给外层 */
const HOOK = `<script>(()=>{const s=(l,a)=>parent.postMessage({__mv:1,l,a:a.map(x=>{try{return typeof x==='object'&&x?JSON.stringify(x):String(x)}catch{return String(x)}})},'*');for(const l of['log','info','warn','error']){const o=console[l];console[l]=(...a)=>{s(l,a);o.apply(console,a)}}addEventListener('error',e=>s('error',[e.message+(e.lineno?' (行 '+e.lineno+')':'')]));addEventListener('unhandledrejection',e=>s('error',[String(e.reason)]))})()</scr`+`ipt>`
export async function bundle(ns: Nodes, id: string, live: Record<string, string> = {}, hook = true): Promise<string> {
  const n = ns[id]
  if (!n) return ''
  const src = live[id] ?? n.content ?? '', e = fs.ext(n.name)
  if (e === 'md') return `<!doctype html><meta charset="utf-8"><style>body{font:16px/1.7 system-ui;max-width:680px;margin:40px auto;padding:0 24px;color:#222}code{background:#eee;padding:2px 5px;border-radius:4px}pre{background:#f4f4f6;padding:14px;border-radius:8px;overflow:auto}blockquote{border-left:3px solid #ccc;margin:0;padding-left:14px;color:#666}</style>${md(src)}`
  if (!/^html?$/.test(e)) return `<!doctype html><meta charset="utf-8"><pre style="font:14px/1.6 ui-monospace,Consolas,monospace;padding:20px;white-space:pre-wrap">${esc(src)}</pre>`
  const doc = new DOMParser().parseFromString(src, 'text/html'), dir = n.parent!
  const get = (p: string | null) => (p && !/^(https?:|data:|blob:|\/\/)/.test(p) ? fs.resolve(ns, dir, decodeURI(p.split(/[?#]/)[0])) : undefined)
  doc.querySelectorAll('link[rel~=stylesheet]').forEach((l) => { const f = get(l.getAttribute('href')); if (f) { const s = doc.createElement('style'); s.textContent = live[f.id] ?? f.content ?? ''; l.replaceWith(s) } })
  doc.querySelectorAll('script[src]').forEach((l) => { const f = get(l.getAttribute('src')); if (f) { l.removeAttribute('src'); const code = (live[f.id] ?? f.content ?? '').replace(/<\/script/gi, '<\\/script'); if (l.hasAttribute('defer') || l.getAttribute('type') === 'module' || doc.head.contains(l)) l.setAttribute('type', 'module'); l.textContent = code } })
  for (const m of doc.querySelectorAll('img[src],audio[src],video[src],source[src]')) { const f = get(m.getAttribute('src')); if (f && (f.blob || f.gen || fs.ext(f.name) === 'svg')) try { m.setAttribute('src', await dataURL(await nodeBlob(f))) } catch { /* 保留原路径 */ } }
  return '<!doctype html>' + (hook ? HOOK : '') + doc.documentElement.outerHTML
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
export function md(s: string) {
  const il = (x: string) => esc(x).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*([^*]+)\*/g, '<i>$1</i>').replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
  let out = '', list = '', code = false
  const end = () => { if (list) out += `</${list}>`; list = '' }
  for (const l of s.split('\n')) {
    if (/^```/.test(l)) { end(); out += code ? '</code></pre>' : '<pre><code>'; code = !code; continue }
    if (code) { out += esc(l) + '\n'; continue }
    const h = l.match(/^(#{1,6})\s+(.*)/), u = l.match(/^\s*[-*]\s+(.*)/), o = l.match(/^\s*\d+\.\s+(.*)/)
    if (u || o) { const k = u ? 'ul' : 'ol'; if (list !== k) { end(); out += `<${k}>`; list = k } out += `<li>${il((u ?? o)![1])}</li>`; continue }
    end()
    if (h) out += `<h${h[1].length}>${il(h[2])}</h${h[1].length}>`
    else if (/^>\s?/.test(l)) out += `<blockquote>${il(l.replace(/^>\s?/, ''))}</blockquote>`
    else if (/^---+$/.test(l)) out += '<hr>'
    else if (l.trim()) out += `<p>${il(l)}</p>`
  }
  end(); if (code) out += '</code></pre>'
  return out
}
