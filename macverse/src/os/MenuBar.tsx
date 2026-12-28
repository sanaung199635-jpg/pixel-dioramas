import { useEffect, useRef, useState } from 'react'
import { BatteryMedium, Bluetooth, Box, ChevronRight, CornerUpLeft, Moon, Search, SlidersHorizontal, Wifi, WifiOff } from 'lucide-react'
import { useCtx, useLayers, useMachine, useOS } from '../machine/context'
import { useNow, useT } from './hooks'
import { appOf } from '../apps/registry'
import { AppleMark } from '../apps/icons'
import type { MenuItem } from './store'
import { editCommand } from './input'
import { lock, restart, shutdown, sleep } from './power'

export const NETWORKS = ['MacVerse-5G', 'San 的热点', 'Chao Phraya Café', 'Skytrain Free Wi-Fi']
export const BATTERY = 87

export function MenuList({ items, onDone }: { items: MenuItem[]; onDone: () => void }) {
  const [sub, setSub] = useState(-1)
  return (
    <div className="menu glass" role="menu" onMouseDown={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()}>
      {items.map((m, i) => m.sep ? <hr key={i} /> : (
        <div key={i} className="mi-wrap" onMouseEnter={() => setSub(m.sub ? i : -1)}>
          <button role="menuitem" className={`mi ${m.danger ? 'danger' : ''}`} disabled={m.disabled} onClick={() => { if (m.sub) return setSub(i); onDone(); m.on?.() }}>
            <span className="ck">{m.checked ? '✓' : ''}</span><span className="lb">{m.label}</span>{m.key && <kbd>{m.key}</kbd>}{m.sub && <ChevronRight size={13} />}
          </button>
          {m.sub && sub === i && <div className="submenu"><MenuList items={m.sub} onDone={onDone} /></div>}
        </div>
      ))}
    </div>
  )
}

export function MenuBar({ onExit }: { onExit: () => void }) {
  const c = useCtx()
  const { os, depth, machine } = c
  const t = useT()
  const now = useNow(1000)
  const bar = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState<number | null>(null)
  const s = useOS((x) => x.settings)
  const focus = useOS((x) => x.wins.find((w) => w.id === x.focus))
  const extra = useOS((x) => (x.focus ? x.menus[x.focus] : undefined))
  const full = useOS((x) => x.wins.some((w) => w.id === x.focus && (w.full || w.immersive)))
  const unread = useOS((x) => x.notices.some((n) => !n.read))
  const operate = useMachine((x) => x.mode === 'operate')
  const def = appOf(focus?.app ?? 'finder')
  const name = t(def.zh, def.en)
  const S = () => os.getState()

  useEffect(() => {
    if (open == null) return
    const h = (e: PointerEvent) => { if (!bar.current?.contains(e.target as Node)) setOpen(null) }
    window.addEventListener('pointerdown', h, true)
    return () => window.removeEventListener('pointerdown', h, true)
  }, [open])

  const w = focus
  const ed = (l: string, cmd: Parameters<typeof editCommand>[1], key: string): MenuItem => ({ label: l, key, on: () => editCommand(c, cmd) })
  const menus: { label: React.ReactNode; id: string; items: () => MenuItem[] }[] = [
    { id: 'apple', label: <AppleMark size={15} />, items: () => [
      { label: t('关于本机', 'About This Mac'), on: () => S().set({ panel: 'about' }) }, { sep: true },
      { label: t('系统设置…', 'System Settings…'), key: '⌃,', on: () => S().open('settings') }, { label: 'App Store…', on: () => S().open('appstore') }, { sep: true },
      { label: t('睡眠', 'Sleep'), on: () => sleep(c) }, { label: t('重新启动…', 'Restart…'), on: () => S().ask({ title: t('确定要重新启动电脑吗？', 'Restart this computer?'), body: t('打开的窗口会关闭，已保存的数据不受影响。', 'Open windows will close. Saved data is kept.'), ok: t('重新启动', 'Restart') }).then((v) => v && restart(c)) },
      { label: t('关机…', 'Shut Down…'), on: () => machine.setState({ powerDialog: true }) }, { sep: true }, { label: t('锁定屏幕', 'Lock Screen'), key: '⌥L', on: () => lock(c) },
    ] },
    { id: 'app', label: <b>{name}</b>, items: () => [
      { label: t(`关于${name}`, `About ${name}`), on: () => S().ask({ title: name, body: t(`MacVerse 内置软件 · 版本 1.0\n第 ${depth} 层虚拟电脑`, `Built into MacVerse · Version 1.0\nVirtual computer, layer ${depth}`), icon: def.id, cancel: null }) }, { sep: true },
      { label: t('设置…', 'Settings…'), on: () => S().open('settings') }, { sep: true },
      { label: t(`隐藏${name}`, `Hide ${name}`), disabled: !w, on: () => S().wins.filter((x) => x.app === def.id).forEach((x) => S().minimize(x.id)) },
      { label: t(`退出${name}`, `Quit ${name}`), key: '⌥Q', disabled: !w, on: () => S().quit(def.id) },
    ] },
    { id: 'file', label: t('文件', 'File'), items: () => [
      ...(extra?.find((m) => m.label === 'file')?.items() ?? []),
      { label: t('新建窗口', 'New Window'), key: '⌥N', disabled: !def.multi && !!w, on: () => S().open(def.id, def.id === 'finder' ? { dir: 'home' } : {}, true) },
      { label: t('关闭窗口', 'Close Window'), key: '⌥W', disabled: !w, on: () => w && S().close(w.id) },
    ] },
    { id: 'edit', label: t('编辑', 'Edit'), items: () => [ed(t('撤销', 'Undo'), 'undo', '⌃Z'), ed(t('重做', 'Redo'), 'redo', '⇧⌃Z'), { sep: true }, ed(t('剪切', 'Cut'), 'cut', '⌃X'), ed(t('拷贝', 'Copy'), 'copy', '⌃C'), ed(t('粘贴', 'Paste'), 'paste', '⌃V'), ed(t('全选', 'Select All'), 'selectAll', '⌃A')] },
    ...(extra ?? []).filter((m) => m.label !== 'file').map((m) => ({ id: 'x' + m.label, label: m.label, items: m.items })),
    { id: 'win', label: t('窗口', 'Window'), items: () => [
      { label: t('最小化', 'Minimize'), key: '⌥M', disabled: !w, on: () => w && S().minimize(w.id) }, { label: t('填满桌面', 'Fill'), key: '⌃⌥↑', disabled: !w, on: () => w && S().snapWin(w.id, 'max') },
      { label: t('进入或退出全屏', 'Toggle Full Screen'), key: '⌥↩', disabled: !w, on: () => w && S().toggleFull(w.id) },
      { label: t('移到左半屏', 'Tile Left'), key: '⌃⌥←', disabled: !w, on: () => w && S().snapWin(w.id, 'left') }, { label: t('移到右半屏', 'Tile Right'), key: '⌃⌥→', disabled: !w, on: () => w && S().snapWin(w.id, 'right') }, { sep: true },
      { label: t('调度中心', 'Mission Control'), key: 'F3', on: () => S().set({ panel: 'mission' }) }, { sep: true },
      ...S().wins.map((x) => ({ label: x.title, checked: x.id === w?.id, on: () => S().focusWin(x.id) })),
    ] },
    { id: 'help', label: t('帮助', 'Help'), items: () => [
      { label: t('键盘快捷键', 'Keyboard Shortcuts'), on: () => S().open('settings', { tab: 'keyboard' }) },
      { label: t('欢迎使用 MacVerse', 'Welcome to MacVerse'), on: () => { const n = Object.values(S().nodes).find((x) => x.id === 'f-welcome'); n ? S().openNode(n.id) : S().open('settings', { tab: 'about' }) } },
    ] },
  ]
  const date = now.toLocaleDateString(s.lang === 'en' ? 'en-US' : 'zh-CN', { month: 'short', day: 'numeric', weekday: 'short' })
  const time = now.toLocaleTimeString(s.lang === 'en' ? 'en-US' : 'zh-CN', { hour: '2-digit', minute: '2-digit', second: s.seconds ? '2-digit' : undefined, hour12: !s.h24 })
  const panel = (p: 'control' | 'notif' | 'spotlight') => { setOpen(null); S().set({ panel: S().panel === p ? null : p }) }

  return (
    <div className={`menubar ${full ? 'auto' : ''} ${open != null ? 'open' : ''}`} ref={bar} onMouseDown={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()}>
      <div className="mb-l">
        {menus.map((m, i) => (
          <div key={m.id} className="mb-w">
            <button className={`mb ${open === i ? 'on' : ''}`} aria-label={m.id === 'apple' ? t('苹果菜单', 'Apple menu') : undefined} onClick={() => setOpen(open === i ? null : i)} onMouseEnter={() => open != null && setOpen(i)}>{m.label}</button>
            {open === i && <div className="mb-pop"><MenuList items={m.items()} onDone={() => setOpen(null)} /></div>}
          </div>
        ))}
      </div>
      <div className="mb-r">
        {operate && depth > 1 && <button className="mb pill" onClick={() => leaveLayer(c)} title={t('返回上一层电脑', 'Back to the parent computer')}><CornerUpLeft size={13} />{t(`返回第 ${depth - 1} 层`, `Layer ${depth - 1}`)}</button>}
        {operate && <button className="mb pill" onClick={onExit} title={t('返回 3D 视角 (Esc)', 'Back to 3D (Esc)')}><Box size={13} />3D</button>}
        {s.dnd && <button className="mb" title={t('勿扰模式', 'Do Not Disturb')} onClick={() => panel('control')}><Moon size={14} fill="currentColor" /></button>}
        {s.bluetooth && <button className="mb hide-s" title={t('蓝牙（模拟）', 'Bluetooth (simulated)')} onClick={() => panel('control')}><Bluetooth size={14} /></button>}
        <button className="mb hide-s" title={t('电池（模拟）', 'Battery (simulated)')} onClick={() => S().open('settings', { tab: 'battery' })}><span className="num">{BATTERY}%</span><BatteryMedium size={19} strokeWidth={1.600} /></button>
        <div className="mb-w">
          <button className={`mb ${open === 90 ? 'on' : ''}`} title="Wi-Fi" aria-label="Wi-Fi" onClick={() => setOpen(open === 90 ? null : 90)}>{s.wifi ? <Wifi size={15} /> : <WifiOff size={15} />}</button>
          {open === 90 && <div className="mb-pop right"><MenuList onDone={() => setOpen(null)} items={[
            { label: s.wifi ? t('关闭 Wi-Fi', 'Turn Wi-Fi Off') : t('打开 Wi-Fi', 'Turn Wi-Fi On'), on: () => S().conf({ wifi: s.wifi ? null : NETWORKS[0] }) }, { sep: true },
            ...NETWORKS.map((n) => ({ label: n, checked: s.wifi === n, on: () => S().conf({ wifi: n }) })), { sep: true }, { label: t('网络设置…', 'Network Settings…'), on: () => S().open('settings', { tab: 'network' }) }]} /></div>}
        </div>
        <button className="mb" title={t('聚焦搜索', 'Spotlight')} aria-label={t('聚焦搜索', 'Spotlight')} onClick={() => panel('spotlight')}><Search size={14} strokeWidth={2.400} /></button>
        <button className="mb" title={t('控制中心', 'Control Center')} aria-label={t('控制中心', 'Control Center')} onClick={() => panel('control')}><SlidersHorizontal size={14} /></button>
        <button className="mb num" aria-label={t('通知中心', 'Notification Center')} onClick={() => panel('notif')}>{unread && <i className="dot" />}{date}&nbsp;&nbsp;{time}</button>
      </div>
    </div>
  )
}
/** 离开当前层：恢复父层 Safari 窗口，键盘焦点交还父层 */
export function leaveLayer(c: { depth: number; rig: { hostEl: HTMLElement | null } }) {
  c.rig.hostEl?.dispatchEvent(new CustomEvent('macverse-leave', { bubbles: false }))
  useLayers.getState().set({ focus: Math.max(1, c.depth - 1) })
}
