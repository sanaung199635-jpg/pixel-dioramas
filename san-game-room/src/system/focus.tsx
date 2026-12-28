// 手柄焦点系统：按布局位置做空间导航，支持层级（弹窗 / 快捷菜单在最上层时只在该层内移动）。
import { createContext, useContext, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { create } from 'zustand'
import type { BtnName } from '../input/mapping'
import { sfx } from '../core/audio'

type Fn = () => void
interface Item { id: string; layer: number; el: HTMLElement; p: React.RefObject<FProps> }
interface LayerRec { n: number; key: string; back?: React.RefObject<Fn | undefined>; keys?: React.RefObject<Partial<Record<BtnName, Fn>> | undefined>; root: HTMLElement }
export interface FProps {
  id: string; children?: ReactNode; className?: string; style?: CSSProperties
  onOk?: Fn; onX?: Fn; onY?: Fn; onOptions?: Fn; onFocus?: Fn; onLeft?: () => boolean | void; onRight?: () => boolean | void
  auto?: boolean; disabled?: boolean; tag?: 'div' | 'button'; label?: string
}
export const useFocus = create<{ id: string | null }>(() => ({ id: null }))
const items = new Map<string, Item>()
const layers: LayerRec[] = []
const memory = new Map<string, string>()
let seq = 0
const Ctx = createContext(0)
const top = () => layers.reduce<LayerRec | null>((a, l) => (!a || l.n > a.n ? l : a), null)

/** 元素在电视坐标系（1920×1080）中的位置：不受 3D 投影与放大动画影响 */
function box(el: HTMLElement, root: HTMLElement) {
  let x = 0, y = 0, e: HTMLElement | null = el
  while (e && e !== root) {
    x += e.offsetLeft; y += e.offsetTop
    const p = e.offsetParent as HTMLElement | null
    for (let q: HTMLElement | null = e.parentElement; q && q !== root.parentElement; q = q.parentElement) { x -= q.scrollLeft; y -= q.scrollTop; if (q === p) break }
    e = p
    if (e && !root.contains(e)) break
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight, cx: x + el.offsetWidth / 2, cy: y + el.offsetHeight / 2 }
}
function reveal(el: HTMLElement) {
  for (let q = el.parentElement; q; q = q.parentElement) {
    const s = q.dataset.scroll
    if (!s) continue
    const b = box(el, q), m = +(q.dataset.margin ?? 90)
    if (s === 'x') { const l = b.x, r = b.x + b.w; if (l < m) q.scrollBy({ left: l - m, behavior: 'smooth' }); else if (r > q.clientWidth - m) q.scrollBy({ left: r - q.clientWidth + m, behavior: 'smooth' }) }
    else { const t = b.y, d = b.y + b.h; if (t < m) q.scrollBy({ top: t - m, behavior: 'smooth' }); else if (d > q.clientHeight - m) q.scrollBy({ top: d - q.clientHeight + m, behavior: 'smooth' }) }
    return
  }
}
export function setFocus(id: string | null, quiet = false) {
  if (useFocus.getState().id === id) return
  useFocus.setState({ id })
  const it = id ? items.get(id) : null
  if (!it) return
  const l = layers.find((x) => x.n === it.layer)
  if (l) memory.set(l.key, it.id)
  reveal(it.el)
  it.p.current.onFocus?.()
  if (!quiet) sfx('move')
}
const inLayer = (n: number) => [...items.values()].filter((i) => i.layer === n && !i.p.current.disabled && i.el.isConnected)
/** 保证当前层总有焦点 */
export function ensure() {
  const l = top()
  if (!l) return
  const list = inLayer(l.n), cur = useFocus.getState().id
  if (cur && list.some((i) => i.id === cur)) return
  const m = memory.get(l.key), it = list.find((i) => i.id === m) ?? list.find((i) => i.p.current.auto) ?? list[0]
  if (it) setFocus(it.id, true)
}
export function navigate(b: BtnName): boolean {
  const l = top()
  if (!l) return false
  ensure()
  const cur = items.get(useFocus.getState().id ?? '')
  const p = cur?.p.current
  const k = l.keys?.current?.[b]
  if (b === 'a') { if (p?.onOk) { sfx('ok'); p.onOk() } return true }
  if (b === 'x' && p?.onX) { sfx('ok'); p.onX(); return true }
  if (b === 'y' && p?.onY) { sfx('ok'); p.onY(); return true }
  if (b === 'options' && p?.onOptions) { sfx('ok'); p.onOptions(); return true }
  if (k) { k(); return true }
  if (b === 'b') { if (l.back?.current) { sfx('back'); l.back.current() } return true }
  const d = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[b as 'up']
  if (!d) return false
  if (b === 'left' && p?.onLeft && p.onLeft() !== false) return true
  if (b === 'right' && p?.onRight && p.onRight() !== false) return true
  if (!cur) return true
  const c = box(cur.el, l.root)
  let best: Item | null = null, bs = Infinity
  for (const i of inLayer(l.n)) {
    if (i === cur) continue
    const o = box(i.el, l.root)
    const f = (o.cx - c.cx) * d[0] + (o.cy - c.cy) * d[1]
    if (f < 6) continue
    // 主方向间隙 + 垂直方向未重叠距离：优先同一行 / 同一列
    const gap = d[0] ? Math.max(0, d[0] > 0 ? o.x - (c.x + c.w) : c.x - (o.x + o.w)) : Math.max(0, d[1] > 0 ? o.y - (c.y + c.h) : c.y - (o.y + o.h))
    const off = d[0] ? Math.max(0, Math.max(o.y - (c.y + c.h), c.y - (o.y + o.h))) : Math.max(0, Math.max(o.x - (c.x + c.w), c.x - (o.x + o.w)))
    const ctr = d[0] ? Math.abs(o.cy - c.cy) : Math.abs(o.cx - c.cx)
    const s = gap + off * (d[0] ? 6 : 2.2) + ctr * 0.35 + f * 0.05
    if (s < bs) { bs = s; best = i }
  }
  if (best) setFocus(best.id); else sfx('deny')
  return true
}

export function Layer({ k, children, back, keys, className, style }: { k: string; children: ReactNode; back?: Fn; keys?: Partial<Record<BtnName, Fn>>; className?: string; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null), n = useRef(0), b = useRef(back), ks = useRef(keys)
  if (!n.current) n.current = ++seq
  b.current = back; ks.current = keys
  useLayoutEffect(() => {
    const rec: LayerRec = { n: n.current, key: k, back: b, keys: ks, root: ref.current! }
    layers.push(rec)
    ensure()
    return () => { layers.splice(layers.indexOf(rec), 1); if (/^(quick|dialog)/.test(k)) memory.delete(k) /* 快捷菜单与弹窗每次都从默认项开始，避免误触上次的“退出” */; queueMicrotask(ensure) }
  }, [k])
  return <Ctx.Provider value={n.current}><div ref={ref} className={className} style={style}>{children}</div></Ctx.Provider>
}
export function F(p: FProps) {
  const layer = useContext(Ctx), ref = useRef<HTMLDivElement>(null), pr = useRef(p)
  pr.current = p
  const on = useFocus((s) => s.id === p.id)
  useLayoutEffect(() => {
    const it: Item = { id: p.id, layer, el: ref.current!, p: pr }
    items.set(p.id, it)
    return () => { if (items.get(p.id) === it) { items.delete(p.id); if (useFocus.getState().id === p.id) { useFocus.setState({ id: null }); queueMicrotask(ensure) } } }
  }, [p.id, layer])
  return (
    <div ref={ref} data-f={p.id} role="button" aria-label={p.label} aria-disabled={p.disabled} className={`f ${p.className ?? ''}${on ? ' on' : ''}${p.disabled ? ' off' : ''}`} style={p.style}
      onMouseMove={(e) => { if (e.movementX || e.movementY) if (!p.disabled) setFocus(p.id, true) }}
      onClick={() => { if (p.disabled) return; setFocus(p.id, true); if (p.onOk) { sfx('ok'); p.onOk() } }}>{p.children}</div>
  )
}
export const focused = (id: string) => useFocus.getState().id === id

