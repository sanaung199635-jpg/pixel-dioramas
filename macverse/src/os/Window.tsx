import { Component, Suspense, memo, useEffect, useMemo, useRef, useState, type PointerEvent as PE, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { useCtx, useOS } from '../machine/context'
import { MENU_H, winRect, workArea, type Snap, type Win } from './store'
import { appOf } from '../apps/registry'
import { useLocal, useT } from './hooks'
import { clamp } from '../core/util'

class Guard extends Component<{ children: ReactNode; label: string }, { e: Error | null }> {
  state = { e: null as Error | null }
  static getDerivedStateFromError(e: Error) { return { e } }
  componentDidCatch(e: Error) { console.error('[MacVerse app]', e) }
  render() { return this.state.e ? <div className="crash"><b>{this.props.label}</b><p>{String(this.state.e.message)}</p><button className="btn" onClick={() => this.setState({ e: null })}>重新载入 / Reload</button></div> : this.props.children }
}

const EDGES = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'] as const

export const Window = memo(function Window({ id }: { id: string }) {
  const { os, rig } = useCtx()
  const t = useT()
  const win = useOS((s) => s.wins.find((w) => w.id === id))
  const focused = useOS((s) => s.focus === id)
  const area = useOS((s) => s.area)
  useOS((s) => s.settings.dockSize + (s.settings.dockHide ? 1000 : 0))
  const mission = useOS((s) => s.panel === 'mission')
  const sig = useOS((s) => (s.panel === 'mission' ? s.wins.filter((w) => !w.min).map((w) => w.id).join() : ''))
  const local = useLocal()
  const el = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState(false)
  const [tile, setTile] = useState(false)
  const def = win ? appOf(win.app) : null
  const { C } = def ?? appOf('finder')
  const props = win?.props

  const body = useMemo(() => (props ? <Guard label={def!.zh}><Suspense fallback={<div className="spin-wrap"><i className="spinner" /></div>}><C win={id} props={props} /></Suspense></Guard> : null), [id, props, C])

  // 最小化目标：Dock 上对应图标
  const miniTarget = useMemo(() => {
    if (!win?.min || !rig.osEl) return { x: 0, y: 400 }
    const d = rig.osEl.querySelector(`[data-dock="${win.app}"]`), r = winRect(os.getState(), win)
    const b = d?.getBoundingClientRect(), p = b ? local(b.left + b.width / 2, b.top + b.height / 2) : { x: area.w / 2, y: area.h }
    return { x: p.x - (r.x + r.w / 2), y: p.y - (r.y + r.h / 2) }
  }, [win?.min])

  const miss = useMemo(() => {
    if (!mission || !win) return null
    const s = os.getState(), list = s.wins.filter((w) => !w.min).sort((a, b) => a.born - b.born), i = list.findIndex((w) => w.id === id)
    if (i < 0) return null
    const cols = Math.ceil(Math.sqrt(list.length)), rows = Math.ceil(list.length / cols), a = workArea(s)
    const cw = (a.w - 60) / cols, chh = (a.h - 70) / rows, r = winRect(s, win)
    const last = list.length - (rows - 1) * cols, row = (i / cols) | 0, col = i % cols, off = row === rows - 1 ? ((cols - last) * cw) / 2 : 0
    const k = Math.min((cw - 34) / r.w, (chh - 44) / r.h, 1)
    return { x: 30 + off + cw * (col + 0.5) - (r.x + r.w / 2), y: a.y + 40 + chh * (row + 0.5) - (r.y + r.h / 2), k }
  }, [mission, sig, area])

  if (!win || !def) return null
  const s = os.getState(), r = winRect(s, win)
  const big = win.full || win.immersive

  const startDrag = (e: PE) => {
    if (e.button !== 0 || mission) return
    const tg = e.target as HTMLElement
    if (!tg.closest('.drag') || tg.closest('button,input,select,textarea,a,[data-nodrag],[contenteditable=true]')) return
    if (big) return
    const p0 = local(e.clientX, e.clientY), r0 = winRect(os.getState(), win)
    let started = false, base = { x: r0.x, y: r0.y }, hint: Snap = null
    const move = (ev: PointerEvent) => {
      const p = local(ev.clientX, ev.clientY)
      if (!started) {
        if (Math.hypot(p.x - p0.x, p.y - p0.y) < 4) return
        started = true
        setDrag(true)
        if (win.snap) { base = { x: p.x - win.w * clamp((p.x - r0.x) / r0.w, 0.1, 0.9), y: r0.y }; os.getState().patch(id, { snap: null }) }
      }
      const a = os.getState().area
      os.getState().patch(id, { x: base.x + p.x - p0.x, y: Math.max(MENU_H, base.y + p.y - p0.y) })
      const L = p.x < 14, R = p.x > a.w - 14, T = p.y < MENU_H + 6, top = p.y < a.h * 0.25, bot = p.y > a.h * 0.75
      const h: Snap = L ? (top ? 'tl' : bot ? 'bl' : 'left') : R ? (top ? 'tr' : bot ? 'br' : 'right') : T ? 'max' : null
      if (h !== hint) { hint = h; os.setState({ snapHint: h }) }
    }
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up)
      setDrag(false)
      if (hint) { os.getState().snapWin(id, hint); os.setState({ snapHint: null }) }
    }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up)
  }
  const startResize = (e: PE, dir: string) => {
    e.preventDefault(); e.stopPropagation()
    os.getState().focusWin(id)
    const p0 = local(e.clientX, e.clientY), r0 = winRect(os.getState(), win)
    setDrag(true)
    os.getState().patch(id, { ...r0, snap: null })
    const move = (ev: PointerEvent) => {
      const p = local(ev.clientX, ev.clientY), dx = p.x - p0.x, dy = p.y - p0.y
      let { x, y, w, h } = r0
      if (dir.includes('e')) w = Math.max(def.minW, r0.w + dx)
      if (dir.includes('s')) h = Math.max(def.minH, r0.h + dy)
      if (dir.includes('w')) { w = Math.max(def.minW, r0.w - dx); x = r0.x + r0.w - w }
      if (dir.includes('n')) { h = Math.max(def.minH, Math.min(r0.h - dy, r0.y + r0.h - MENU_H)); y = r0.y + r0.h - h }
      os.getState().patch(id, { x, y, w, h })
    }
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); setDrag(false) }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }
  const dbl = (e: React.MouseEvent) => {
    const tg = e.target as HTMLElement
    if (tg.closest('.drag') && !tg.closest('button,input,select,a,[data-nodrag]') && !big) os.getState().patch(id, { snap: win.snap === 'max' ? null : 'max' })
  }

  return (
    <motion.div
      ref={el}
      data-win={id}
      data-app={win.app}
      tabIndex={-1}
      className={`win ${focused ? 'focus' : ''} ${big ? 'big' : ''} ${win.immersive ? 'immersive' : ''} ${drag ? 'dragging' : ''} ${def.bar ? 'ownbar' : ''}`}
      style={{ left: r.x, top: r.y, width: r.w, height: r.h, zIndex: win.immersive ? 100000 : win.full ? 50000 + win.z : win.z, pointerEvents: win.min ? 'none' : undefined, transformOrigin: win.min ? '50% 100%' : '50% 50%' }}
      initial={{ opacity: 0, scale: 0.86, scaleX: 0.86, scaleY: 0.86, y: 26, x: 0 }}
      animate={win.min
        ? { x: [0, miniTarget.x * 0.35, miniTarget.x], y: [0, miniTarget.y * 0.55, miniTarget.y - 20], scaleX: [1, 0.55, 0.05], scaleY: [1, 0.82, 0.06], opacity: [1, 1, 0], transitionEnd: { visibility: 'hidden' } }
        : miss ? { x: miss.x, y: miss.y, scaleX: miss.k, scaleY: miss.k, opacity: 1, visibility: 'visible' } : { x: 0, y: 0, scaleX: 1, scaleY: 1, scale: 1, opacity: 1, visibility: 'visible' }}
      exit={{ opacity: 0, scale: 0.92, transition: { duration: 0.16 } }}
      transition={win.min ? { duration: 0.46, times: [0, 0.45, 1], ease: 'easeInOut' } : { type: 'spring', stiffness: 380, damping: 34, mass: 0.8 }}
      onPointerDownCapture={(e) => { if (mission) return; if (!focused) os.getState().focusWin(id); void e }}
      onPointerDown={startDrag}
      onDoubleClick={dbl}
    >
      {!def.bar && <div className="tbar drag"><span className="title">{win.title}</span></div>}
      <div className="wbody">{body}</div>
      {!win.immersive && (
        <div className="lights" data-nodrag onMouseLeave={() => setTile(false)}>
          <button className="l-close" aria-label={t('关闭', 'Close')} onClick={() => os.getState().close(id)} />
          <button className="l-min" aria-label={t('最小化', 'Minimize')} onClick={() => os.getState().minimize(id)} />
          <button className="l-full" aria-label={t('全屏', 'Full screen')} onMouseEnter={() => setTile(true)} onClick={() => { setTile(false); os.getState().toggleFull(id) }} />
          {tile && (
            <div className="tilepop glass">
              <button onClick={() => { setTile(false); os.getState().toggleFull(id) }}>{win.full ? t('退出全屏', 'Exit full screen') : t('进入全屏', 'Enter full screen')}</button>
              <div className="tiles">
                {([['left', '左半屏', 'Left half'], ['right', '右半屏', 'Right half'], ['max', '填满', 'Fill'], ['tl', '左上', 'Top left'], ['tr', '右上', 'Top right'], ['bl', '左下', 'Bottom left'], ['br', '右下', 'Bottom right']] as const).map(([k, z, en]) => <button key={k} className={`tl-${k}`} title={t(z, en)} aria-label={t(z, en)} onClick={() => { setTile(false); os.getState().snapWin(id, k) }}><i /></button>)}
              </div>
            </div>
          )}
        </div>
      )}
      {!big && !mission && EDGES.map((d) => <i key={d} className={`rz rz-${d}`} onPointerDown={(e) => startResize(e, d)} />)}
      {mission && <button className="miss-hit" aria-label={win.title} onClick={() => { os.setState({ panel: null }); os.getState().focusWin(id) }}><span>{win.title}</span></button>}
    </motion.div>
  )
})
export type { Win }
export function useFocusOnMount(ref: React.RefObject<HTMLElement | null>, deps: unknown[] = []) {
  useEffect(() => { const i = setTimeout(() => ref.current?.focus({ preventScroll: true }), 60); return () => clearTimeout(i) }, deps)
}
