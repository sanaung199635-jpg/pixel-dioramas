import { useEffect, useRef, useState } from 'react'
import type { AppProps } from './registry'
import { useCtx, useOS } from '../machine/context'
import { useData, useMenus, useT } from '../os/hooks'
import { complete, run, tilde } from './shell'
import { allApps } from '../os/store'

interface Line { p?: string; s: string; err?: boolean }
export function Terminal({ win, props }: AppProps) {
  const { os, rig } = useCtx(), t = useT(), S = () => os.getState()
  const user = useOS((s) => s.settings.userName), nodes = useOS((s) => s.nodes)
  const [cwd, setCwd] = useState<string>(props.cwd ?? 'home')
  const [lines, setLines] = useState<Line[]>([{ s: t('MacVerse 终端（沙箱）。只能访问虚拟文件系统，输入 help 查看命令。', 'MacVerse Terminal (sandboxed). Virtual files only. Type help for commands.') }])
  const [v, setV] = useState('')
  const [hist, setHist] = useData<string[]>('term-hist', [])
  const [size, setSize] = useData('term-size', 13)
  const hi = useRef(-1), end = useRef<HTMLDivElement>(null), inp = useRef<HTMLInputElement>(null)
  const dir = nodes[cwd] ? cwd : 'home', prompt = `${user.toLowerCase()}@macverse ${tilde(nodes, dir)} %`
  useEffect(() => { end.current?.parentElement?.scrollTo(0, 1e9) }, [lines])
  useEffect(() => { S().patch(win, { title: `${user.toLowerCase()} — ${tilde(nodes, dir)} — zsh` }) }, [dir])
  useEffect(() => { const i = setTimeout(() => inp.current?.focus({ preventScroll: true }), 80); return () => clearTimeout(i) }, [])
  const exec = (line: string) => {
    const h = line.trim() ? [...hist.filter((x) => x !== line), line].slice(-200) : hist
    if (line.trim()) setHist(h)
    hi.current = -1; setV('')
    const r = run(line, { nodes: S().nodes, cwd: dir, user, host: 'macverse', history: h, open: (id) => S().openNode(id), openApp: (n) => { const a = allApps(S()).find((x) => [x.id, x.zh, x.en].some((k) => k.toLowerCase() === n.trim().toLowerCase())); if (a) S().open(a.id); return !!a } })
    if (r.nodes !== S().nodes) os.setState({ nodes: r.nodes })
    setCwd(r.cwd)
    if (r.exit) { S().close(win); return }
    setLines((l) => (r.clear ? [] : [...l, { p: prompt, s: line }, ...(r.out ? [{ s: r.out, err: r.err }] : [])].slice(-400)))
  }
  const key = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter') { e.preventDefault(); exec(v) }
    else if (e.key === 'Tab') { e.preventDefault(); const c = complete(v, { nodes: S().nodes, cwd: dir }); setV(c.line); if (c.opts.length > 1 && c.line === v) setLines((l) => [...l, { p: prompt, s: v }, { s: c.opts.join('  ') }]) }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); if (!hist.length) return; const n = hi.current < 0 ? hist.length : hi.current, i = Math.max(0, n + (e.key === 'ArrowUp' ? -1 : 1)); if (i >= hist.length) { hi.current = -1; setV('') } else { hi.current = i; setV(hist[i]) } }
    else if (e.ctrlKey && e.code === 'KeyL') { e.preventDefault(); setLines([]) }
    else if (e.ctrlKey && e.code === 'KeyC' && !getSelection()?.toString() && inp.current!.selectionStart === inp.current!.selectionEnd) { e.preventDefault(); setLines((l) => [...l, { p: prompt, s: v + '^C' }]); setV('') }
  }
  useMenus(win, [{ label: t('显示', 'View'), items: () => [{ label: t('放大文字', 'Bigger'), on: () => setSize(Math.min(22, size + 1)) }, { label: t('缩小文字', 'Smaller'), on: () => setSize(Math.max(10, size - 1)) }, { sep: true }, { label: t('清空屏幕', 'Clear'), on: () => setLines([]) }] }])
  return (
    <div className="term scroll" style={{ fontSize: size }} onClick={() => { if (!getSelection()?.toString()) inp.current?.focus({ preventScroll: true }); void rig }}>
      {lines.map((l, i) => <div key={i} className={l.err ? 'err' : ''}>{l.p && <span className="pr">{l.p} </span>}{l.s}</div>)}
      <div className="tin" ref={end}><span className="pr">{prompt}</span><input ref={inp} type="text" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={key} spellCheck={false} autoComplete="off" autoCapitalize="off" aria-label={t('命令', 'Command')} /></div>
    </div>
  )
}
