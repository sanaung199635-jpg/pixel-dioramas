import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Clapperboard, Download, FileText, FolderPlus, HardDrive, House, Image, LayoutGrid, List, Monitor, Music, Trash2, Upload, AppWindow } from 'lucide-react'
import type { AppProps } from './registry'
import { useCtx, useOS } from '../machine/context'
import { useLocal, useMenus, useT, useWinKeys } from '../os/hooks'
import * as fs from '../os/vfs'
import type { FNode } from '../os/vfs'
import { Thumb, RenameBox } from '../os/Desktop'
import { nodeMenu, exportNodes, getInfo } from '../os/nodeMenu'
import { Bar, Empty, IconBtn, SearchBox, Seg, Side, SideItem } from './ui'
import { fmtBytes, pickFiles } from '../core/util'
import { allApps, type MenuItem } from '../os/store'
import { AppIcon } from './icons'

export function Finder({ win, props }: AppProps) {
  const c = useCtx(), { os, rig } = c, t = useT(), local = useLocal()
  const nodes = useOS((s) => s.nodes), clip = useOS((s) => s.clip), lang = useOS((s) => s.settings.lang)
  const [hist, setHist] = useState<{ l: string[]; i: number }>({ l: [props.dir ?? 'home'], i: 0 })
  const [view, setView] = useState<'icon' | 'list'>('icon')
  const [sel, setSel] = useState<string[]>([])
  const [edit, setEdit] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<{ k: 'name' | 'mtime' | 'size' | 'kind'; d: 1 | -1 }>({ k: 'name', d: 1 })
  const [over, setOver] = useState<string | null>(null)
  const anchor = useRef<string | null>(null)
  const S = () => os.getState()
  const dir = nodes[hist.l[hist.i]] ? hist.l[hist.i] : 'home'
  const go = (id: string) => { setHist((h) => ({ l: [...h.l.slice(0, h.i + 1), id], i: h.i + 1 })); setSel([]); setQ('') }
  useEffect(() => { if (props.dir && props.nonce && props.dir !== dir) go(props.dir) }, [props.nonce])
  useEffect(() => { os.getState().patch(win, { title: label(nodes[dir]) }) }, [dir, lang])

  const NAMES: Record<string, [string, string]> = { desktop: ['桌面', 'Desktop'], documents: ['文稿', 'Documents'], downloads: ['下载', 'Downloads'], pictures: ['图片', 'Pictures'], music: ['音乐', 'Music'], movies: ['影片', 'Movies'], apps: ['应用程序', 'Applications'], users: ['用户', 'Users'], root: ['Macintosh HD', 'Macintosh HD'], trash: ['废纸篓', 'Trash'] }
  const label = (n: FNode) => (NAMES[n.id] ? t(...NAMES[n.id]) : n.name)

  const list = useMemo(() => {
    const l = q.trim() ? fs.search(nodes, q, dir === 'apps' ? 'home' : dir) : fs.sorted(fs.children(nodes, dir)).filter((n) => n.id !== 'trash')
    if (sort.k === 'name' && sort.d === 1) return l
    const v = (n: FNode): any => (sort.k === 'size' ? fs.totalSize(nodes, n.id) : sort.k === 'kind' ? fs.kindOf(n) : sort.k === 'mtime' ? n.mtime : n.name)
    return [...l].sort((a, b) => { const x = v(a), y = v(b); return (typeof x === 'string' ? x.localeCompare(y, 'zh-CN') : x - y) * sort.d })
  }, [nodes, dir, q, sort])

  const open = (n: FNode) => (n.type === 'dir' ? go(n.id) : S().openNode(n.id))
  const mk = (type: 'dir' | 'file') => { const f = S().put(type === 'dir' ? t('未命名文件夹', 'untitled folder') : t('未命名.txt', 'untitled.txt'), dir, type === 'dir' ? { type } : { content: '' }); if (f) { setSel([f.id]); setEdit(f.id) } }
  const imp = async () => { const ids: string[] = []; for (const f of await pickFiles('*/*')) { const n = await S().importFile(f, dir); if (n) ids.push(n.id) } setSel(ids) }
  const del = () => { if (!sel.length) return; S().fsDo((n) => os.setState({ nodes: fs.trash(n, sel) })); setSel([]) }
  const rename = (id: string, v: string | null) => { setEdit(null); if (v != null) S().fsDo((n) => os.setState({ nodes: fs.rename(n, id, v) })) }
  const cmd = (a: string) => { if (a === 'copy' || a === 'cut') sel.length && os.setState({ clip: { op: a, ids: sel } }); else if (a === 'paste') S().paste(dir); else if (a === 'selectAll') setSel(list.map((n) => n.id)) }

  useWinKeys(win, (e) => {
    if (edit || (e.target as HTMLElement).closest('input,textarea')) return
    const mod = e.ctrlKey || e.metaKey
    const k = mod && ({ KeyC: 'copy', KeyX: 'cut', KeyV: 'paste', KeyA: 'selectAll' } as any)[e.code]
    if (k) { e.preventDefault(); cmd(k); return }
    const i = list.findIndex((n) => n.id === sel[sel.length - 1])
    if (e.key === 'Delete' || (mod && e.key === 'Backspace')) del()
    else if (e.key === 'F2' || (e.key === 'Enter' && sel.length === 1)) { e.preventDefault(); if (!nodes[sel[0]].sys) setEdit(sel[0]) }
    else if (e.key === 'Backspace' && nodes[dir].parent) go(nodes[dir].parent!)
    else if (e.key.startsWith('Arrow') && list.length) {
      e.preventDefault()
      const cols = view === 'icon' ? Math.max(1, Math.floor((rig.osEl!.querySelector<HTMLElement>(`[data-win="${win}"] .f-grid`)?.clientWidth ?? 500) / 112)) : 1
      const d = { ArrowDown: cols, ArrowUp: -cols, ArrowRight: view === 'icon' ? 1 : 0, ArrowLeft: view === 'icon' ? -1 : 0 }[e.key] ?? 0
      setSel([list[Math.max(0, Math.min(list.length - 1, i < 0 ? 0 : i + d))].id])
    }
  })
  useEffect(() => {
    const h = (e: Event) => { if (S().focus === win) cmd((e as CustomEvent).detail) }
    const el = rig.osEl!
    el.addEventListener('macverse-edit', h)
    return () => el.removeEventListener('macverse-edit', h)
  })
  const fileMenu = (): MenuItem[] => [
    { label: t('新建文件夹', 'New Folder'), on: () => mk('dir') }, { label: t('新建文本文稿', 'New Text Document'), on: () => mk('file') }, { sep: true },
    { label: t('导入文件…', 'Import Files…'), on: imp }, { label: t('导出所选项…', 'Export Selection…'), disabled: !sel.length, on: () => { exportNodes(c, sel) } }, { sep: true },
    { label: t('显示简介', 'Get Info'), disabled: sel.length !== 1, on: () => getInfo(c, sel[0]) }, { label: t('移到废纸篓', 'Move to Trash'), disabled: !sel.length, on: del }, { sep: true },
  ]
  useMenus(win, [
    { label: 'file', items: fileMenu },
    { label: t('显示', 'View'), items: () => [{ label: t('为图标', 'as Icons'), checked: view === 'icon', on: () => setView('icon') }, { label: t('为列表', 'as List'), checked: view === 'list', on: () => setView('list') }, { sep: true }, ...(['name', 'mtime', 'size', 'kind'] as const).map((k) => ({ label: t({ name: '按名称排序', mtime: '按修改日期排序', size: '按大小排序', kind: '按种类排序' }[k], { name: 'Sort by Name', mtime: 'Sort by Date', size: 'Sort by Size', kind: 'Sort by Kind' }[k]), checked: sort.k === k, on: () => setSort({ k, d: 1 }) }))] },
    { label: t('前往', 'Go'), items: () => [{ label: t('上层文件夹', 'Enclosing Folder'), disabled: !nodes[dir].parent, on: () => go(nodes[dir].parent!) }, { sep: true }, ...(['home', 'desktop', 'documents', 'downloads', 'pictures', 'apps'] as const).map((k) => ({ label: label(nodes[k]), on: () => go(k) }))] },
  ])
  const click = (e: React.MouseEvent, n: FNode) => {
    e.stopPropagation()
    if (e.shiftKey && anchor.current) { const a = list.findIndex((x) => x.id === anchor.current), b = list.findIndex((x) => x.id === n.id); setSel(list.slice(Math.min(a, b), Math.max(a, b) + 1).map((x) => x.id)) }
    else if (e.ctrlKey || e.metaKey) setSel((s) => (s.includes(n.id) ? s.filter((x) => x !== n.id) : [...s, n.id]))
    else setSel([n.id])
    if (!e.shiftKey) anchor.current = n.id
  }
  const ctx = (e: React.MouseEvent, n?: FNode) => {
    e.preventDefault(); e.stopPropagation()
    const p = local(e.clientX, e.clientY)
    const ids = n ? (sel.includes(n.id) ? sel : [n.id]) : []
    if (n) setSel(ids)
    os.setState({ menu: { ...p, items: n ? nodeMenu(c, ids, { rename: () => setEdit(n.id) }) : [...fileMenu().slice(0, 4), { sep: true }, { label: t('粘贴项目', 'Paste'), disabled: !clip, on: () => S().paste(dir) }, { label: t('在终端中打开', 'Open in Terminal'), on: () => { S().open('terminal', { cwd: dir }, true) } }] } })
  }
  const drop = async (e: React.DragEvent, target: string) => {
    e.preventDefault(); e.stopPropagation(); setOver(null)
    const ids = e.dataTransfer.getData('macverse/nodes')
    if (ids) { if (target === 'trash') S().fsDo((n) => os.setState({ nodes: fs.trash(n, JSON.parse(ids)) })); else S().fsDo((n) => os.setState({ nodes: fs.move(n, JSON.parse(ids), target) })) }
    else for (const f of [...e.dataTransfer.files]) await S().importFile(f, target)
  }
  const dnd = (n: FNode) => ({
    draggable: edit !== n.id && !n.sys,
    onDragStart: (e: React.DragEvent) => { const ids = sel.includes(n.id) ? sel : [n.id]; setSel(ids); e.dataTransfer.setData('macverse/nodes', JSON.stringify(ids)); e.dataTransfer.effectAllowed = 'move' },
    ...(n.type === 'dir' ? { 'data-drop': n.id, onDragOver: (e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); setOver(n.id) }, onDragLeave: () => setOver(null), onDrop: (e: React.DragEvent) => drop(e, n.id) } : {}),
  })
  const FAV: [string, React.ReactNode][] = [['apps', <AppWindow size={15} key="1" />], ['desktop', <Monitor size={15} key="2" />], ['documents', <FileText size={15} key="3" />], ['downloads', <Download size={15} key="4" />], ['pictures', <Image size={15} key="5" />], ['music', <Music size={15} key="6" />], ['movies', <Clapperboard size={15} key="7" />], ['home', <House size={15} key="8" />]]
  const dt = (v: number) => new Date(v).toLocaleString(lang === 'en' ? 'en-US' : 'zh-CN', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  const kind = (n: FNode) => ({ dir: t('文件夹', 'Folder'), image: t('图像', 'Image'), audio: t('音频', 'Audio'), video: t('影片', 'Movie'), code: t('源代码', 'Source'), text: t('文本', 'Text'), binary: t('文稿', 'Document') })[fs.kindOf(n)]
  const total = Object.values(nodes).reduce((a, n) => a + n.size, 0)
  const apps = dir === 'apps' && !q
  return (
    <div className="split">
      <Side><h6>{t('个人收藏', 'Favourites')}</h6>{FAV.map(([id, ic]) => <SideItem key={id} on={dir === id} icon={ic} onClick={() => go(id)} onDragOver={(e) => e.preventDefault()} onDrop={(e) => id !== 'apps' && drop(e, id)}>{label(nodes[id])}</SideItem>)}
        <h6>{t('位置', 'Locations')}</h6><SideItem on={dir === 'root'} icon={<HardDrive size={15} />} onClick={() => go('root')}>Macintosh HD</SideItem><SideItem icon={<Trash2 size={15} />} onClick={() => S().open('trash')} onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e, 'trash')}>{t('废纸篓', 'Trash')}</SideItem></Side>
      <div className="main">
        <Bar><IconBtn label={t('后退', 'Back')} disabled={hist.i === 0} onClick={() => { setHist({ ...hist, i: hist.i - 1 }); setSel([]) }}><ChevronLeft size={18} /></IconBtn><IconBtn label={t('前进', 'Forward')} disabled={hist.i >= hist.l.length - 1} onClick={() => { setHist({ ...hist, i: hist.i + 1 }); setSel([]) }}><ChevronRight size={18} /></IconBtn>
          <b className="bar-t">{q ? t(`正在搜索“${q}”`, `Searching “${q}”`) : label(nodes[dir])}</b><i className="grow" />
          <Seg v={view} on={setView} items={[['icon', <LayoutGrid size={14} key="i" />, t('图标视图', 'Icon view')], ['list', <List size={15} key="l" />, t('列表视图', 'List view')]]} />
          <IconBtn label={t('新建文件夹', 'New folder')} disabled={apps} onClick={() => mk('dir')}><FolderPlus size={16} /></IconBtn><IconBtn label={t('导入文件', 'Import files')} disabled={apps} onClick={imp}><Upload size={16} /></IconBtn>
          <SearchBox v={q} on={setQ} /></Bar>
        <div className={`f-body scroll ${over === 'self' ? 'over' : ''}`} onClick={() => setSel([])} onContextMenu={(e) => !apps && ctx(e)} onDragOver={(e) => { e.preventDefault(); if (e.dataTransfer.types.includes('Files')) setOver('self') }} onDragLeave={() => setOver(null)} onDrop={(e) => !apps && drop(e, dir)}>
          {apps ? <div className="f-grid">{allApps(S()).map((a) => <button key={a.id} className="fi" onDoubleClick={() => S().activate(a.id)}><span className="ic"><AppIcon id={a.id} size={62} /></span><span className="nm">{t(a.zh, a.en)}</span></button>)}</div>
            : !list.length ? <Empty title={q ? t('没有找到项目', 'No results') : t('文件夹是空的', 'This folder is empty')} body={q ? undefined : t('把文件拖到这里，或点按导入。', 'Drop files here or click Import.')} />
              : view === 'icon' ? <div className="f-grid">{list.map((n) => <div key={n.id} role="button" tabIndex={-1} data-node={n.name} className={`fi ${sel.includes(n.id) ? 'sel' : ''} ${over === n.id ? 'over' : ''} ${clip?.op === 'cut' && clip.ids.includes(n.id) ? 'cut' : ''}`} {...dnd(n)} onClick={(e) => click(e, n)} onDoubleClick={() => open(n)} onContextMenu={(e) => ctx(e, n)}><span className="ic"><Thumb n={n} size={62} /></span>{edit === n.id ? <RenameBox name={n.name} done={(v) => rename(n.id, v)} /> : <span className="nm">{label(n)}</span>}</div>)}</div>
                : <table className="f-list"><thead><tr>{([['name', '名称', 'Name'], ['mtime', '修改日期', 'Date Modified'], ['size', '大小', 'Size'], ['kind', '种类', 'Kind']] as const).map(([k, z, e]) => <th key={k} onClick={(ev) => { ev.stopPropagation(); setSort((s) => ({ k, d: s.k === k ? (-s.d as 1) : 1 })) }}>{t(z, e)}{sort.k === k && (sort.d > 0 ? ' ▴' : ' ▾')}</th>)}</tr></thead><tbody>{list.map((n) => <tr key={n.id} data-node={n.name} className={sel.includes(n.id) ? 'sel' : ''} {...dnd(n)} onClick={(e) => click(e, n)} onDoubleClick={() => open(n)} onContextMenu={(e) => ctx(e, n)}><td><Thumb n={n} size={18} />{edit === n.id ? <RenameBox name={n.name} done={(v) => rename(n.id, v)} /> : label(n)}</td><td>{dt(n.mtime)}</td><td>{n.type === 'dir' ? '--' : fmtBytes(n.size)}</td><td>{kind(n)}</td></tr>)}</tbody></table>}
        </div>
        <footer className="f-foot"><div className="crumbs">{fs.crumbs(nodes, dir).map((n) => <button key={n.id} onClick={() => go(n.id)}>{label(n)}</button>)}</div><span>{apps ? t(`${allApps(S()).length} 个应用`, `${allApps(S()).length} apps`) : sel.length ? t(`已选择 ${sel.length} 项（共 ${list.length} 项）`, `${sel.length} of ${list.length} selected`) : t(`${list.length} 项 · 虚拟磁盘已用 ${fmtBytes(total)}`, `${list.length} items · ${fmtBytes(total)} used`)}</span></footer>
      </div>
    </div>
  )
}
