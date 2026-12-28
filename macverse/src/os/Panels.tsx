import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useIsPresent } from 'framer-motion'
import { Airplay, Bluetooth, Calculator, Globe, Keyboard, Moon, Search, Sun, SunMoon, Volume2, VolumeX, Wifi, X } from 'lucide-react'
import { useCtx, useOS } from '../machine/context'
import { useNow, useT } from './hooks'
import { allApps, isDark } from './store'
import { appOf, type AppId } from '../apps/registry'
import { AppIcon, AppleMark, FileIcon } from '../apps/icons'
import { ext, kindOf, pathOf, search } from './vfs'
import { evaluate } from '../apps/calc'
import { MenuList } from './MenuBar'
import { BODY } from '../three/meta'
import { useMachine } from '../machine/context'

const pop = { initial: { opacity: 0, scale: 0.96, y: -8 }, animate: { opacity: 1, scale: 1, y: 0 }, exit: { opacity: 0, scale: 0.97, y: -6, transition: { duration: 0.12 } }, transition: { type: 'spring' as const, stiffness: 520, damping: 36 } }

/* ---------- 聚焦搜索 ---------- */
export function Spotlight() {
  const { os } = useCtx()
  const t = useT()
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const nodes = useOS((s) => s.nodes), data = useOS((s) => s.data), apps = useOS((s) => s.installed)
  const ref = useRef<HTMLInputElement>(null)
  // 退场动画未结束就再次打开时，实例会被复用，需要清空上次输入
  const here = useIsPresent()
  useEffect(() => { if (here) { setQ(''); setI(0); ref.current?.focus({ preventScroll: true }) } }, [here])
  const res = useMemo(() => {
    const k = q.trim().toLowerCase(), S = os.getState()
    const r: { key: string; g: string; icon: React.ReactNode; title: string; sub?: string; go: () => void }[] = []
    if (!k) { allApps(S).slice(0, 8).forEach((a) => r.push({ key: a.id, g: t('建议', 'Suggested'), icon: <AppIcon id={a.id} size={30} />, title: t(a.zh, a.en), go: () => S.activate(a.id) })); return r }
    if (/[\d)]\s*[-+*/^×÷%(]/.test(k)) { const v = evaluate(q); if (v != null) r.push({ key: 'calc', g: t('计算器', 'Calculator'), icon: <Calculator size={22} />, title: `${q} = ${v}`, sub: t('按回车拷贝结果', 'Press Return to copy'), go: () => { navigator.clipboard?.writeText(String(v)).catch(() => {}); S.notify('calculator', t('已拷贝结果', 'Result copied'), String(v)) } }) }
    allApps(S).filter((a) => (a.zh + ' ' + a.en + ' ' + a.id).toLowerCase().includes(k)).forEach((a) => r.push({ key: a.id, g: t('应用程序', 'Applications'), icon: <AppIcon id={a.id} size={30} />, title: t(a.zh, a.en), go: () => S.activate(a.id) }))
    if (['macverse', '电脑', 'computer'].some((x) => x.includes(k))) r.push({ key: 'mv', g: t('网站', 'Websites'), icon: <Globe size={22} />, title: 'macverse.local', sub: t('电脑中的电脑', 'A computer within a computer'), go: () => S.open('safari', { url: 'macverse.local' }) })
    search(nodes, k).slice(0, 7).forEach((n) => r.push({ key: n.id, g: t('文件', 'Files'), icon: <FileIcon kind={kindOf(n)} ext={ext(n.name)} size={28} />, title: n.name, sub: pathOf(nodes, n.id), go: () => S.openNode(n.id) }))
    ;((data.notes?.list ?? []) as any[]).filter((n) => (n.text ?? '').toLowerCase().includes(k)).slice(0, 4).forEach((n) => r.push({ key: 'n' + n.id, g: t('备忘录', 'Notes'), icon: <AppIcon id="notes" size={30} />, title: (n.text || '').split('\n')[0].slice(0, 60) || t('新备忘录', 'New Note'), go: () => S.open('notes', { note: n.id }) }))
    ;((data.calendar ?? []) as any[]).filter((e) => e.title.toLowerCase().includes(k)).slice(0, 4).forEach((e) => r.push({ key: 'e' + e.id, g: t('日历', 'Calendar'), icon: <AppIcon id="calendar" size={30} />, title: e.title, sub: `${e.date} ${e.time ?? ''}`, go: () => S.open('calendar', { date: e.date }) }))
    r.push({ key: 'web', g: t('网页搜索', 'Web'), icon: <Search size={20} />, title: t(`在 Safari 中搜索“${q}”`, `Search the web for “${q}”`), go: () => S.open('safari', { url: q }) })
    return r
  }, [q, nodes, data, apps])
  useEffect(() => setI(0), [q])
  const run = (n: number) => { const r = res[n]; if (!r) return; os.setState({ panel: null }); r.go() }
  return (
    <motion.div className="spot glass" {...pop}>
      <form className="spot-in" onSubmit={(e) => { e.preventDefault(); run(i) }}><Search size={22} />
        <input ref={ref} type="text" value={q} placeholder={t('聚焦搜索', 'Spotlight Search')} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === 'ArrowDown') { e.preventDefault(); setI((i + 1) % res.length) } else if (e.key === 'ArrowUp') { e.preventDefault(); setI((i - 1 + res.length) % res.length) } }} />
      </form>
      <div className="spot-list scroll">{res.map((r, n) => (
        <div key={r.key}>{(n === 0 || res[n - 1].g !== r.g) && <h6>{r.g}</h6>}<button className={n === i ? 'on' : ''} onMouseMove={() => i !== n && setI(n)} onClick={() => run(n)}><span className="si">{r.icon}</span><span className="st"><b>{r.title}</b>{r.sub && <em>{r.sub}</em>}</span></button></div>
      ))}</div>
    </motion.div>
  )
}

/* ---------- 应用启动器 ---------- */
export function Launchpad() {
  const { os } = useCtx()
  const t = useT()
  const [q, setQ] = useState('')
  useOS((s) => s.installed)
  const list = allApps(os.getState()).filter((a) => (a.zh + a.en).toLowerCase().includes(q.trim().toLowerCase()))
  const go = (a: AppId) => { os.setState({ panel: null }); os.getState().activate(a) }
  return (
    <motion.div className="lpad" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} onClick={() => os.setState({ panel: null })}>
      <form onSubmit={(e) => { e.preventDefault(); list[0] && go(list[0].id) }} onClick={(e) => e.stopPropagation()}><Search size={14} /><input type="text" autoFocus value={q} placeholder={t('搜索', 'Search')} onChange={(e) => setQ(e.target.value)} /></form>
      <motion.div className="lp-grid" initial={{ scale: 1.12 }} animate={{ scale: 1 }} exit={{ scale: 1.08 }} transition={{ type: 'spring', stiffness: 300, damping: 30 }}>
        {list.map((a) => <button key={a.id} onClick={(e) => { e.stopPropagation(); go(a.id) }}><AppIcon id={a.id} size={76} /><span>{t(a.zh, a.en)}</span></button>)}
        {!list.length && <p>{t('没有匹配的应用', 'No matching apps')}</p>}
      </motion.div>
    </motion.div>
  )
}

/* ---------- 控制中心 ---------- */
export function Slider({ v, on, icon, label, min = 0 }: { v: number; on: (v: number) => void; icon?: React.ReactNode; label: string; min?: number }) {
  return <label className="slider" style={{ ['--v' as any]: (v - min) / (1 - min) }}><input type="range" aria-label={label} min={min} max={1} step={0.01} value={v} onChange={(e) => on(+e.target.value)} /><span className="tr"><i /></span><span className="ic">{icon}</span></label>
}
export function ControlCenter() {
  const { os } = useCtx()
  const t = useT()
  const s = useOS((x) => x.settings), dark = useOS(isDark)
  const c = os.getState().conf
  const Tg = ({ on, icon, a, b, go }: { on: boolean; icon: React.ReactNode; a: string; b: string; go: () => void }) => <button className={`cc-t ${on ? 'on' : ''}`} onClick={go} aria-pressed={on}><i>{icon}</i><span><b>{a}</b><em>{b}</em></span></button>
  const o = (v: boolean) => (v ? t('打开', 'On') : t('关闭', 'Off'))
  return (
    <motion.div className="cc glass" {...pop}>
      <div className="cc-b cc-net">
        <Tg on={!!s.wifi} icon={<Wifi size={16} />} a="Wi-Fi" b={s.wifi ?? o(false)} go={() => c({ wifi: s.wifi ? null : 'MacVerse-5G' })} />
        <Tg on={s.bluetooth} icon={<Bluetooth size={16} />} a={t('蓝牙', 'Bluetooth')} b={o(s.bluetooth)} go={() => c({ bluetooth: !s.bluetooth })} />
        <Tg on={s.airdrop} icon={<Airplay size={16} />} a={t('隔空投送', 'AirDrop')} b={o(s.airdrop)} go={() => c({ airdrop: !s.airdrop })} />
      </div>
      <div className="cc-b"><Tg on={s.dnd} icon={<Moon size={16} />} a={t('勿扰模式', 'Focus')} b={o(s.dnd)} go={() => c({ dnd: !s.dnd })} /></div>
      <div className="cc-b cc-half"><button className={dark ? 'on' : ''} onClick={() => c({ theme: dark ? 'light' : 'dark' })}><SunMoon size={18} />{t('深色模式', 'Dark Mode')}</button><button className={s.nightShift ? 'on' : ''} onClick={() => c({ nightShift: !s.nightShift })}><Sun size={18} />{t('夜览', 'Night Shift')}</button></div>
      <div className="cc-b w"><h6>{t('显示器', 'Display')}</h6><Slider v={s.brightness} min={0.15} on={(v) => c({ brightness: v })} icon={<Sun size={14} />} label={t('亮度', 'Brightness')} /></div>
      <div className="cc-b w"><h6>{t('声音', 'Sound')}</h6><Slider v={s.muted ? 0 : s.volume} on={(v) => c({ volume: v, muted: false })} icon={s.muted ? <VolumeX size={14} /> : <Volume2 size={14} />} label={t('音量', 'Volume')} /></div>
      <div className="cc-b w"><h6>{t('键盘背光', 'Keyboard Backlight')}</h6><Slider v={s.kbLight} on={(v) => c({ kbLight: v })} icon={<Keyboard size={14} />} label={t('键盘背光', 'Keyboard backlight')} /></div>
      <p className="cc-n">{t('Wi-Fi、蓝牙与隔空投送为模拟状态，不影响真实设备。', 'Wi-Fi, Bluetooth and AirDrop are simulated.')}</p>
    </motion.div>
  )
}

/* ---------- 通知中心 ---------- */
export function NotifCenter() {
  const { os } = useCtx()
  const t = useT()
  const now = useNow(1000)
  const list = useOS((s) => s.notices), events = (useOS((s) => s.data.calendar) ?? []) as any[], lang = useOS((s) => s.settings.lang)
  useEffect(() => () => os.setState((s) => ({ notices: s.notices.map((n) => (n.read ? n : { ...n, read: true })) })), [])
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const ev = events.filter((e) => e.date === today).sort((a, b) => (a.time || '').localeCompare(b.time || ''))
  return (
    <motion.div className="nc scroll" initial={{ x: 60, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 60, opacity: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 36 }}>
      <div className="nc-h"><b>{t('通知', 'Notifications')}</b>{list.length > 0 && <button onClick={() => os.setState({ notices: [] })}>{t('全部清除', 'Clear All')}</button>}</div>
      <AnimatePresence initial={false}>{list.map((n) => <motion.div key={n.id} exit={{ opacity: 0, x: 40, height: 0, marginBottom: 0 }} className="nt glass"><AppIcon id={n.app} size={34} /><div><b>{n.title}</b><p>{n.body}</p><time>{new Date(n.time).toLocaleTimeString(lang === 'en' ? 'en-US' : 'zh-CN', { hour: '2-digit', minute: '2-digit' })}</time></div><button aria-label={t('删除通知', 'Dismiss')} onClick={() => os.setState((s) => ({ notices: s.notices.filter((x) => x.id !== n.id) }))}><X size={12} /></button></motion.div>)}</AnimatePresence>
      {!list.length && <p className="nc-e">{t('没有新通知', 'No notifications')}</p>}
      <div className="nc-w glass"><h6>{now.toLocaleDateString(lang === 'en' ? 'en-US' : 'zh-CN', { weekday: 'long', month: 'long', day: 'numeric' })}</h6>{ev.length ? ev.map((e) => <button key={e.id} onClick={() => { os.setState({ panel: null }); os.getState().open('calendar', { date: e.date }) }}><i style={{ background: e.color }} /><b>{e.title}</b><em>{e.time || t('全天', 'All day')}</em></button>) : <p>{t('今天没有日程', 'No events today')}</p>}</div>
      <div className="nc-w glass"><h6>{t('世界时钟', 'World Clock')}</h6><div className="nc-c">{[['曼谷', 'Bangkok', 'Asia/Bangkok'], ['北京', 'Beijing', 'Asia/Shanghai'], ['伦敦', 'London', 'Europe/London'], ['纽约', 'New York', 'America/New_York']].map(([z, e, tz]) => <div key={tz}><b className="num">{now.toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' })}</b><span>{t(z, e)}</span></div>)}</div></div>
    </motion.div>
  )
}
const NONE: string[] = []
export function Toasts() {
  const { os } = useCtx()
  const ids = useOS((s) => (s.panel === 'notif' ? NONE : s.toasts)), list = useOS((s) => s.notices)
  return <div className="toasts"><AnimatePresence>{ids.map((i) => { const n = list.find((x) => x.id === i); return n && <motion.button key={i} className="nt glass" layout={false} initial={{ x: 380, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 380, opacity: 0 }} transition={{ type: 'spring', stiffness: 340, damping: 32 }} onClick={() => { os.setState((s) => ({ toasts: s.toasts.filter((x) => x !== i) })); os.getState().activate(n.app) }}><AppIcon id={n.app} size={36} /><div><b>{n.title}</b><p>{n.body}</p></div></motion.button> })}</AnimatePresence></div>
}

/* ---------- 应用切换器 / 对话框 / 右键菜单 / 关于本机 ---------- */
export function Switcher() {
  const sw = useOS((s) => s.switcher), t = useT(), { os } = useCtx()
  if (!sw) return null
  return <div className="sw glass">{sw.list.map((a, i) => <button key={a} className={i === sw.i ? 'on' : ''} onClick={() => { os.setState({ switcher: null }); os.getState().activate(a) }}><AppIcon id={a} size={72} /><span>{t(appOf(a).zh, appOf(a).en)}</span></button>)}</div>
}
export function Dialog() {
  const d = useOS((s) => s.dialog), t = useT()
  const [v, setV] = useState('')
  const ref = useRef<HTMLInputElement>(null), ok = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (!d) return; setV(d.input ?? ''); const i = setTimeout(() => { if (d.input != null) { ref.current?.focus({ preventScroll: true }); const x = d.input.lastIndexOf('.'); ref.current?.setSelectionRange(0, x > 0 ? x : d.input.length) } else ok.current?.focus({ preventScroll: true }) }, 40); return () => clearTimeout(i) }, [d])
  return (
    <AnimatePresence>{d && (
      <motion.div className="dlg-bg" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }}>
        <motion.form className="dlg glass" role="dialog" aria-modal initial={{ scale: 0.9 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 520, damping: 34 }} onSubmit={(e) => { e.preventDefault(); d.resolve(d.input != null ? v : true) }}>
          {d.icon === 'warn' ? <span className="warn">!</span> : <AppIcon id={(d.icon as AppId) ?? 'finder'} size={54} />}
          <h3>{d.title}</h3>{d.body && <p>{d.body}</p>}
          {d.input != null && <input ref={ref} type="text" value={v} placeholder={d.placeholder} onChange={(e) => setV(e.target.value)} />}
          <div className="dlg-b">{d.cancel !== null && <button type="button" className="btn" onClick={() => d.resolve(null)}>{d.cancel ?? t('取消', 'Cancel')}</button>}<button ref={ok} type="submit" className={`btn pri ${d.danger ? 'danger' : ''}`}>{d.ok ?? t('好', 'OK')}</button></div>
        </motion.form>
      </motion.div>
    )}</AnimatePresence>
  )
}
export function ContextMenu() {
  const { os } = useCtx()
  const m = useOS((s) => s.menu), area = useOS((s) => s.area)
  const ref = useRef<HTMLDivElement>(null)
  const [p, setP] = useState({ x: 0, y: 0 })
  useEffect(() => {
    if (!m || !ref.current) return
    const { offsetWidth: w, offsetHeight: h } = ref.current
    setP({ x: Math.max(4, Math.min(m.x, area.w - w - 6)), y: Math.max(32, m.y + h > area.h - 6 ? m.y - h : m.y) })
    const h2 = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) os.setState({ menu: null }) }
    window.addEventListener('pointerdown', h2, true)
    return () => window.removeEventListener('pointerdown', h2, true)
  }, [m])
  if (!m) return null
  return <div className="ctx" ref={ref} style={{ left: p.x, top: p.y }}><MenuList items={m.items} onDone={() => os.setState({ menu: null })} /></div>
}
export function About() {
  const { os, depth } = useCtx()
  const t = useT(), color = useMachine((s) => s.color), n = useOS((s) => s.settings.userName)
  const rows: [string, string][] = [
    [t('芯片', 'Chip'), 'Apple M4 Max'], [t('内存', 'Memory'), '128 GB'], [t('启动磁盘', 'Startup disk'), 'Macintosh HD'], [t('显示器', 'Display'), '16.2″ 3456 × 2234'],
    [t('外观', 'Finish'), t(BODY[color].zh, BODY[color].en)], [t('序列号', 'Serial number'), `MV16-${n.toUpperCase().slice(0, 6)}-000${depth}`], [t('系统', 'System'), 'MacVerse OS 1.0'], [t('图层', 'Layer'), t(`第 ${depth} 层`, `${depth}`)],
  ]
  return (
    <motion.div className="about glass" {...pop}>
      <button className="x" aria-label={t('关闭', 'Close')} onClick={() => os.setState({ panel: null })}><X size={13} /></button>
      <svg viewBox="0 0 200 120" width="190"><rect x="28" y="6" width="144" height="94" rx="7" fill={BODY[color].css} stroke="#888" strokeWidth=".6" /><rect x="32" y="10" width="136" height="85" rx="4" fill="#0b0b12" /><path d="M32 70C70 40 100 90 168 46V91a4 4 0 0 1-4 4H36a4 4 0 0 1-4-4Z" fill="#7a5cff" opacity=".85" /><path d="M32 82c40-24 90 14 136-16v25a4 4 0 0 1-4 4H36a4 4 0 0 1-4-4Z" fill="#ff9f8d" opacity=".9" /><path d="M8 100h184v4a7 7 0 0 1-7 6H15a7 7 0 0 1-7-6Z" fill={BODY[color].css} stroke="#999" strokeWidth=".6" /></svg>
      <h2>MacBook Pro</h2><p>{t('16 英寸 · 虚拟电脑', '16-inch · Virtual computer')}</p>
      <dl>{rows.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>
      <p className="fine"><AppleMark size={10} /> {t('以上为模拟配置，与你的真实电脑无关。', 'Simulated configuration, unrelated to your real computer.')}</p>
      <button className="btn" onClick={() => { os.setState({ panel: null }); os.getState().open('settings', { tab: 'about' }) }}>{t('更多信息…', 'More Info…')}</button>
    </motion.div>
  )
}
