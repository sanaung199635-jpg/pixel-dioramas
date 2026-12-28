// 虚拟文件系统：纯函数 + 扁平节点表，便于持久化与单元测试。绝不触碰真实磁盘。
import { uid } from '../core/util'

export interface FNode {
  id: string
  name: string
  type: 'dir' | 'file'
  parent: string | null
  content?: string
  /** IndexedDB blobs 仓库中的键 */
  blob?: string
  /** 运行时生成的示例资源，例如 wall:aurora / track:1 */
  gen?: string
  mime?: string
  size: number
  ctime: number
  mtime: number
  /** 系统目录，不可删除/改名 */
  sys?: boolean
  /** 放入废纸篓前的位置 */
  from?: string
}
export type Nodes = Record<string, FNode>
export class FsError extends Error {}

export const byteLen = (s: string) => new TextEncoder().encode(s).length
export const ext = (n: string) => { const i = n.lastIndexOf('.'); return i > 0 ? n.slice(i + 1).toLowerCase() : '' }

export function kindOf(n: FNode): 'dir' | 'image' | 'audio' | 'video' | 'code' | 'text' | 'binary' {
  if (n.type === 'dir') return 'dir'
  const e = ext(n.name), m = n.mime ?? ''
  if (m.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif'].includes(e)) return 'image'
  if (m.startsWith('audio/') || ['mp3', 'wav', 'm4a', 'ogg', 'flac', 'aac'].includes(e)) return 'audio'
  if (m.startsWith('video/') || ['mp4', 'webm', 'mov', 'mkv', 'm4v'].includes(e)) return 'video'
  if (['html', 'htm', 'css', 'js', 'ts', 'json', 'md', 'jsx', 'tsx'].includes(e)) return 'code'
  if (n.blob && !m.startsWith('text/')) return 'binary'
  return 'text'
}

export const children = (ns: Nodes, id: string) => Object.values(ns).filter((n) => n.parent === id)
export const sorted = (l: FNode[]) => [...l].sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name, 'zh-CN', { numeric: true }) : a.type === 'dir' ? -1 : 1))
export const childNamed = (ns: Nodes, parent: string, name: string) => children(ns, parent).find((n) => n.name === name)

export function pathOf(ns: Nodes, id: string): string {
  const p: string[] = []
  let n: FNode | undefined = ns[id]
  while (n && n.parent) { p.unshift(n.name); n = ns[n.parent] }
  return '/' + p.join('/')
}
export function crumbs(ns: Nodes, id: string): FNode[] {
  const r: FNode[] = []
  let n: FNode | undefined = ns[id]
  while (n) { r.unshift(n); n = n.parent ? ns[n.parent] : undefined }
  return r
}
export const isInside = (ns: Nodes, id: string, ancestor: string) => crumbs(ns, id).some((n) => n.id === ancestor)
export const inTrash = (ns: Nodes, id: string) => id !== 'trash' && isInside(ns, id, 'trash')

export function resolve(ns: Nodes, cwd: string, path: string): FNode | undefined {
  let cur: FNode | undefined = path.startsWith('/') ? ns.root : ns[cwd]
  let segs = path.split('/').filter(Boolean)
  if (path === '~' || path.startsWith('~/')) { cur = ns.home; segs = segs.slice(1) }
  for (const s of segs) {
    if (!cur) return undefined
    if (s === '.') continue
    if (s === '..') { cur = cur.parent ? ns[cur.parent] : cur; continue }
    if (cur.type !== 'dir') return undefined
    cur = childNamed(ns, cur.id, s)
  }
  return cur
}
export function uniqueName(ns: Nodes, parent: string, name: string, skip?: string) {
  const taken = new Set(children(ns, parent).filter((n) => n.id !== skip).map((n) => n.name))
  if (!taken.has(name)) return name
  const i = name.lastIndexOf('.'), base = i > 0 ? name.slice(0, i) : name, e = i > 0 ? name.slice(i) : ''
  let k = 2
  while (taken.has(`${base} ${k}${e}`)) k++
  return `${base} ${k}${e}`
}
export function validName(name: string) {
  const n = name.trim()
  if (!n || n === '.' || n === '..') throw new FsError('名称无效')
  if (n.includes('/')) throw new FsError('名称不能包含 “/”')
  if (n.length > 200) throw new FsError('名称过长')
  return n
}
export function create(ns: Nodes, parent: string, name: string, data: Partial<FNode> = {}, now = Date.now()): [Nodes, FNode] {
  const p = ns[parent]
  if (!p || p.type !== 'dir') throw new FsError('目标文件夹不存在')
  const n: FNode = { id: uid(), type: 'file', parent, ctime: now, mtime: now, size: data.content != null ? byteLen(data.content) : 0, ...data, name: uniqueName(ns, parent, validName(name)) }
  if (n.type === 'file' && n.content == null && !n.blob && !n.gen) n.content = ''
  return [{ ...ns, [n.id]: n }, n]
}
export function write(ns: Nodes, id: string, content: string, now = Date.now()): Nodes {
  const n = ns[id]
  if (!n || n.type !== 'file') throw new FsError('文件不存在')
  return { ...ns, [id]: { ...n, content, blob: undefined, gen: undefined, size: byteLen(content), mtime: now } }
}
export function rename(ns: Nodes, id: string, name: string): Nodes {
  const n = ns[id]
  if (!n) throw new FsError('文件不存在')
  if (n.sys) throw new FsError('系统文件夹不能改名')
  const v = validName(name)
  if (v === n.name) return ns
  if (childNamed(ns, n.parent!, v)) throw new FsError(`“${v}”已存在，请换一个名称`)
  return { ...ns, [id]: { ...n, name: v, mtime: Date.now() } }
}
export function move(ns: Nodes, ids: string[], target: string): Nodes {
  if (ns[target]?.type !== 'dir') throw new FsError('目标不是文件夹')
  let out = ns
  for (const id of ids) {
    const n = out[id]
    if (!n || n.parent === target) continue
    if (n.sys) throw new FsError('系统文件夹不能移动')
    if (isInside(out, target, id)) throw new FsError('不能把文件夹移动到它自身内部')
    out = { ...out, [id]: { ...n, parent: target, from: undefined, name: uniqueName(out, target, n.name) } }
  }
  return out
}
export function copy(ns: Nodes, ids: string[], target: string): [Nodes, string[]] {
  if (ns[target]?.type !== 'dir') throw new FsError('目标不是文件夹')
  let out = ns
  const made: string[] = []
  const dup = (id: string, parent: string, top: boolean) => {
    const n = ns[id], nid = uid()
    let name = n.name
    if (top) {
      if (n.parent === parent) { const i = name.lastIndexOf('.'); name = n.type === 'file' && i > 0 ? `${name.slice(0, i)} 副本${name.slice(i)}` : `${name} 副本` }
      name = uniqueName(out, parent, name)
    }
    const kids = children(ns, id)
    out = { ...out, [nid]: { ...n, id: nid, parent, name, sys: undefined, from: undefined, ctime: Date.now() } }
    kids.forEach((k) => dup(k.id, nid, false))
    return nid
  }
  for (const id of ids) {
    if (!ns[id]) continue
    if (ns[id].type === 'dir' && isInside(ns, target, id)) throw new FsError('不能把文件夹复制到它自身内部')
    made.push(dup(id, target, true))
  }
  return [out, made]
}
export function trash(ns: Nodes, ids: string[]): Nodes {
  let out = ns
  for (const id of ids) {
    const n = out[id]
    if (!n || inTrash(out, id)) continue
    if (n.sys) throw new FsError(`“${n.name}”是系统文件夹，不能删除`)
    out = { ...out, [id]: { ...n, from: n.parent!, parent: 'trash', name: uniqueName(out, 'trash', n.name), mtime: Date.now() } }
  }
  return out
}
export function restore(ns: Nodes, ids: string[]): Nodes {
  let out = ns
  for (const id of ids) {
    const n = out[id]
    if (!n || n.parent !== 'trash') continue
    const to = n.from && out[n.from] && !inTrash(out, n.from) && n.from !== 'trash' ? n.from : 'desktop'
    out = { ...out, [id]: { ...n, parent: to, from: undefined, name: uniqueName(out, to, n.name) } }
  }
  return out
}
/** 彻底删除（含子项），返回不再被引用的二进制键 */
export function remove(ns: Nodes, ids: string[]): [Nodes, string[]] {
  const out = { ...ns }, gone: string[] = []
  const kill = (id: string) => { const n = out[id]; if (!n || n.sys) return; children(out, id).forEach((c) => kill(c.id)); if (n.blob) gone.push(n.blob); delete out[id] }
  ids.forEach(kill)
  const still = new Set(Object.values(out).map((n) => n.blob))
  return [out, gone.filter((b) => !still.has(b))]
}
export const totalSize = (ns: Nodes, id: string): number => { const n = ns[id]; return !n ? 0 : n.type === 'file' ? n.size : children(ns, id).reduce((a, c) => a + totalSize(ns, c.id), 0) }
export const search = (ns: Nodes, q: string, under = 'home') => { const k = q.trim().toLowerCase(); return k ? Object.values(ns).filter((n) => n.id !== under && n.name.toLowerCase().includes(k) && isInside(ns, n.id, under) && !inTrash(ns, n.id) && n.id !== 'trash') : [] }

export function defaultNodes(user = 'San', depth = 1): Nodes {
  const t = Date.now()
  const ns: Nodes = {}
  const dir = (id: string, name: string, parent: string | null) => (ns[id] = { id, name, parent, type: 'dir', size: 0, ctime: t, mtime: t, sys: true })
  dir('root', 'Macintosh HD', null); dir('apps', 'Applications', 'root'); dir('users', 'Users', 'root'); dir('home', user, 'users')
  dir('desktop', 'Desktop', 'home'); dir('documents', 'Documents', 'home'); dir('downloads', 'Downloads', 'home'); dir('pictures', 'Pictures', 'home'); dir('music', 'Music', 'home'); dir('movies', 'Movies', 'home'); dir('trash', '.Trash', 'home')
  const add = (id: string, parent: string, name: string, d: Partial<FNode>) => (ns[id] = { id, name, parent, type: 'file', size: d.content ? byteLen(d.content) : d.size ?? 0, ctime: t, mtime: t, ...d })
  add('f-welcome', 'desktop', '欢迎使用 MacVerse.txt', { content: `你好，${user}！\n\n这是第 ${depth} 层虚拟电脑。\n\n· 按 ESC 回到 3D 视角，系统会继续运行。\n· 在 Safari 中打开 macverse.local，可以看到电脑里的另一台电脑。\n· 点按 3D 键盘的键帽，字符会输入到当前软件。\n· 合上屏幕即可睡眠，重新打开后桌面保持原样。\n\n所有内容只保存在这个浏览器里。\n` })
  ns['d-project'] = { id: 'd-project', name: '网页示例', parent: 'desktop', type: 'dir', size: 0, ctime: t, mtime: t }
  add('f-html', 'd-project', 'index.html', { content: `<!doctype html>\n<html lang="zh-CN">\n  <head>\n    <meta charset="utf-8" />\n    <title>你好，MacVerse</title>\n    <link rel="stylesheet" href="style.css" />\n  </head>\n  <body>\n    <main>\n      <h1>你好，MacVerse</h1>\n      <p>修改左侧代码，预览会立即更新。</p>\n      <button id="btn">点按 <span>0</span> 次</button>\n    </main>\n    <script src="script.js"></script>\n  </body>\n</html>\n` })
  add('f-css', 'd-project', 'style.css', { content: `body {\n  margin: 0;\n  min-height: 100vh;\n  display: grid;\n  place-items: center;\n  font-family: system-ui, sans-serif;\n  color: #f4f4f8;\n  background: radial-gradient(circle at 30% 20%, #4a5bd0, #14152b 70%);\n}\nmain { text-align: center; }\nh1 { font-size: 44px; margin: 0 0 8px; }\nbutton {\n  margin-top: 18px;\n  padding: 12px 22px;\n  font-size: 16px;\n  border: 0;\n  border-radius: 999px;\n  background: #fff;\n  color: #14152b;\n  cursor: pointer;\n}\n` })
  add('f-js', 'd-project', 'script.js', { content: `const btn = document.querySelector('#btn')\nlet n = 0\nbtn.addEventListener('click', () => {\n  n++\n  btn.querySelector('span').textContent = n\n  console.log('点按次数', n)\n})\n` })
  add('f-todo', 'documents', '待办清单.txt', { content: '1. 看完开场动画\n2. 拆开电脑，认识每个零件\n3. 在 Safari 里再打开一台电脑\n4. 画一张画，存到桌面\n' })
  add('f-read', 'documents', '关于隐私.md', { content: '# 关于隐私\n\nMacVerse 不收集任何信息。\n\n- 文件、备忘录与设置保存在浏览器的 IndexedDB 中。\n- 只有你主动导入的文件才会进入虚拟文件系统。\n- 地图、天气与网页搜索需要联网，只有在你使用它们时才会发出请求。\n' })
  ;([['aurora', '极光'], ['dunes', '沙丘'], ['bangkok', '曼谷黄昏'], ['lagoon', '泻湖'], ['peaks', '群山']] as const).forEach(([k, n], i) => add('p-' + k, 'pictures', `${n}.jpg`, { gen: `wall:${k}`, mime: 'image/jpeg', size: [217289, 282251, 421302, 187406, 174396][i] }))
  ;['晨雾', '河畔夜航', '轨道'].forEach((n, i) => add('m-' + i, 'music', `${n}.wav`, { gen: `track:${i}`, mime: 'audio/wav', size: 2822444 }))
  return ns
}
