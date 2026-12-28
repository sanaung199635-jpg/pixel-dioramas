import { useEffect, useRef } from 'react'
import { AnimatePresence, motion, useAnimationControls, useMotionValue, useSpring, useTransform, type MotionValue } from 'framer-motion'
import { useShallow } from 'zustand/shallow'
import { useCtx, useOS } from '../machine/context'
import { useLocal, useT } from './hooks'
import { runningApps, type MenuItem } from './store'
import { appOf, type AppId } from '../apps/registry'
import { AppIcon, FileIcon } from '../apps/icons'
import { children, trash } from './vfs'

function Item({ id, mx, label, onClick, menu, running, children: icon, bounce, dropTrash }: { id: string; mx: MotionValue<number>; label: string; onClick: () => void; menu?: () => MenuItem[]; running?: boolean; children: React.ReactNode; bounce?: number; dropTrash?: boolean }) {
  const { os } = useCtx()
  const ref = useRef<HTMLButtonElement>(null)
  const base = useOS((s) => s.settings.dockSize), mag = useOS((s) => s.settings.dockMag)
  const local = useLocal()
  const dist = useTransform(mx, (v) => { if (!isFinite(v) || !ref.current) return 1e4; const r = ref.current.getBoundingClientRect(); return v - (r.left + r.width / 2) })
  const target = useTransform(dist, (d) => { const x = Math.min(1, Math.abs(d) / (base * 2.7)); return base * (1 + (mag - 1) * (0.5 + 0.5 * Math.cos(Math.PI * x))) })
  const size = useSpring(target, { stiffness: 420, damping: 32, mass: 0.35 })
  const a = useAnimationControls()
  useEffect(() => { if (bounce && Date.now() - bounce < 600) a.start({ y: [0, -base * 0.62, 0, -base * 0.36, 0, -base * 0.12, 0], transition: { duration: 1.05, ease: 'easeInOut', times: [0, 0.2, 0.4, 0.57, 0.74, 0.87, 1] } }) }, [bounce])
  return (
    <motion.button ref={ref} className="dk" data-dock={id} style={{ width: size, height: size }} aria-label={label} initial={{ opacity: 0, scale: 0.3 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.3, width: 0 }}
      onClick={onClick}
      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); if (menu) { const p = local(e.clientX, e.clientY); os.setState({ menu: { x: p.x, y: p.y - 10, items: menu() } }) } }}
      onDragOver={dropTrash ? (e) => e.preventDefault() : undefined}
      onDrop={dropTrash ? (e) => { const ids = e.dataTransfer.getData('macverse/nodes'); if (ids) os.getState().fsDo((n) => os.setState({ nodes: trash(n, JSON.parse(ids)) })) } : undefined}>
      <span className="dk-tip glass">{label}</span>
      <motion.span className="dk-i" animate={a}>{icon}</motion.span>
      {running && <i className="dk-dot" />}
    </motion.button>
  )
}

export function Dock() {
  const { os } = useCtx()
  const t = useT()
  const mx = useMotionValue(Infinity)
  const pinned = useOS((s) => s.dock)
  const installed = useOS((s) => s.installed)
  const run = useOS(useShallow(runningApps))
  const launching = useOS((s) => s.launching)
  const mins = useOS(useShallow((s) => s.wins.filter((w) => w.min).map((w) => `${w.id}|${w.app}|${w.title}`)))
  const hide = useOS((s) => s.settings.dockHide)
  const full = useOS((s) => s.wins.some((w) => w.id === s.focus && (w.full || w.immersive)))
  const filled = useOS((s) => children(s.nodes, 'trash').length > 0)
  const S = () => os.getState()
  const pins = pinned.filter((a) => appOf(a) && (!appOf(a).ext || installed.includes(a)))
  const rest = run.filter((a) => !pins.includes(a) && a !== 'trash')
  const menu = (a: AppId) => (): MenuItem[] => {
    const r = S().wins.filter((w) => w.app === a), pin = S().dock.includes(a)
    return [
      ...r.map((w) => ({ label: w.title, checked: w.id === S().focus, on: () => S().focusWin(w.id) })), ...(r.length ? [{ sep: true }] : []),
      { label: r.length ? t('显示', 'Show') : t('打开', 'Open'), on: () => S().activate(a) },
      ...(appOf(a).multi ? [{ label: t('新建窗口', 'New Window'), on: () => { S().open(a, a === 'finder' ? { dir: 'home' } : {}, true) } }] : []),
      { label: t('保留在程序坞中', 'Keep in Dock'), checked: pin, on: () => S().set({ dock: pin ? S().dock.filter((x) => x !== a) : [...S().dock, a] }) },
      ...(r.length ? [{ sep: true }, { label: t('退出', 'Quit'), on: () => S().quit(a) }] : []),
    ]
  }
  return (
    <div className={`dock-zone ${hide || full ? 'auto' : ''}`}>
      <div className="dock glass" onMouseMove={(e) => mx.set(e.clientX)} onMouseLeave={() => mx.set(Infinity)} onContextMenu={(e) => e.preventDefault()}>
        <Item id="launchpad" mx={mx} label={t('应用启动器', 'Launchpad')} onClick={() => S().set({ panel: S().panel === 'launchpad' ? null : 'launchpad' })}>
          <span className="lp-ico">{['#ff5f57', '#ffbd2e', '#28c840', '#2f8df5', '#b66bff', '#ff8a5c', '#34c7b9', '#ff4f8b', '#8a94a8'].map((c) => <i key={c} style={{ background: c }} />)}</span>
        </Item>
        <AnimatePresence initial={false}>
          {[...pins, ...rest].map((a) => <Item key={a} id={a} mx={mx} label={t(appOf(a).zh, appOf(a).en)} running={run.includes(a)} bounce={launching[a]} menu={menu(a)} onClick={() => S().activate(a)}><AppIcon id={a} size="100%" /></Item>)}
        </AnimatePresence>
        <i className="dk-sep" />
        <AnimatePresence initial={false}>
          {mins.map((m) => { const [id, a, ...tt] = m.split('|'); return <Item key={id} id={'min-' + id} mx={mx} label={tt.join('|')} onClick={() => S().focusWin(id)}><span className="dk-min"><AppIcon id={a as AppId} size="62%" /></span></Item> })}
        </AnimatePresence>
        <Item id="downloads" mx={mx} label={t('下载', 'Downloads')} onClick={() => S().open('finder', { dir: 'downloads' })}><FileIcon kind="dir" size={46} /></Item>
        <Item id="trash" mx={mx} label={t('废纸篓', 'Trash')} running={run.includes('trash')} bounce={launching.trash} dropTrash onClick={() => S().activate('trash')} menu={() => [{ label: t('打开', 'Open'), on: () => S().open('trash') }, { label: t('清空废纸篓…', 'Empty Trash…'), disabled: !filled, on: () => emptyTrash(os) }]}><span className={filled ? 'tr full' : 'tr'}><AppIcon id="trash" size="100%" /></span></Item>
      </div>
    </div>
  )
}
export async function emptyTrash(os: ReturnType<typeof useCtx>['os']) {
  const s = os.getState(), k = children(s.nodes, 'trash')
  if (!k.length) return
  const ok = await s.ask({ title: s.t(`确定要永久删除废纸篓中的 ${k.length} 个项目吗？`, `Permanently erase ${k.length} items?`), body: s.t('此操作无法撤销。', 'You can’t undo this action.'), ok: s.t('清空废纸篓', 'Empty Trash'), danger: true, icon: 'trash' })
  if (ok) os.getState().eraseNodes(children(os.getState().nodes, 'trash').map((n) => n.id))
}
