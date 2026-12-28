// 应用共用的小组件。
import { useMemo, useState, type ReactNode } from 'react'
import { Search, X } from 'lucide-react'
import { useEsc, useT } from '../os/hooks'
import { useOS } from '../machine/context'
import { children, sorted } from '../os/vfs'

/** 自绘标题栏，左侧为红黄绿按钮预留空间 */
export function Bar({ children, title, className = '' }: { children?: ReactNode; title?: string; className?: string }) {
  return <header className={`bar drag ${className}`}>{title && <b className="bar-t">{title}</b>}{children}</header>
}
export function Side({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <aside className={`side drag ${className}`}><div className="side-in scroll">{children}</div></aside>
}
export function SideItem({ on, icon, children, onClick, count, ...r }: { on?: boolean; icon?: ReactNode; children: ReactNode; onClick?: () => void; count?: ReactNode } & Omit<React.HTMLAttributes<HTMLButtonElement>, 'onClick'>) {
  return <button {...r} className={`si-b ${on ? 'on' : ''}`} onClick={onClick}>{icon}<span>{children}</span>{count != null && <em>{count}</em>}</button>
}
export function IconBtn({ on, label, children, onClick, disabled }: { on?: boolean; label: string; children: ReactNode; onClick?: (e: React.MouseEvent) => void; disabled?: boolean }) {
  return <button className={`ib ${on ? 'on' : ''}`} title={label} aria-label={label} aria-pressed={on} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>{children}</button>
}
export function SearchBox({ v, on, ph }: { v: string; on: (v: string) => void; ph?: string }) {
  const t = useT()
  return <label className="sbox" data-nodrag><Search size={13} /><input type="text" value={v} placeholder={ph ?? t('搜索', 'Search')} onChange={(e) => on(e.target.value)} />{v && <button aria-label={t('清除', 'Clear')} onClick={() => on('')}><X size={12} /></button>}</label>
}
export function Seg<T extends string>({ v, on, items }: { v: T; on: (v: T) => void; items: [T, ReactNode, string?][] }) {
  return <div className="seg" data-nodrag role="tablist">{items.map(([k, l, title]) => <button key={k} role="tab" aria-selected={v === k} title={title} aria-label={title} className={v === k ? 'on' : ''} onClick={() => on(k)}>{l}</button>)}</div>
}
export function Toggle({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) {
  return <button className={`tg ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => set(!on)}><i /></button>
}
export function Empty({ icon, title, body, children }: { icon?: ReactNode; title: string; body?: string; children?: ReactNode }) {
  return <div className="empty">{icon}<h3>{title}</h3>{body && <p>{body}</p>}{children}</div>
}

/** 窗口内的保存面板：选择虚拟文件夹与文件名 */
export function SaveSheet({ name, dir = 'documents', onSave, onClose, title, exts }: { name: string; dir?: string; onSave: (name: string, dir: string) => void; onClose: () => void; title?: string; exts?: string }) {
  const t = useT()
  const nodes = useOS((s) => s.nodes)
  useEsc(true, onClose)
  const [n, setN] = useState(name), [d, setD] = useState(dir)
  const dirs = useMemo(() => { const r: { id: string; name: string; lv: number }[] = []; const w = (id: string, lv: number) => { if (id === 'trash') return; r.push({ id, name: nodes[id].name, lv }); if (lv < 5) sorted(children(nodes, id)).filter((x) => x.type === 'dir').forEach((x) => w(x.id, lv + 1)) }; w('home', 0); return r }, [nodes])
  const go = () => { const v = n.trim(); if (v) onSave(exts && !/\.[a-z0-9]+$/i.test(v) ? v + exts : v, d) }
  return (
    <div className="sheet-bg" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="sheet glass" onSubmit={(e) => { e.preventDefault(); go() }}>
        <h3>{title ?? t('存储为', 'Save As')}</h3>
        <label><span>{t('名称', 'Name')}</span><input type="text" autoFocus value={n} onChange={(e) => setN(e.target.value)} onFocus={(e) => { const i = e.target.value.lastIndexOf('.'); e.target.setSelectionRange(0, i > 0 ? i : e.target.value.length) }} /></label>
        <label><span>{t('位置', 'Where')}</span><select value={d} onChange={(e) => setD(e.target.value)}>{dirs.map((x) => <option key={x.id} value={x.id}>{'\u2003'.repeat(x.lv) + x.name}</option>)}</select></label>
        <div className="sheet-b"><button type="button" className="btn" onClick={onClose}>{t('取消', 'Cancel')}</button><button className="btn pri">{t('存储', 'Save')}</button></div>
      </form>
    </div>
  )
}
