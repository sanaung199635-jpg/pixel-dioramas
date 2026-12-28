// 终端命令解释器：只读写虚拟文件系统，纯函数，便于测试。
import * as fs from '../os/vfs'
import type { FNode, Nodes } from '../os/vfs'
import { fmtBytes } from '../core/util'

export interface ShellCtx { nodes: Nodes; cwd: string; user: string; host: string; history: string[]; open?: (id: string) => void; openApp?: (name: string) => boolean; now?: Date }
export interface ShellOut { out: string; err?: boolean; nodes: Nodes; cwd: string; clear?: boolean; exit?: boolean }
export const COMMANDS: Record<string, string> = {
  help: '显示可用命令', ls: '列出目录内容（-l 详细，-a 全部）', cd: '切换目录', pwd: '显示当前路径', mkdir: '新建目录（-p 递归）', touch: '新建空文件或更新时间', cat: '显示文件内容', echo: '输出文字，可用 > 或 >> 写入文件',
  clear: '清空屏幕', date: '显示日期与时间', rm: '移到废纸篓（目录需 -r）', cp: '复制文件（目录需 -r）', mv: '移动或重新命名', tree: '以树形显示目录', find: '按名称搜索', grep: '在文件中搜索文字', head: '显示前 10 行', tail: '显示后 10 行', wc: '统计行数、词数、字节数', sort: '按行排序',
  open: '用默认软件打开文件，或 open -a 软件名', whoami: '当前用户', uname: '系统名称', history: '命令历史', which: '判断命令是否存在', cal: '显示本月日历', neofetch: '系统信息', exit: '关闭窗口',
}
/** 拆分命令行，支持引号与反斜杠 */
export function tokenize(s: string): { v: string; q: boolean }[] {
  const r: { v: string; q: boolean }[] = []
  let cur = '', has = false, q = '', quoted = false
  const push = () => { if (has) r.push({ v: cur, q: quoted }); cur = ''; has = false; quoted = false }
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (q) { if (c === q) q = ''; else if (c === '\\' && q === '"' && /["\\$]/.test(s[i + 1] ?? '')) cur += s[++i]; else cur += c }
    else if (c === '"' || c === "'") { q = c; has = true; quoted = true }
    else if (c === '\\' && i + 1 < s.length) { cur += s[++i]; has = true }
    else if (/\s/.test(c)) push()
    else if (c === '>' || c === '|' || c === ';' || (c === '&' && s[i + 1] === '&')) { push(); const two = c === '&' || (c === '>' && s[i + 1] === '>'); if (two) i++; r.push({ v: two ? c + c : c, q: false }) }
    else { cur += c; has = true }
  }
  if (q) throw new Error('引号没有闭合')
  push()
  return r
}
const OPS = new Set(['>', '>>', '|', ';', '&&'])
export const tilde = (ns: Nodes, id: string) => fs.pathOf(ns, id).replace(fs.pathOf(ns, 'home'), '~')

export function run(line: string, c: ShellCtx): ShellOut {
  let nodes = c.nodes, cwd = c.cwd, out = '', bad = false, clear = false, exit = false
  let tk: { v: string; q: boolean }[]
  try { tk = tokenize(line) } catch (e) { return { out: `zsh: ${(e as Error).message}`, err: true, nodes, cwd } }
  // 按 ; 和 && 切分
  const groups: { t: typeof tk; and: boolean }[] = [{ t: [], and: false }]
  for (const x of tk) if (!x.q && (x.v === ';' || x.v === '&&')) groups.push({ t: [], and: x.v === '&&' }); else groups[groups.length - 1].t.push(x)
  let ok = true
  for (const g of groups) {
    if (!g.t.length || (g.and && !ok)) continue
    let to: string | null = null, app = false
    const cmds: string[][] = [[]]
    ok = true
    for (let i = 0; i < g.t.length; i++) {
      const x = g.t[i]
      if (!x.q && OPS.has(x.v)) {
        if (x.v === '|') cmds.push([])
        else { to = g.t[++i]?.v ?? null; app = x.v === '>>'; if (!to) { out += 'zsh: 缺少重定向目标\n'; ok = false } }
      } else cmds[cmds.length - 1].push(x.q ? x.v : x.v.replace(/^~(?=\/|$)/, fs.pathOf(nodes, 'home')).replace(/\$(HOME|USER|PWD)/g, (_, k) => (k === 'USER' ? c.user : fs.pathOf(nodes, k === 'HOME' ? 'home' : cwd))))
    }
    if (!ok) { bad = true; continue }
    let pipe: string | null = null
    try {
      for (const a of cmds) if (a.length) pipe = exec(a[0], a.slice(1), pipe)
      if (to !== null) { writeTo(to, pipe ?? '', app); pipe = '' }
      if (pipe) out += pipe.endsWith('\n') ? pipe : pipe + '\n'
    } catch (e) { ok = false; bad = true; out += (e as Error).message + '\n' }
  }
  return { out: out.replace(/\n$/, ''), err: bad, nodes, cwd, clear, exit }

  function split(p: string): [FNode, string] {
    const s = p.replace(/\/+$/, ''), i = s.lastIndexOf('/')
    const d = i < 0 ? nodes[cwd] : i === 0 ? nodes.root : fs.resolve(nodes, cwd, s.slice(0, i))
    if (!d || d.type !== 'dir') throw new Error(`没有那个目录: ${i < 0 ? '.' : s.slice(0, i)}`)
    return [d, s.slice(i + 1)]
  }
  function writeTo(p: string, v: string, add: boolean) {
    if (v && !v.endsWith('\n')) v += '\n'
    const n = fs.resolve(nodes, cwd, p)
    if (n?.type === 'dir') throw new Error(`zsh: 是一个目录: ${p}`)
    if (n) { if (n.blob || n.gen) throw new Error(`zsh: 不能写入二进制文件: ${p}`); nodes = fs.write(nodes, n.id, add ? (n.content ?? '') + v : v) }
    else { const [d, name] = split(p); nodes = fs.create(nodes, d.id, name, { content: v })[0] }
  }
  function exec(cmd: string, raw: string[], stdin: string | null): string {
    const flags = raw.filter((a) => /^-[a-zA-Z]+$/.test(a)).join(''), args = cmd === 'echo' ? raw : raw.filter((a) => !/^-[a-zA-Z]+$/.test(a))
    const F = (f: string) => flags.includes(f)
    const need = (p: string) => { const n = fs.resolve(nodes, cwd, p); if (!n) throw new Error(`${cmd}: ${p}: 没有那个文件或目录`); return n }
    const file = (p: string) => { const n = need(p); if (n.type === 'dir') throw new Error(`${cmd}: ${p}: 是一个目录`); if (n.blob || n.gen) throw new Error(`${cmd}: ${p}: 二进制文件（${fmtBytes(n.size)}），请用 open 打开`); return n.content ?? '' }
    const input = () => (args.length ? args.map(file).join('') : stdin ?? (() => { throw new Error(`${cmd}: 缺少文件名`) })())
    const vis = (d: string) => fs.sorted(fs.children(nodes, d)).filter((n) => F('a') || !n.name.startsWith('.'))
    const guard = (n: FNode) => { if (n.sys || n.id === 'home' || n.id === 'root') throw new Error(`${cmd}: ${n.name}: 系统目录受保护`); if (fs.isInside(nodes, cwd, n.id)) throw new Error(`${cmd}: 不能操作当前所在目录`) }
    switch (cmd) {
      case 'help': return '可用命令：\n' + Object.entries(COMMANDS).map(([k, v]) => `  ${k.padEnd(10)}${v}`).join('\n') + '\n\n支持 | 管道、> 与 >> 重定向、&& 与 ; 连接。Tab 补全，↑↓ 浏览历史。\n终端只能访问虚拟文件系统。'
      case 'ls': {
        const l = args.length ? args.map(need) : [nodes[cwd]]
        const one = (n: FNode) => {
          const k = n.type === 'dir' ? vis(n.id) : [n]
          if (!F('l')) return k.map((x) => x.name + (x.type === 'dir' ? '/' : '')).join(k.some((x) => x.name.includes(' ')) || F('1') ? '\n' : '  ')
          return `total ${k.length}\n` + k.map((x) => { const d = new Date(x.mtime); return `${x.type === 'dir' ? 'drwxr-xr-x' : '-rw-r--r--'}  ${c.user}  ${String(fs.totalSize(nodes, x.id)).padStart(8)}  ${d.getMonth() + 1}月${String(d.getDate()).padStart(2)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}  ${x.name}` }).join('\n')
        }
        return l.length === 1 ? one(l[0]) : l.map((n, i) => `${args[i]}:\n${one(n)}`).join('\n\n')
      }
      case 'cd': { const n = args[0] ? need(args[0]) : nodes.home; if (n.type !== 'dir') throw new Error(`cd: 不是目录: ${args[0]}`); cwd = n.id; return '' }
      case 'pwd': return fs.pathOf(nodes, cwd)
      case 'mkdir':
        if (!args.length) throw new Error('mkdir: 缺少目录名')
        for (const p of args) {
          if (F('p')) { let d = p.startsWith('/') ? nodes.root : nodes[cwd]; for (const s of p.split('/').filter(Boolean)) { const n = fs.resolve(nodes, d.id, s); if (n) { if (n.type !== 'dir') throw new Error(`mkdir: ${s}: 不是目录`); d = n } else { const [ns, m] = fs.create(nodes, d.id, s, { type: 'dir' }); nodes = ns; d = m } } }
          else { if (fs.resolve(nodes, cwd, p)) throw new Error(`mkdir: ${p}: 文件已存在`); const [d, name] = split(p); nodes = fs.create(nodes, d.id, name, { type: 'dir' })[0] }
        }
        return ''
      case 'touch':
        if (!args.length) throw new Error('touch: 缺少文件名')
        for (const p of args) { const n = fs.resolve(nodes, cwd, p); if (n) nodes = { ...nodes, [n.id]: { ...n, mtime: Date.now() } }; else { const [d, name] = split(p); nodes = fs.create(nodes, d.id, name, { content: '' })[0] } }
        return ''
      case 'cat': return input()
      case 'echo': { const n = args[0] === '-n'; return (n ? args.slice(1) : args).join(' ') + (n ? '' : '\n') }
      case 'clear': clear = true; return ''
      case 'date': return (c.now ?? new Date()).toLocaleString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'short' })
      case 'rm': {
        if (!args.length) throw new Error('rm: 缺少文件名')
        const l = args.map(need)
        for (const n of l) { guard(n); if (n.type === 'dir' && !F('r') && !F('R')) throw new Error(`rm: ${n.name}: 是一个目录（请使用 -r）`) }
        nodes = fs.trash(nodes, l.map((n) => n.id)); return ''
      }
      case 'cp': case 'mv': {
        if (args.length < 2) throw new Error(`${cmd}: 需要来源与目标`)
        const dst = args[args.length - 1], srcs = args.slice(0, -1).map(need), d = fs.resolve(nodes, cwd, dst)
        if (srcs.length > 1 && d?.type !== 'dir') throw new Error(`${cmd}: 目标不是目录: ${dst}`)
        for (const s of srcs) {
          if (cmd === 'mv') guard(s); else if (s.type === 'dir' && !F('r') && !F('R')) throw new Error(`cp: ${s.name}: 是一个目录（请使用 -r）`)
          let dir: string, name = s.name
          if (d?.type === 'dir') dir = d.id
          else { const [p, nm] = split(dst); dir = p.id; name = nm; if (d) { if (d.id === s.id) return ''; nodes = fs.trash(nodes, [d.id]) } }
          if (cmd === 'cp') { const [ns, ids] = fs.copy(nodes, [s.id], dir); nodes = ns; if (nodes[ids[0]].name !== name && !fs.childNamed(nodes, dir, name)) nodes = fs.rename(nodes, ids[0], name) }
          else { if (s.parent !== dir) nodes = fs.move(nodes, [s.id], dir); if (nodes[s.id].name !== name) nodes = fs.rename(nodes, s.id, name) }
        }
        return ''
      }
      case 'tree': {
        const r = args[0] ? need(args[0]) : nodes[cwd], L = [r.id === cwd ? '.' : r.name]; let d = 0, f = 0
        const w = (id: string, pre: string, lv: number) => { const k = vis(id); k.forEach((n, i) => { const e = i === k.length - 1; L.push(pre + (e ? '└── ' : '├── ') + n.name); if (n.type === 'dir') { d++; if (lv < 6) w(n.id, pre + (e ? '    ' : '│   '), lv + 1) } else f++ }) }
        if (r.type === 'dir') w(r.id, '', 0)
        return L.join('\n') + `\n\n${d} 个目录，${f} 个文件`
      }
      case 'find': { const q = (args.length > 1 && !raw.includes('-name') ? args[1] : args[raw.includes('-name') ? args.length - 1 : 0]) ?? ''; const under = raw.includes('-name') && args.length > 1 ? need(args[0]).id : cwd; return fs.search(nodes, q.replace(/\*/g, ''), under).map((n) => fs.pathOf(nodes, n.id)).join('\n') }
      case 'grep': { const [p, ...f] = args; if (!p) throw new Error('grep: 缺少搜索内容'); const src = f.length ? f.map((x) => [x, file(x)] as const) : [['', stdin ?? ''] as const]; const m = F('i') ? (s: string) => s.toLowerCase().includes(p.toLowerCase()) : (s: string) => s.includes(p); return src.flatMap(([n, s]) => s.split('\n').flatMap((l, i) => (m(l) ? [(f.length > 1 ? n + ':' : '') + (F('n') ? i + 1 + ':' : '') + l] : []))).join('\n') }
      case 'head': return input().split('\n').slice(0, 10).join('\n')
      case 'tail': return input().replace(/\n$/, '').split('\n').slice(-10).join('\n')
      case 'sort': return input().replace(/\n$/, '').split('\n').sort((a, b) => a.localeCompare(b, 'zh-CN')).join('\n')
      case 'wc': { const s = input(); return `${String((s.match(/\n/g) ?? []).length).padStart(8)}${String((s.trim().match(/\S+/g) ?? []).length).padStart(8)}${String(fs.byteLen(s)).padStart(8)} ${args.join(' ')}` }
      case 'open': { if (raw[0] === '-a') { if (!c.openApp?.(raw.slice(1).join(' '))) throw new Error(`open: 找不到软件: ${raw.slice(1).join(' ')}`); return '' } if (!args.length) throw new Error('open: 缺少文件名'); args.map(need).forEach((n) => c.open?.(n.id)); return '' }
      case 'whoami': return c.user.toLowerCase()
      case 'uname': return F('a') ? 'MacVerse 1.0 (virtual) arm64' : 'MacVerse'
      case 'history': return c.history.map((h, i) => `${String(i + 1).padStart(5)}  ${h}`).join('\n')
      case 'which': return args.map((a) => (COMMANDS[a] ? `/usr/bin/${a}` : `${a} not found`)).join('\n')
      case 'cal': { const n = c.now ?? new Date(), y = n.getFullYear(), m = n.getMonth(), f = new Date(y, m, 1).getDay(), L = new Date(y, m + 1, 0).getDate(); let s = `     ${y}年 ${m + 1}月\n日 一 二 三 四 五 六\n` + '   '.repeat(f); for (let i = 1; i <= L; i++) s += String(i).padStart(2) + ((f + i) % 7 ? ' ' : '\n'); return s }
      case 'neofetch': return `\n    __  ___           ${c.user.toLowerCase()}@${c.host}\n   /  |/  /___ _____  -----------------\n  / /|_/ / __ \`/ __/  系统  MacVerse OS 1.0（模拟）\n / /  / / /_/ / /_    芯片  M4 Max（模拟）\n/_/  /_/\\__,_/\\__/    终端  zsh（模拟）\n                      文件  ${Object.values(nodes).filter((n) => n.type === 'file').length} 个虚拟文件\n`
      case 'exit': exit = true; return ''
      case 'sudo': throw new Error('sudo: 虚拟系统没有管理员权限')
      default: throw new Error(`zsh: 找不到命令: ${cmd}（输入 help 查看可用命令）`)
    }
  }
}
/** Tab 补全：返回替换后的整行与候选 */
export function complete(line: string, c: { nodes: Nodes; cwd: string }): { line: string; opts: string[] } {
  const m = line.match(/(?:[^\s\\]|\\.)*$/)!, w = m[0].replace(/\\(.)/g, '$1'), head = line.slice(0, m.index)
  if (!head.trim()) { const o = Object.keys(COMMANDS).filter((k) => k.startsWith(w)); return { line: o.length === 1 ? head + o[0] + ' ' : head + (common(o) || w), opts: o } }
  const i = w.lastIndexOf('/'), dir = i < 0 ? c.nodes[c.cwd] : fs.resolve(c.nodes, c.cwd, w.slice(0, i) || '/'), pre = w.slice(i + 1)
  if (!dir || dir.type !== 'dir') return { line, opts: [] }
  const l = fs.sorted(fs.children(c.nodes, dir.id)).filter((n) => n.name.startsWith(pre) && (pre || !n.name.startsWith('.'))), e = (s: string) => s.replace(/([\s'"\\;|&>])/g, '\\$1'), base = head + e(w.slice(0, i + 1))
  if (l.length === 1) return { line: base + e(l[0].name) + (l[0].type === 'dir' ? '/' : ' '), opts: [] }
  return { line: base + e(common(l.map((n) => n.name)) || pre), opts: l.map((n) => n.name) }
}
const common = (l: string[]) => { if (!l.length) return ''; let p = l[0]; for (const s of l) while (!s.startsWith(p)) p = p.slice(0, -1); return p }
