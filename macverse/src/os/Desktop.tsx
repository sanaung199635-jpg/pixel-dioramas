import { useEffect, useRef, useState } from 'react'
import { useCtx, useOS } from '../machine/context'
import { useEsc, useLocal, useNodeURL, useT } from './hooks'
import { MENU_H, type MenuItem } from './store'
import { FileIcon } from '../apps/icons'
import * as fs from './vfs'
import type { FNode } from './vfs'
import { nodeMenu } from './nodeMenu'
import { pickFiles } from '../core/util'
import { WALLS } from './wallpapers'

const CW = 96, CH = 98
export function Thumb({ n, size }: { n: FNode; size: number }) {
  const k = fs.kindOf(n), u = useNodeURL(k === 'image' ? n : undefined)
  return <FileIcon kind={k} ext={fs.ext(n.name)} size={size} thumb={u} />
}

export function Desktop() {
  const c = useCtx()
  const { os } = c
  const t = useT(), local = useLocal()
  const nodes = useOS((s) => s.nodes), icons = useOS((s) => s.icons), area = useOS((s) => s.area)
  const [sel, setSel] = useState<string[]>([])
  const [edit, setEdit] = useState<string | null>(null)
  const [mar, setMar] = useState<null | { x: number; y: number; w: number; h: number }>(null)
  const [dragging, setDragging] = useState<null | { ids: string[]; dx: number; dy: number }>(null)
  const last = useRef(0)
  const list = fs.sorted(fs.children(nodes, 'desktop'))
  const rows = Math.max(1, Math.floor((area.h - MENU_H - 100) / CH))

  // 从右上角开始自动排布，已手动摆放的图标保留位置
  const pos = new Map<string, { x: number; y: number }>()
  const used = new Set<string>()
  list.forEach((n) => { const p = icons[n.id]; if (p) { pos.set(n.id, { x: Math.min(Math.max(4, area.w - p.x), area.w - CW), y: Math.min(p.y, area.h - CH - 20) }); used.add(`${Math.round((p.x - CW - 10) / CW)},${Math.round((p.y - MENU_H - 12) / CH)}`) } })
  let slot = 0
  list.forEach((n) => { if (pos.has(n.id)) return; for (;;) { const col = (slot / rows) | 0, row = slot % rows; slot++; if (!used.has(`${col},${row}`)) { pos.set(n.id, { x: area.w - CW - 10 - col * CW, y: MENU_H + 12 + row * CH }); break } } })
  const S = () => os.getState()

  useEffect(() => {
    const h = (e: Event) => { if (S().focus || S().panel) return; const d = (e as CustomEvent).detail; if (d === 'copy' || d === 'cut') sel.length && os.setState({ clip: { op: d, ids: sel } }); if (d === 'paste') S().paste('desktop'); if (d === 'selectAll') setSel(list.map((n) => n.id)) }
    const k = (e: KeyboardEvent) => {
      if (S().focus || S().panel || S().dialog || edit) return
      const mod = e.ctrlKey || e.metaKey
      if (mod && ['KeyC', 'KeyX', 'KeyV', 'KeyA'].includes(e.code)) { e.preventDefault(); h(new CustomEvent('x', { detail: { KeyC: 'copy', KeyX: 'cut', KeyV: 'paste', KeyA: 'selectAll' }[e.code] })) }
      else if ((e.key === 'Delete' || (mod && e.key === 'Backspace')) && sel.length) { S().fsDo((n) => os.setState({ nodes: fs.trash(n, sel) })); setSel([]) }
      else if (e.key === 'Enter' && sel.length === 1) { e.preventDefault(); setEdit(sel[0]) }
    }
    const el = c.rig.osEl!
    el.addEventListener('macverse-edit', h); el.addEventListener('keydown', k)
    return () => { el.removeEventListener('macverse-edit', h); el.removeEventListener('keydown', k) }
  }, [sel, edit, nodes])

  const down = (e: React.PointerEvent) => {
    if (e.target !== e.currentTarget) return
    S().focusWin(null); setEdit(null)
    ;(c.rig.osEl as HTMLElement).focus({ preventScroll: true })
    if (e.button !== 0) return
    setSel([])
    const p0 = local(e.clientX, e.clientY)
    const mv = (ev: PointerEvent) => {
      const p = local(ev.clientX, ev.clientY), r = { x: Math.min(p.x, p0.x), y: Math.min(p.y, p0.y), w: Math.abs(p.x - p0.x), h: Math.abs(p.y - p0.y) }
      setMar(r); setSel(list.filter((n) => { const q = pos.get(n.id)!; return q.x < r.x + r.w && q.x + CW > r.x && q.y < r.y + r.h && q.y + CH > r.y }).map((n) => n.id))
    }
    const up = () => { setMar(null); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up)
  }
  const iconDown = (e: React.PointerEvent, n: FNode) => {
    e.stopPropagation()
    S().focusWin(null)
    const ids = sel.includes(n.id) ? sel : e.shiftKey || e.ctrlKey || e.metaKey ? [...sel, n.id] : [n.id]
    setSel(ids)
    if (e.button !== 0) return
    const p0 = local(e.clientX, e.clientY); let moved = false, d = { dx: 0, dy: 0 }
    const mv = (ev: PointerEvent) => { const p = local(ev.clientX, ev.clientY); d = { dx: p.x - p0.x, dy: p.y - p0.y }; if (moved || Math.hypot(d.dx, d.dy) > 5) { moved = true; setDragging({ ids, ...d }) } }
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); setDragging(null)
      if (!moved) return
      const hit = document.elementsFromPoint(ev.clientX, ev.clientY).map((x) => x.closest('[data-drop],[data-dock="trash"]') as HTMLElement | null).find((x) => x && c.rig.osEl!.contains(x) && x.dataset.drop !== 'desktop' && !ids.includes(x.dataset.drop!))
      if (hit) { S().fsDo((ns) => os.setState({ nodes: hit.dataset.dock ? fs.trash(ns, ids) : fs.move(ns, ids, hit.dataset.drop!) })); setSel([]); return }
      const next = { ...S().icons }
      ids.forEach((id) => { const q = pos.get(id)!; const col = Math.max(0, Math.round((S().area.w - (q.x + d.dx) - CW - 10) / CW)), row = Math.max(0, Math.round((q.y + d.dy - MENU_H - 12) / CH)); next[id] = { x: col * CW + CW + 10, y: MENU_H + 12 + row * CH } })
      os.setState({ icons: next })
    }
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up)
  }
  const mkFolder = () => { const f = S().put(t('未命名文件夹', 'untitled folder'), 'desktop', { type: 'dir' }); if (f) { setSel([f.id]); setEdit(f.id) } }
  const importHere = async () => { for (const f of await pickFiles('*/*')) await S().importFile(f, 'desktop') }
  const ctx = (e: React.MouseEvent, n?: FNode) => {
    e.preventDefault(); e.stopPropagation()
    const p = local(e.clientX, e.clientY)
    let items: MenuItem[]
    if (n) { const ids = sel.includes(n.id) ? sel : [n.id]; setSel(ids); items = nodeMenu(c, ids, { rename: () => setEdit(n.id) }) }
    else items = [
      { label: t('新建文件夹', 'New Folder'), on: mkFolder }, { label: t('新建文本文稿', 'New Text Document'), on: () => { const f = S().put(t('未命名.txt', 'untitled.txt'), 'desktop', { content: '' }); if (f) { setSel([f.id]); setEdit(f.id) } } }, { sep: true },
      { label: t('粘贴项目', 'Paste'), disabled: !S().clip, on: () => S().paste('desktop') }, { label: t('从真实电脑导入文件…', 'Import Files from Your Computer…'), on: importHere }, { sep: true },
      { label: t('整理桌面图标', 'Clean Up'), on: () => os.setState({ icons: {} }) },
      { label: t('更换桌面壁纸', 'Change Wallpaper'), sub: [...WALLS.map((w) => ({ label: t(w.zh, w.en), checked: S().settings.wallpaper === w.id, on: () => S().conf({ wallpaper: w.id }) })), { sep: true }, { label: t('壁纸设置…', 'Wallpaper Settings…'), on: () => { S().open('settings', { tab: 'wallpaper' }) } }] },
      { label: t('显示设置…', 'Display Settings…'), on: () => S().open('settings', { tab: 'display' }) }, { sep: true }, { label: t('调度中心', 'Mission Control'), on: () => S().set({ panel: 'mission' }) },
    ]
    os.setState({ menu: { ...p, items } })
  }
  return (
    <div className="desk" data-drop="desktop" onPointerDown={down} onContextMenu={ctx}
      onDragOver={(e) => e.preventDefault()} onDrop={async (e) => { e.preventDefault(); const ids = e.dataTransfer.getData('macverse/nodes'); if (ids) S().fsDo((ns) => os.setState({ nodes: fs.move(ns, JSON.parse(ids), 'desktop') })); else for (const f of [...e.dataTransfer.files]) await S().importFile(f, 'desktop') }}>
      {list.map((n) => {
        const p = pos.get(n.id)!, dr = dragging?.ids.includes(n.id) ? dragging : null
        return (
          <div key={n.id} className={`dicon ${sel.includes(n.id) ? 'sel' : ''} ${dr ? 'drg' : ''}`} data-drop={n.type === 'dir' ? n.id : undefined} data-node={n.name} style={{ left: p.x + (dr?.dx ?? 0), top: p.y + (dr?.dy ?? 0) }}
            onPointerDown={(e) => edit !== n.id && iconDown(e, n)} onContextMenu={(e) => ctx(e, n)}
            onClick={() => { const now = Date.now(); if (now - last.current < 420 && sel.length === 1) { S().openNode(n.id); last.current = 0 } else last.current = now }}>
            <span className="ic"><Thumb n={n} size={58} /></span>
            {edit === n.id ? <RenameBox name={n.name} done={(v) => { setEdit(null); if (v != null) S().fsDo((ns) => os.setState({ nodes: fs.rename(ns, n.id, v) })) }} /> : <span className="nm">{n.name}</span>}
          </div>
        )
      })}
      {mar && <i className="marq" style={{ left: mar.x, top: mar.y, width: mar.w, height: mar.h }} />}
    </div>
  )
}
export function RenameBox({ name, done }: { name: string; done: (v: string | null) => void }) {
  const ref = useRef<HTMLInputElement>(null), fin = useRef(false)
  useEffect(() => { ref.current?.focus({ preventScroll: true }); const i = name.lastIndexOf('.'); ref.current?.setSelectionRange(0, i > 0 ? i : name.length) }, [])
  const end = (v: string | null) => { if (fin.current) return; fin.current = true; done(v) }
  useEsc(true, () => end(null))
  return <form className="rn" onSubmit={(e) => { e.preventDefault(); end(ref.current!.value) }} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}><input ref={ref} type="text" defaultValue={name} onBlur={() => end(ref.current!.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); end(null) } }} /></form>
}
