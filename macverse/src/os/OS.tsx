import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useShallow } from 'zustand/shallow'
import { Moon, Power, RotateCw } from 'lucide-react'
import { useCtx, useMachine, useOS } from '../machine/context'
import { effPower } from '../machine/store'
import { MENU_H, isDark, workArea, type Snap } from './store'
import { Window } from './Window'
import { MenuBar } from './MenuBar'
import { Dock } from './Dock'
import { Desktop } from './Desktop'
import { About, ContextMenu, ControlCenter, Dialog, Launchpad, NotifCenter, Spotlight, Switcher, Toasts } from './Panels'
import { AppleMark, Avatar } from '../apps/icons'
import { useNow, useT } from './hooks'
import { tintOf, wallOf, wallURL } from './wallpapers'
import { BOOT_MS, login, shutdown, restart, sleep, wake } from './power'
import { trackFocus } from './input'
import { clamp } from '../core/util'
import { alarmTone } from '../core/sound'

function Wallpaper() {
  const { os } = useCtx()
  const key = useOS((s) => s.settings.wallpaper)
  const [url, set] = useState<string | null>(null)
  useEffect(() => {
    let dead = false
    wallURL(key).then(async (u) => { if (dead) return; set(u); const tint = await tintOf(u); if (!dead) os.setState({ tint }) }).catch(() => {})
    return () => { dead = true }
  }, [key])
  return <div className="wall" style={{ background: wallOf(key).css }}><AnimatePresence>{url && <motion.img key={url} src={url} alt="" draggable={false} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.7 }} />}</AnimatePresence></div>
}
function Boot() {
  const { rig, machine } = useCtx()
  const bar = useRef<HTMLElement>(null)
  useEffect(() => {
    const t0 = performance.now(); let raf = 0
    const f = () => { const k = machine.getState().intro ? rig.bootT : (performance.now() - t0) / (BOOT_MS * 0.92); const p = clamp(k < 0.5 ? k * 0.9 : 0.45 + (k - 0.5) * 1.1); if (bar.current) bar.current.style.transform = `scaleX(${p})`; raf = requestAnimationFrame(f) }
    f()
    return () => cancelAnimationFrame(raf)
  }, [])
  return <motion.div className="scr boot" initial={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }}><motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.12, duration: 0.5 }}><AppleMark size={112} /></motion.div><div className="boot-bar"><i ref={bar} /></div></motion.div>
}
function Login({ locked }: { locked: boolean }) {
  const c = useCtx(), t = useT(), now = useNow()
  const s = useOS((x) => x.settings)
  const [go, setGo] = useState(false)
  const enter = () => { if (go) return; setGo(true); setTimeout(() => login(c), 420) }
  return (
    <motion.div className="scr login" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 1.04 }} transition={{ duration: 0.45 }}>
      <div className="lg-time"><span>{now.toLocaleDateString(s.lang === 'en' ? 'en-US' : 'zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })}</span><b>{now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</b></div>
      <form className="lg-user" onSubmit={(e) => { e.preventDefault(); enter() }}>
        <Avatar v={s.avatar} name={s.userName} size={78} />
        <h2>{s.userName}</h2>
        <button className="lg-btn" type="submit">{go ? <i className="spinner" /> : locked ? t('解锁', 'Unlock') : t('登录', 'Log In')}</button>
        <p>{t('无需密码，请勿输入真实账号', 'No password needed')}</p>
      </form>
      <div className="lg-act"><button onClick={() => sleep(c)}><i><Moon size={17} strokeWidth={1.700} /></i>{t('睡眠', 'Sleep')}</button><button onClick={() => restart(c)}><i><RotateCw size={17} strokeWidth={1.700} /></i>{t('重新启动', 'Restart')}</button><button onClick={() => shutdown(c)}><i><Power size={17} strokeWidth={1.700} /></i>{t('关机', 'Shut Down')}</button></div>
    </motion.div>
  )
}
function PowerDialog() {
  const c = useCtx(), t = useT()
  const [left, setLeft] = useState(60)
  useEffect(() => { const i = setInterval(() => setLeft((v) => v - 1), 1000); return () => clearInterval(i) }, [])
  const close = () => c.machine.setState({ powerDialog: false })
  useEffect(() => { if (left <= 0) { close(); shutdown(c) } }, [left])
  return (
    <motion.div className="dlg-bg" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className="pwd glass" role="dialog" aria-label={t('关机', 'Shut down')} initial={{ scale: 0.88 }} animate={{ scale: 1 }}>
        <h3>{t('确定要现在关闭电脑吗？', 'Shut down your computer now?')}</h3><p>{t(`如果不操作，电脑将在 ${left} 秒后自动关机。`, `It will shut down automatically in ${left} seconds.`)}</p>
        <div className="dlg-b"><button className="btn" onClick={() => { close(); restart(c) }}>{t('重新启动', 'Restart')}</button><button className="btn" onClick={() => { close(); sleep(c) }}>{t('睡眠', 'Sleep')}</button><button className="btn" onClick={close}>{t('取消', 'Cancel')}</button><button className="btn pri" autoFocus onClick={() => { close(); shutdown(c) }}>{t('关机', 'Shut Down')}</button></div>
      </motion.div>
    </motion.div>
  )
}
function Welcome() {
  const name = useOS((s) => s.settings.userName)
  const [show, set] = useState(true)
  const on = useOS((s) => !s.wins.length) && show // 已经打开窗口时不再遮挡
  useEffect(() => { const i = setTimeout(() => set(false), 3200); return () => clearTimeout(i) }, [])
  return <AnimatePresence>{on && <motion.div className="welcome" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.5 } }}><motion.h1 initial={{ y: 24, opacity: 0, filter: 'blur(12px)' }} animate={{ y: 0, opacity: 1, filter: 'blur(0px)' }} transition={{ duration: 1.1, ease: [0.2, 0.8, 0.2, 1], delay: 0.15 }}>Welcome back, {name}.</motion.h1></motion.div>}</AnimatePresence>
}
function SnapHint() {
  const h = useOS((s) => s.snapHint), { os } = useCtx()
  if (!h) return null
  const a = workArea(os.getState()), hw = a.w / 2, hh = a.h / 2
  const m: Record<NonNullable<Snap>, [number, number, number, number]> = { max: [0, 0, a.w, a.h], left: [0, 0, hw, a.h], right: [hw, 0, hw, a.h], tl: [0, 0, hw, hh], tr: [hw, 0, hw, hh], bl: [0, hh, hw, hh], br: [hw, hh, hw, hh] }
  const [x, y, w, hgt] = m[h]
  return <i className="snap-hint" style={{ left: x + 6, top: a.y + y + 6, width: w - 12, height: hgt - 10 }} />
}
/** 闹钟等后台任务，软件关闭后依然生效 */
function Services() {
  const { os } = useCtx()
  useEffect(() => {
    let lastKey = ''
    const i = setInterval(() => {
      const s = os.getState(), d = new Date(), hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
      const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      const timer = s.data.timer as { end?: number } | undefined
      if (timer?.end && Date.now() >= timer.end) { s.setData('timer', { ...timer, end: 0, left: 0 }); alarmTone(); s.notify('clock', s.t('倒计时结束', 'Timer finished'), s.t('你设置的时间到了。', 'Your timer is up.')) }
      if (today + hm === lastKey) return
      lastKey = today + hm
      for (const a of (s.data.alarms ?? []) as any[]) if (a.on && a.time === hm && (!a.days?.length || a.days.includes(d.getDay()))) {
        alarmTone(); s.notify('clock', a.label || s.t('闹钟', 'Alarm'), hm)
        if (!a.days?.length) s.setData('alarms', (s.data.alarms as any[]).map((x) => (x.id === a.id ? { ...x, on: false } : x)))
      }
      for (const e of (s.data.calendar ?? []) as any[]) if (e.date === today && e.time === hm) s.notify('calendar', e.title, `${hm} ${e.note ?? ''}`)
    }, 1000)
    return () => clearInterval(i)
  }, [])
  return null
}

export function OS({ onExit }: { onExit: () => void }) {
  const c = useCtx()
  const { os, rig, depth } = c
  const el = useRef<HTMLDivElement>(null)
  const power = useMachine(effPower), operate = useMachine((s) => s.mode === 'operate'), pdlg = useMachine((s) => s.powerDialog && s.power === 'desktop')
  const dark = useOS(isDark), s = useOS((x) => x.settings), panel = useOS((x) => x.panel), ready = useOS((x) => x.ready)
  const ids = useOS(useShallow((x) => x.wins.map((w) => w.id)))
  const covered = useOS((x) => x.wins.some((w) => w.id === x.focus && (w.full || w.immersive)))
  const [seen, setSeen] = useState(false), [greet, setGreet] = useState(false)
  const inside = power === 'desktop'
  useEffect(() => { if (inside && !seen) { setSeen(true); if (!os.getState().welcomed || depth > 1) setGreet(true) } }, [inside])
  useEffect(() => {
    rig.osEl = el.current
    const off = trackFocus(c, el.current!)
    let k = 0
    const ro = new ResizeObserver(() => {
      const e = el.current!, w = e.offsetWidth, h = e.offsetHeight
      if (!w || !h) return
      e.classList.add('no-anim'); clearTimeout(k); k = window.setTimeout(() => e.classList.remove('no-anim'), 160)
      const a = os.getState().area
      if (a.w !== w || a.h !== h) os.setState({ area: { w, h } })
    })
    ro.observe(el.current!)
    return () => { ro.disconnect(); off(); rig.osEl = null }
  }, [])
  useEffect(() => { rig.brightness = s.brightness; rig.kbLight = s.kbLight; rig.uiScale = s.uiScale }, [s.brightness, s.kbLight, s.uiScale])

  return (
    <div ref={el} tabIndex={-1} className={`os ${dark ? 'dark' : 'light'} ${operate ? 'live' : ''} ${panel === 'mission' ? 'mission' : ''} ${panel === 'notif' ? 'p-notif' : ''}`} data-depth={depth} style={{ ['--accent' as any]: s.accent, ['--menu' as any]: `${MENU_H}px` }}
      onContextMenu={(e) => { if (!(e.target as HTMLElement).closest('input,textarea,[contenteditable=true],iframe')) e.preventDefault() }}>
      {ready && <Wallpaper />}
      {(seen || inside) && ready && (
        <div className={`session ${inside ? '' : 'veil'}`} inert={!inside}>
          <Desktop />
          <div className={`wins ${panel === 'launchpad' ? 'dim' : ''}`}><AnimatePresence>{ids.map((i) => <Window key={i} id={i} />)}</AnimatePresence></div>
          <SnapHint />
          <div className={`chrome ${covered ? 'covered' : ''}`}><MenuBar onExit={onExit} /><Dock /></div>
          {panel && !['mission'].includes(panel) && <div className="scrim" onPointerDown={() => os.setState({ panel: null })} />}
          {panel === 'mission' && <div className="scrim mc" onPointerDown={() => os.setState({ panel: null })}>{!ids.length && <p>{os.getState().t('没有打开的窗口', 'No open windows')}</p>}</div>}
          <AnimatePresence>
            {panel === 'launchpad' && <Launchpad key="lp" />}
            {panel === 'spotlight' && <Spotlight key="sp" />}
            {panel === 'control' && <ControlCenter key="cc" />}
            {panel === 'notif' && <NotifCenter key="nc" />}
            {panel === 'about' && <About key="ab" />}
          </AnimatePresence>
          <Toasts /><Switcher /><ContextMenu /><Dialog />
          <AnimatePresence>{pdlg && <PowerDialog />}</AnimatePresence>
          {greet && <Welcome />}
          <Services />
        </div>
      )}
      <AnimatePresence>
        {(power === 'login' || power === 'locked') && <Login key="login" locked={power === 'locked'} />}
        {power === 'boot' && <Boot key="boot" />}
        {(power === 'shutdown' || power === 'restart') && <motion.div key="sd" className="scr black" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }}><i className="spinner big" /></motion.div>}
        {(power === 'sleep' || power === 'off') && <motion.div key="sl" className="scr black" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }} onClick={() => power === 'sleep' && wake(c)}>{power === 'sleep' && <span className="wakehint">{os.getState().t('点按或按任意键唤醒', 'Click or press any key to wake')}</span>}</motion.div>}
      </AnimatePresence>
      {s.nightShift && <i className="night" />}
      <i className="bright" style={{ opacity: (1 - s.brightness) * 0.82 }} />
    </div>
  )
}
