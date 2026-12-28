import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, Heart, Image as Img, Images, Import, Minus, Pause, Play, Plus, RotateCw, Trash2, FolderPlus, X, ChevronRight, Download } from 'lucide-react'
import type { AppProps } from './registry'
import { useCtx, useOS } from '../machine/context'
import { useData, useEsc, useLocal, useMenus, useNodeURL, useT, useWinKeys } from '../os/hooks'
import * as fs from '../os/vfs'
import type { FNode } from '../os/vfs'
import { clamp, pickFiles, uid } from '../core/util'
import { exportNodes } from '../os/nodeMenu'
import { wallThumb } from '../os/wallpapers'
import { Bar, Empty, IconBtn, Side, SideItem } from './ui'
import type { MenuItem } from '../os/store'

interface Album { id: string; name: string; ids: string[] }
function Tile({ n, rot, on, sel, fav, onOpen, onMenu }: { n: FNode; rot: number; on: () => void; sel: boolean; fav: boolean; onOpen: () => void; onMenu: (e: React.MouseEvent) => void }) {
  const wall = n.gen?.startsWith('wall:') ? wallThumb(n.gen.slice(5)) : null, own = useNodeURL(wall ? undefined : n), u = wall ?? own
  return <button className={`ph-t ${sel ? 'sel' : ''}`} data-node={n.name} title={n.name} onClick={(e) => { e.stopPropagation(); on() }} onDoubleClick={onOpen} onContextMenu={onMenu}>{u ? <img src={u} alt={n.name} loading="lazy" draggable={false} style={{ transform: `rotate(${rot}deg)` }} /> : <i className="spinner" />}{fav && <Heart size={13} fill="#fff" />}</button>
}
export function Photos({ win, props }: AppProps) {
  const c = useCtx(), { os } = c, t = useT(), local = useLocal(), S = () => os.getState()
  const nodes = useOS((s) => s.nodes)
  const [albums, setAlbums] = useData<Album[]>('albums', [])
  const [fav, setFav] = useData<string[]>('ph-fav', [])
  const [rots, setRots] = useData<Record<string, number>>('ph-rot', {})
  const [view, setView] = useState('all')
  const [sel, setSel] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(props.node ?? null)
  const [show, setShow] = useState(false)
  const [z, setZ] = useState(1), [pan, setPan] = useState({ x: 0, y: 0 })
  const [size, setSize] = useData('ph-size', 150)
  const stage = useRef<HTMLDivElement>(null)
  const all = useMemo(() => Object.values(nodes).filter((n) => n.type === 'file' && fs.kindOf(n) === 'image' && !fs.inTrash(nodes, n.id)).sort((a, b) => b.ctime - a.ctime || a.name.localeCompare(b.name)), [nodes])
  const alb = albums.find((a) => a.id === view)
  const list = view === 'fav' ? all.filter((n) => fav.includes(n.id)) : alb ? all.filter((n) => alb.ids.includes(n.id)) : all
  const cur = open ? nodes[open] : undefined, url = useNodeURL(cur), i = list.findIndex((n) => n.id === open)
  useEffect(() => { if (props.node) { setView('all'); setOpen(props.node) } }, [props.nonce])
  useEffect(() => { setZ(1); setPan({ x: 0, y: 0 }) }, [open])
  const step = (d: number) => { if (list.length) setOpen(list[(Math.max(0, i) + d + list.length) % list.length].id) }
  useEffect(() => { if (!show) return; const k = setInterval(() => step(1), 3200); return () => clearInterval(k) }, [show, open, list.length])
  const rot = (id: string) => setRots((r) => ({ ...r, [id]: ((r[id] ?? 0) + 90) }))
  const imp = async () => { let last: FNode | null = null; for (const f of await pickFiles('image/*')) { last = await S().importFile(f, 'pictures'); if (last && alb) { const id = last.id; setAlbums((a) => a.map((x) => (x.id === alb.id ? { ...x, ids: [...x.ids, id] } : x))) } } if (last) setSel(last.id) }
  const del = (id: string) => { S().fsDo((n) => os.setState({ nodes: fs.trash(n, [id]) })); setOpen(null); setSel(null); setShow(false) }
  const mkAlbum = async (first?: string) => { const n = await S().ask({ title: t('新建相簿', 'New Album'), input: t('我的相簿', 'My Album'), ok: t('创建', 'Create') }); if (typeof n === 'string' && n.trim()) { const a = { id: uid(), name: n.trim(), ids: first ? [first] : [] }; setAlbums((l) => [...l, a]); setView(a.id); setOpen(null) } }
  const items = (n: FNode): MenuItem[] => [
    { label: t('打开', 'Open'), on: () => setOpen(n.id) }, { label: t('用画图编辑', 'Edit in Paint'), on: () => { S().open('paint', { node: n.id }) } },
    { label: fav.includes(n.id) ? t('取消收藏', 'Unfavourite') : t('收藏', 'Favourite'), on: () => setFav((f) => (f.includes(n.id) ? f.filter((x) => x !== n.id) : [...f, n.id])) },
    { label: t('顺时针旋转', 'Rotate'), on: () => rot(n.id) }, { label: t('设为桌面壁纸', 'Set as Wallpaper'), on: () => S().conf({ wallpaper: n.blob ? `blob:${n.blob}` : (n.gen ?? 'wall:verse').slice(5) }) },
    { label: t('加入相簿', 'Add to Album'), sub: [...albums.map((a) => ({ label: a.name, checked: a.ids.includes(n.id), on: () => setAlbums((l) => l.map((x) => (x.id === a.id ? { ...x, ids: x.ids.includes(n.id) ? x.ids.filter((y) => y !== n.id) : [...x.ids, n.id] } : x))) })), { label: t('新建相簿…', 'New Album…'), on: () => { mkAlbum(n.id) } }] },
    { label: t('导出原片…', 'Export…'), on: () => { exportNodes(c, [n.id]) } }, { sep: true }, { label: t('删除', 'Delete'), danger: true, on: () => del(n.id) },
  ]
  const target = cur ?? (sel ? nodes[sel] : undefined)
  useMenus(win, [{ label: 'file', items: () => [{ label: t('导入照片…', 'Import…'), on: imp }, { label: t('新建相簿…', 'New Album…'), on: () => { mkAlbum() } }, { sep: true }] }, { label: t('图像', 'Image'), items: () => (target ? items(target) : [{ label: t('未选择照片', 'No photo selected'), disabled: true }]) }])
  useEsc(!!cur && show, () => setShow(false))
  useWinKeys(win, (e) => {
    if (cur) { if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'Backspace') { show ? setShow(false) : setOpen(null); e.preventDefault() } else if (e.key === 'r') rot(cur.id); else if (e.key === ' ') { e.preventDefault(); setShow(!show) } }
    else if (e.key === 'Enter' && sel) setOpen(sel)
    if (e.key === 'Delete' && target) del(target.id)
  })
  const zoom = (k: number) => setZ((v) => { const n = clamp(v * k, 1, 8); if (n === 1) setPan({ x: 0, y: 0 }); return n })
  const drag = (e: React.PointerEvent) => { if (z === 1) return; const p0 = local(e.clientX, e.clientY), s = pan; const mv = (v: PointerEvent) => { const p = local(v.clientX, v.clientY); setPan({ x: s.x + p.x - p0.x, y: s.y + p.y - p0.y }) }, up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up) }; window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up) }
  const r = cur ? rots[cur.id] ?? 0 : 0, side = r % 180 !== 0 && stage.current ? Math.min(stage.current.clientHeight / stage.current.clientWidth, 1) : 1
  return (
    <div className="split">
      <Side><h6>{t('图库', 'Library')}</h6><SideItem on={view === 'all'} icon={<Images size={15} />} count={all.length} onClick={() => { setView('all'); setOpen(null) }}>{t('所有照片', 'All Photos')}</SideItem><SideItem on={view === 'fav'} icon={<Heart size={15} />} count={all.filter((n) => fav.includes(n.id)).length} onClick={() => { setView('fav'); setOpen(null) }}>{t('收藏', 'Favourites')}</SideItem>
        <h6>{t('相簿', 'Albums')}</h6>{albums.map((a) => <SideItem key={a.id} on={view === a.id} icon={<Img size={15} />} count={all.filter((n) => a.ids.includes(n.id)).length} onClick={() => { setView(a.id); setOpen(null) }} onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); os.setState({ menu: { ...local(e.clientX, e.clientY), items: [{ label: t('重新命名', 'Rename'), on: async () => { const n = await S().ask({ title: t('相簿名称', 'Album Name'), input: a.name }); if (typeof n === 'string' && n.trim()) setAlbums((l) => l.map((x) => (x.id === a.id ? { ...x, name: n.trim() } : x))) } }, { label: t('删除相簿', 'Delete Album'), danger: true, on: () => { setAlbums((l) => l.filter((x) => x.id !== a.id)); setView('all') } }] } }) }}>{a.name}</SideItem>)}<SideItem icon={<FolderPlus size={15} />} onClick={() => { mkAlbum() }}>{t('新建相簿', 'New Album')}</SideItem></Side>
      <div className="main">
        <Bar>{cur ? <><IconBtn label={t('返回', 'Back')} onClick={() => { setOpen(null); setShow(false) }}><ChevronLeft size={18} /></IconBtn><b className="bar-t">{cur.name}</b><i className="grow" /><IconBtn label={t('缩小', 'Zoom out')} onClick={() => zoom(1 / 1.4)}><Minus size={15} /></IconBtn><span className="num zl">{Math.round(z * 100)}%</span><IconBtn label={t('放大', 'Zoom in')} onClick={() => zoom(1.4)}><Plus size={15} /></IconBtn><IconBtn label={t('旋转', 'Rotate')} onClick={() => rot(cur.id)}><RotateCw size={15} /></IconBtn><IconBtn label={t('收藏', 'Favourite')} on={fav.includes(cur.id)} onClick={() => items(cur)[2].on!()}><Heart size={15} /></IconBtn><IconBtn label={t('幻灯片', 'Slideshow')} on={show} onClick={() => setShow(!show)}>{show ? <Pause size={15} /> : <Play size={15} />}</IconBtn><IconBtn label={t('导出', 'Export')} onClick={() => { exportNodes(c, [cur.id]) }}><Download size={15} /></IconBtn><IconBtn label={t('删除', 'Delete')} onClick={() => del(cur.id)}><Trash2 size={15} /></IconBtn></>
          : <><b className="bar-t">{view === 'all' ? t('所有照片', 'All Photos') : view === 'fav' ? t('收藏', 'Favourites') : alb?.name}</b><i className="grow" /><input type="range" data-nodrag aria-label={t('缩略图大小', 'Thumbnail size')} min={90} max={260} value={size} onChange={(e) => setSize(+e.target.value)} /><IconBtn label={t('幻灯片', 'Slideshow')} disabled={!list.length} onClick={() => { setOpen(list[0].id); setShow(true) }}><Play size={15} /></IconBtn><button className="btn" onClick={imp}><Import size={14} /> {t('导入', 'Import')}</button></>}</Bar>
        {cur ? <div className={`ph-v ${show ? 'show' : ''}`} ref={stage} onWheel={(e) => zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15)} onPointerDown={drag} onDoubleClick={() => (z > 1 ? (setZ(1), setPan({ x: 0, y: 0 })) : setZ(2.5))} onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); os.setState({ menu: { ...local(e.clientX, e.clientY), items: items(cur) } }) }}>{url ? <img key={cur.id} src={url} alt={cur.name} draggable={false} style={{ transform: `translate(${pan.x}px,${pan.y}px) scale(${z * side}) rotate(${r}deg)` }} /> : <i className="spinner big" />}{list.length > 1 && <><button className="ph-n l" aria-label={t('上一张', 'Previous')} onPointerDown={(e) => e.stopPropagation()} onClick={() => step(-1)}><ChevronLeft /></button><button className="ph-n r" aria-label={t('下一张', 'Next')} onPointerDown={(e) => e.stopPropagation()} onClick={() => step(1)}><ChevronRight /></button></>}{show && <button className="ph-x" onClick={() => setShow(false)}><X size={14} /> {t('结束幻灯片', 'End slideshow')}</button>}</div>
          : list.length ? <div className="ph-g scroll" style={{ ['--s' as any]: `${size}px` }} onClick={() => setSel(null)}>{list.map((n) => <Tile key={n.id} n={n} rot={rots[n.id] ?? 0} sel={sel === n.id} fav={fav.includes(n.id)} on={() => setSel(n.id)} onOpen={() => setOpen(n.id)} onMenu={(e) => { e.preventDefault(); e.stopPropagation(); setSel(n.id); os.setState({ menu: { ...local(e.clientX, e.clientY), items: items(n) } }) }} />)}</div>
            : <Empty icon={<Images size={44} strokeWidth={1.1} />} title={t('这里还没有照片', 'No photos here')} body={alb ? t('在照片上点按右键，选择“加入相簿”。', 'Right-click a photo and choose Add to Album.') : t('导入的照片只保存在这个浏览器里。', 'Imported photos stay in this browser.')}><button className="btn pri" onClick={imp}>{t('导入照片', 'Import Photos')}</button></Empty>}
      </div>
    </div>
  )
}
