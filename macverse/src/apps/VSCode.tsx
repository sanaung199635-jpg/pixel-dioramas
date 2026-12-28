import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Files, FilePlus, FolderPlus, Play, RefreshCw, Save, SquareArrowOutUpRight, Terminal as TermI, Upload, X, Columns2 } from 'lucide-react'
import { EditorView, basicSetup } from 'codemirror'
import { EditorState, Compartment } from '@codemirror/state'
import { keymap } from '@codemirror/view'
import { indentWithTab } from '@codemirror/commands'
import { html } from '@codemirror/lang-html'
import { css } from '@codemirror/lang-css'
import { javascript } from '@codemirror/lang-javascript'
import { json } from '@codemirror/lang-json'
import { oneDark } from '@codemirror/theme-one-dark'
import type { AppProps } from './registry'
import { useCtx, useOS } from '../machine/context'
import { useData, useLocal, useMenus, useT, useWinKeys } from '../os/hooks'
import { isDark } from '../os/store'
import * as fs from '../os/vfs'
import type { FNode } from '../os/vfs'
import { RenameBox } from '../os/Desktop'
import { pickFiles } from '../core/util'
import { bundle } from './bundle'
import { Bar, Empty, IconBtn } from './ui'

const langOf = (n: string) => { const e = fs.ext(n); return /^html?$/.test(e) ? html() : e === 'css' ? css() : /^[jt]sx?$/.test(e) ? javascript({ jsx: e.endsWith('x'), typescript: e.startsWith('t') }) : e === 'json' ? json() : [] }
const DOT: Record<string, string> = { html: '#e8743b', css: '#4a9cf0', js: '#e9c83b', ts: '#3178c6', json: '#c9b458', md: '#7aa2c4' }
const editable = (n?: FNode) => !!n && n.type === 'file' && !n.blob && !n.gen
interface Log { l: string; a: string[]; id: number }

export function VSCode({ win, props }: AppProps) {
  const { os } = useCtx(), t = useT(), local = useLocal(), S = () => os.getState()
  const nodes = useOS((s) => s.nodes), dark = useOS(isDark)
  const start = props.node && editable(nodes[props.node]) ? props.node : nodes['f-html'] && !fs.inTrash(nodes, 'f-html') ? 'f-html' : null
  const [root, setRoot] = useState<string>(start ? nodes[start].parent! : 'documents')
  const [tabs, setTabs] = useState<string[]>(start ? [start] : [])
  const [cur, setCur] = useState<string | null>(start)
  const [buf, setBuf] = useState<Record<string, string>>({})
  const [shut, setShut] = useState<string[]>([])
  const [ren, setRen] = useState<string | null>(null)
  const [ui, setUi] = useData('code-ui', { side: true, prev: true, con: true, split: 0.55, size: 13.5 })
  const [doc, setDoc] = useState(''), [logs, setLogs] = useState<Log[]>([]), [rel, setRel] = useState(0)
  const [pos, setPos] = useState('1:1')
  const host = useRef<HTMLDivElement>(null), ev = useRef<EditorView | null>(null), states = useRef(new Map<string, EditorState>()), frame = useRef<HTMLIFrameElement>(null), curR = useRef(cur)
  const theme = useMemo(() => new Compartment(), [])
  curR.current = cur
  const rootN = nodes[root] ?? nodes.documents, file = cur ? nodes[cur] : undefined
  const open = (id: string) => { if (!editable(S().nodes[id])) { S().openNode(id); return } setTabs((l) => (l.includes(id) ? l : [...l, id])); setCur(id) }
  useEffect(() => { if (props.node && props.nonce) { const n = S().nodes[props.node]; if (n && !fs.isInside(S().nodes, n.id, root)) setRoot(n.parent!); open(props.node) } }, [props.nonce])

  // 每个文件保留各自的编辑器状态（撤销历史、光标）
  const look = (d: boolean) => (d ? oneDark : EditorView.theme({}, { dark: false }))
  useEffect(() => {
    if (!host.current) return
    const v = new EditorView({ parent: host.current, state: EditorState.create({}) }); ev.current = v
    return () => { v.destroy(); ev.current = null; states.current.clear() }
  }, [!!cur])
  useEffect(() => {
    const v = ev.current
    if (!v || !file || !cur) return
    let st = states.current.get(cur)
    if (!st) st = EditorState.create({ doc: buf[cur] ?? file.content ?? '', extensions: [basicSetup, keymap.of([indentWithTab]), langOf(file.name), theme.of(look(dark)), EditorView.lineWrapping, EditorState.tabSize.of(2), EditorView.updateListener.of((u) => { const id = curR.current; if (!id) return; states.current.set(id, u.state); if (u.docChanged) setBuf((b) => ({ ...b, [id]: u.state.doc.toString() })); if (u.selectionSet || u.docChanged) { const h = u.state.selection.main.head, l = u.state.doc.lineAt(h); setPos(`${l.number}:${h - l.from + 1}`) } })] })
    v.setState(st); v.dispatch({ effects: theme.reconfigure(look(dark)) }); v.focus()
  }, [cur, !!file])
  useEffect(() => { ev.current?.dispatch({ effects: theme.reconfigure(look(dark)) }) }, [dark])

  const dirty = (id: string) => buf[id] != null && buf[id] !== (nodes[id]?.content ?? '')
  const save = (id = cur) => { if (id && buf[id] != null && S().nodes[id]) os.setState({ nodes: fs.write(S().nodes, id, buf[id]) }) }
  const closeTab = async (id: string) => {
    if (dirty(id) && nodes[id]) { const r = await S().ask({ title: t(`要存储对“${nodes[id].name}”的更改吗？`, `Save changes to “${nodes[id].name}”?`), body: t('选择“不存储”会放弃更改。', 'Your changes will be lost otherwise.'), ok: t('存储', 'Save'), cancel: t('不存储', 'Don’t Save') }); if (r) save(id) }
    states.current.delete(id); setBuf((b) => { const { [id]: _, ...r } = b; return r })
    setTabs((l) => { const i = l.indexOf(id), n = l.filter((x) => x !== id); if (id === curR.current) setCur(n[Math.min(i, n.length - 1)] ?? null); return n })
  }
  useEffect(() => { const gone = tabs.filter((i) => !nodes[i] || fs.inTrash(nodes, i)); if (gone.length) { setTabs((l) => l.filter((x) => !gone.includes(x))); if (cur && gone.includes(cur)) setCur(tabs.find((x) => !gone.includes(x)) ?? null) } }, [nodes])
  // 关闭窗口时把未保存的内容写回文件，避免丢失
  const live = useRef({ buf, dirty }); live.current = { buf, dirty }
  useEffect(() => () => { let ns = S().nodes, ch = false; for (const [id, v] of Object.entries(live.current.buf)) if (ns[id] && ns[id].content !== v) { ns = fs.write(ns, id, v); ch = true } if (ch) setTimeout(() => os.setState({ nodes: ns })) }, [])

  // 实时预览
  const page = file && /^(html?|md)$/.test(fs.ext(file.name)) ? file : fs.children(nodes, file?.parent ?? root).find((n) => n.name === 'index.html') ?? tabs.map((i) => nodes[i]).find((n) => n && /^html?$/.test(fs.ext(n.name)))
  useEffect(() => { if (!ui.prev || !page) { setDoc(''); return } let dead = false; const i = setTimeout(async () => { const d = await bundle(S().nodes, page.id, buf); if (!dead) { setLogs([]); setDoc(d) } }, 350); return () => { dead = true; clearTimeout(i) } }, [page?.id, buf, ui.prev, rel, nodes])
  useEffect(() => { const h = (e: MessageEvent) => { if (e.source !== frame.current?.contentWindow || !e.data?.__mv) return; setLogs((l) => [...l, { l: String(e.data.l), a: (e.data.a ?? []).map(String), id: Math.random() }].slice(-200)) }; window.addEventListener('message', h); return () => window.removeEventListener('message', h) }, [])

  const dirOf = () => (file && fs.isInside(nodes, file.id, root) ? file.parent! : root)
  const mk = (type: 'file' | 'dir', dir = dirOf()) => { const n = S().put(type === 'dir' ? t('新文件夹', 'folder') : 'new.html', dir, type === 'dir' ? { type } : { content: '' }); if (n) { setShut((s) => s.filter((x) => x !== dir)); if (type === 'file') open(n.id); setRen(n.id) } }
  const imp = async () => { for (const f of await pickFiles('.html,.htm,.css,.js,.ts,.json,.md,.txt,image/*')) { const n = await S().importFile(f, dirOf()); if (n && editable(n)) open(n.id) } }
  const del = (id: string) => S().fsDo((n) => os.setState({ nodes: fs.trash(n, [id]) }))
  const menu = (e: React.MouseEvent, n: FNode) => { e.preventDefault(); e.stopPropagation(); const d = n.type === 'dir' ? n.id : n.parent!; os.setState({ menu: { ...local(e.clientX, e.clientY), items: [{ label: t('新建文件', 'New File'), on: () => mk('file', d) }, { label: t('新建文件夹', 'New Folder'), on: () => mk('dir', d) }, { sep: true }, { label: t('重新命名', 'Rename'), disabled: n.sys, on: () => setRen(n.id) }, { label: t('移到废纸篓', 'Move to Trash'), danger: true, disabled: n.sys, on: () => del(n.id) }] } }) }
  const popup = async () => { if (!page) return; save(); await new Promise((r) => setTimeout(r)); S().open('safari', { url: 'file://' + fs.pathOf(S().nodes, page.id) }) }
  useWinKeys(win, (e) => { if (!(e.ctrlKey || e.metaKey)) return; if (e.code === 'KeyS') { e.preventDefault(); e.shiftKey ? tabs.forEach((i) => save(i)) : save() } if (e.code === 'KeyB') { e.preventDefault(); setUi({ ...ui, side: !ui.side }) } })
  const folders = useMemo(() => Object.values(nodes).filter((n) => n.type === 'dir' && fs.isInside(nodes, n.id, 'home') && !fs.inTrash(nodes, n.id) && n.id !== 'trash'), [nodes])
  useMenus(win, [
    { label: 'file', items: () => [{ label: t('新建文件', 'New File'), on: () => mk('file') }, { label: t('打开文件夹', 'Open Folder'), sub: folders.map((n) => ({ label: fs.pathOf(nodes, n.id).replace(/^\/Users\/[^/]+/, '~'), checked: n.id === root, on: () => setRoot(n.id) })) }, { label: t('存储', 'Save'), key: 'Ctrl S', disabled: !cur, on: () => save() }, { label: t('全部存储', 'Save All'), on: () => tabs.forEach((i) => save(i)) }, { label: t('导入本地文件…', 'Import…'), on: imp }, { sep: true }] },
    { label: t('显示', 'View'), items: () => [{ label: t('资源管理器', 'Explorer'), checked: ui.side, on: () => setUi({ ...ui, side: !ui.side }) }, { label: t('实时预览', 'Live Preview'), checked: ui.prev, on: () => setUi({ ...ui, prev: !ui.prev }) }, { label: t('控制台', 'Console'), checked: ui.con, on: () => setUi({ ...ui, con: !ui.con }) }, { sep: true }, { label: t('放大字号', 'Zoom In'), on: () => setUi({ ...ui, size: Math.min(24, ui.size + 1) }) }, { label: t('缩小字号', 'Zoom Out'), on: () => setUi({ ...ui, size: Math.max(10, ui.size - 1) }) }] },
  ])
  const tree = (id: string, lv: number): React.ReactNode => fs.sorted(fs.children(nodes, id)).filter((n) => n.id !== 'trash').map((n) => <div key={n.id}>{ren === n.id ? <div className="vt" style={{ paddingLeft: 10 + lv * 13 }}><RenameBox name={n.name} done={(v) => { setRen(null); if (v != null) { S().fsDo((k) => os.setState({ nodes: fs.rename(k, n.id, v) })); states.current.delete(n.id) } }} /></div> : <button className={`vt ${n.id === cur ? 'on' : ''}`} data-node={n.name} style={{ paddingLeft: 10 + lv * 13 }} onClick={() => (n.type === 'dir' ? setShut((s) => (s.includes(n.id) ? s.filter((x) => x !== n.id) : [...s, n.id])) : open(n.id))} onContextMenu={(e) => menu(e, n)}>{n.type === 'dir' ? shut.includes(n.id) ? <ChevronRight size={13} /> : <ChevronDown size={13} /> : <i style={{ background: DOT[fs.ext(n.name)] ?? '#8b919c' }} />}{n.name}</button>}{n.type === 'dir' && !shut.includes(n.id) && lv < 8 && tree(n.id, lv + 1)}</div>)
  const drag = (e: React.PointerEvent) => { const box = (e.currentTarget as HTMLElement).parentElement!, r = box.getBoundingClientRect(); document.body.classList.add('resizing'); const mv = (v: PointerEvent) => setUi((u) => ({ ...u, split: Math.max(0.2, Math.min(0.8, (v.clientX - r.left) / r.width)) })), up = () => { document.body.classList.remove('resizing'); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up) }; window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up) }
  return (
    <div className={`vsc ${dark ? 'vd' : ''}`}>
      <Bar className="inset"><IconBtn label={t('资源管理器', 'Explorer')} on={ui.side} onClick={() => setUi({ ...ui, side: !ui.side })}><Files size={15} /></IconBtn><b className="vsc-t">{file ? `${file.name} — ` : ''}{rootN.name}</b><IconBtn label={t('存储', 'Save')} disabled={!cur || !dirty(cur)} onClick={() => save()}><Save size={15} /></IconBtn><IconBtn label={t('控制台', 'Console')} on={ui.con} onClick={() => setUi({ ...ui, con: !ui.con })}><TermI size={15} /></IconBtn><IconBtn label={t('实时预览', 'Live preview')} on={ui.prev} onClick={() => setUi({ ...ui, prev: !ui.prev })}><Columns2 size={15} /></IconBtn></Bar>
      <div className="vsc-m">
        {ui.side && <nav className="scroll" onContextMenu={(e) => menu(e, rootN)}><header><b>{rootN.name}</b><IconBtn label={t('新建文件', 'New file')} onClick={() => mk('file')}><FilePlus size={14} /></IconBtn><IconBtn label={t('新建文件夹', 'New folder')} onClick={() => mk('dir')}><FolderPlus size={14} /></IconBtn><IconBtn label={t('导入文件', 'Import')} onClick={imp}><Upload size={14} /></IconBtn></header>{tree(rootN.id, 0)}</nav>}
        <div className="vsc-e"><div className="vsc-w" style={{ width: ui.prev ? `${ui.split * 100}%` : '100%' }}>
          <div className="vtabs" role="tablist">{tabs.map((i) => nodes[i] && <div key={i} role="tab" aria-selected={i === cur} className={i === cur ? 'on' : ''} onClick={() => setCur(i)} onAuxClick={(e) => e.button === 1 && closeTab(i)}><i style={{ background: DOT[fs.ext(nodes[i].name)] ?? '#8b919c' }} />{nodes[i].name}<button aria-label={t('关闭标签', 'Close tab')} className={dirty(i) ? 'dirty' : ''} onClick={(e) => { e.stopPropagation(); closeTab(i) }}><X size={12} /></button></div>)}</div>
          {cur && file ? <div className="cm" ref={host} style={{ fontSize: ui.size }} /> : <Empty title={t('没有打开的文件', 'No open files')} body={t('从左侧选择文件，或新建一个。', 'Pick a file on the left or create one.')}><button className="btn pri" onClick={() => mk('file')}>{t('新建文件', 'New File')}</button></Empty>}</div>
          {ui.prev && <><i className="vsplit" onPointerDown={drag} /><div className="vprev"><header><Play size={12} /><span>{page?.name ?? t('没有可预览的网页', 'Nothing to preview')}</span><IconBtn label={t('重新载入预览', 'Reload')} onClick={() => setRel(rel + 1)}><RefreshCw size={13} /></IconBtn><IconBtn label={t('在 Safari 中打开', 'Open in Safari')} disabled={!page} onClick={popup}><SquareArrowOutUpRight size={13} /></IconBtn></header>{page ? <iframe key={rel} ref={frame} title={t('实时预览', 'Live preview')} sandbox="allow-scripts allow-modals allow-popups allow-forms" srcDoc={doc} /> : <div className="spin-wrap" />}
            {ui.con && <div className="vcon"><header>{t('控制台', 'Console')}<button onClick={() => setLogs([])}>{t('清空', 'Clear')}</button></header><div className="scroll">{logs.map((l) => <p key={l.id} className={l.l}>{l.a.join(' ')}</p>)}{!logs.length && <p className="dim">{t('console.log 的输出会显示在这里', 'console.log output appears here')}</p>}</div></div>}</div></>}
        </div>
      </div>
      <footer className="vfoot"><span>{cur && dirty(cur) ? t('● 未存储', '● Unsaved') : t('已存储', 'Saved')}</span><i className="grow" /><span>{t('行:列', 'Ln:Col')} {pos}</span><span>UTF-8</span><span>{file ? fs.ext(file.name).toUpperCase() || 'TXT' : ''}</span></footer>
    </div>
  )
}
