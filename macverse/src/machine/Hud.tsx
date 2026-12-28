import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Camera, ChevronLeft, ChevronRight, CornerUpLeft, Eye, EyeOff, Focus, Gauge, ImageDown, Laptop, Layers, MonitorPlay, Move3d, Orbit, Pause, Play, Power as PowerIcon, RotateCcw, RotateCw, SkipForward, Undo2, X } from 'lucide-react'
import { MAX_DEPTH, useCtx, useMachine } from './context'
import { effPower, screenLit, type EnvName, type ViewName } from './store'
import { BODY, type BodyColor } from '../three/meta'
import { PARTS, PART_BY_ID } from '../three/partsInfo'
import { CAPTIONS, INTRO_LEN } from '../three/meta'
import { ORDER, TIERS, useQuality } from '../core/quality'
import { login, pressPower } from '../os/power'
import { leaveLayer } from '../os/MenuBar'
import { useT } from '../os/hooks'
import { download, fmtTime } from '../core/util'

const ENVS: { id: EnvName; zh: string; en: string; css: string }[] = [
  { id: 'black', zh: '黑色摄影棚', en: 'Black studio', css: 'radial-gradient(circle at 50% 30%,#4a4d57,#050506 70%)' },
  { id: 'white', zh: '白色摄影棚', en: 'White studio', css: 'radial-gradient(circle at 50% 30%,#fff,#c9ccd2 90%)' },
  { id: 'desk', zh: '现代书桌', en: 'Modern desk', css: 'linear-gradient(180deg,#cfc4b6 55%,#7c4e30 56%)' },
  { id: 'night', zh: '夜晚落地窗', en: 'Night window', css: 'linear-gradient(180deg,#0a1130 40%,#4b3a55 70%,#ffb46b 72%,#14151c 78%)' },
]
const VIEWS: { id: ViewName; zh: string; en: string }[] = [
  { id: 'hero', zh: '主视角', en: 'Hero' }, { id: 'front', zh: '正面', en: 'Front' }, { id: 'left', zh: '左侧', en: 'Left' }, { id: 'right', zh: '右侧', en: 'Right' }, { id: 'back', zh: '背面', en: 'Back' }, { id: 'top', zh: '俯视', en: 'Top' }, { id: 'ports', zh: '接口', en: 'Ports' },
]

export function Hud({ onError }: { host: React.RefObject<HTMLDivElement | null>; onError: boolean }) {
  const c = useCtx()
  const { machine, depth } = c
  const t = useT()
  const mode = useMachine((s) => s.mode), intro = useMachine((s) => s.intro), env = useMachine((s) => s.env), hid = useMachine((s) => s.hudHidden), busy = useMachine((s) => s.busy)
  const set = machine.getState().set
  if (mode === 'operate') return null
  return (
    <div className={`hud ${env === 'white' && !intro ? 'on-light' : ''}`}>
      <header className="hud-top">
        <div className="brand"><b>MacVerse</b><span>{t('电脑中的电脑', 'A Computer Within a Computer')}</span></div>
        {depth > 1 && <button className="hb text" onClick={() => leaveLayer(c)}><CornerUpLeft size={15} />{t(`第 ${depth} / ${MAX_DEPTH} 层 · 返回上一层`, `Layer ${depth} of ${MAX_DEPTH} · Go back`)}</button>}
        <i className="grow" />
        {!intro && <Tools />}
      </header>
      {onError && <div className="hud-err">{t('当前浏览器无法创建 WebGL 2 画布，请开启硬件加速后刷新。', 'WebGL 2 is unavailable. Enable hardware acceleration and reload.')}</div>}
      {intro ? <IntroBar /> : !hid && (
        <>
          {mode === 'teardown' && <Teardown />}
          <footer className="hud-bot">
            {mode === 'showcase' && <Showcase />}
            {mode === 'teardown' && <ExplodeBar />}
            <nav className="modes hglass" role="tablist">
              {([['showcase', <Laptop size={15} key="a" />, '产品展示', 'Showcase'], ['teardown', <Layers size={15} key="b" />, '内部拆解', 'Teardown'], ['operate', <MonitorPlay size={15} key="c" />, '电脑操作', 'Use it']] as const).map(([id, ic, z, e]) => (
                <button key={id} role="tab" aria-selected={mode === id} className={mode === id ? 'on' : ''} onClick={() => { if (id === 'operate') { const p = machine.getState().power; if (p === 'off' || p === 'sleep') { if (machine.getState().lid < 20) set({ lid: 108 }); pressPower(c) } } set({ mode: id }) }}>
                  {mode === id && <motion.i className="pillbg" layoutId={`mode-${depth}`} transition={{ type: 'spring', stiffness: 460, damping: 38 }} />}
                  {ic}<span>{t(z, e)}</span>
                </button>
              ))}
            </nav>
          </footer>
        </>
      )}
      {!intro && hid && <button className="hb show-hud" onClick={() => set({ hudHidden: false })} aria-label={t('显示界面', 'Show controls')}><Eye size={16} /></button>}
      <AnimatePresence>{busy && <motion.div className="busy hglass" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}><i className="spinner" />{busy}</motion.div>}</AnimatePresence>
    </div>
  )
}

function Tools() {
  const c = useCtx(), { machine, rig, os } = c, t = useT(), set = machine.getState().set
  void os; void rig; void c
  const auto = useMachine((s) => s.autoRotate), free = useMachine((s) => s.freeCam)
  const [menu, setMenu] = useState<null | 'q' | 'shot' | 'view'>(null)
  const ref = useRef<HTMLDivElement>(null)
  const q = useQuality()
  useEffect(() => { if (!menu) return; const h = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setMenu(null); window.addEventListener('pointerdown', h, true); return () => window.removeEventListener('pointerdown', h, true) }, [menu])
  const shoot = async (w: number, h: number, view?: ViewName, caption?: string) => {
    setMenu(null)
    if (!rig.shot || machine.getState().busy) return
    set({ busy: t('正在渲染高清图片…', 'Rendering image…') })
    try { const b = await rig.shot({ w, h, view, caption }); download(b, `MacVerse-${view ?? 'view'}-${w}x${h}.png`); (window as any).__lastShot = { size: b.size, w, h } } catch (e) { console.error(e); set({ busy: t('截图失败，请降低画质后重试', 'Screenshot failed. Try a lower quality tier.') }); await new Promise((r) => setTimeout(r, 2200)) }
    set({ busy: null })
  }
  const el = rig.hostEl, asp = el ? el.clientWidth / el.clientHeight : 16 / 9
  return (
    <div className="tools" ref={ref}>
      <button className={`hb ${auto ? 'on' : ''}`} aria-pressed={auto} title={t('自动环绕', 'Auto orbit')} aria-label={t('自动环绕', 'Auto orbit')} onClick={() => set({ autoRotate: !auto })}><Orbit size={16} /></button>
      <button className={`hb ${free ? 'on' : ''}`} aria-pressed={free} title={t('自由摄像机：WASD 移动，Q/E 升降', 'Free camera: WASD to move, Q/E up and down')} aria-label={t('自由摄像机', 'Free camera')} onClick={() => { set({ freeCam: !free }); (document.activeElement as HTMLElement)?.blur() }}><Move3d size={16} /></button>
      <div className="hw"><button className={`hb ${menu === 'view' ? 'on' : ''}`} title={t('视角', 'Views')} aria-label={t('视角', 'Views')} onClick={() => setMenu(menu === 'view' ? null : 'view')}><Focus size={16} /></button>
        {menu === 'view' && <div className="hpop hglass">{VIEWS.map((v) => <button key={v.id} onClick={() => { rig.view?.(v.id); setMenu(null) }}>{t(v.zh, v.en)}</button>)}</div>}</div>
      <div className="hw"><button className={`hb ${menu === 'shot' ? 'on' : ''}`} title={t('截图', 'Screenshot')} aria-label={t('截图', 'Screenshot')} onClick={() => setMenu(menu === 'shot' ? null : 'shot')}><Camera size={16} /></button>
        {menu === 'shot' && <div className="hpop hglass wide"><h6>{t('当前视角', 'Current view')}</h6><button onClick={() => shoot(Math.round(2160 * asp), 2160)}><Camera size={14} />{t('高清截图 (4K)', 'HD screenshot (4K)')}</button><h6>{t('产品展示图 3840 × 2160', 'Product shots 3840 × 2160')}</h6>{(['hero', 'front', 'back', 'top', 'ports'] as ViewName[]).map((v) => { const x = VIEWS.find((k) => k.id === v)!; return <button key={v} onClick={() => shoot(3840, 2160, v, v === 'ports' ? undefined : `MacBook Pro · ${t(BODY[machine.getState().color].zh, BODY[machine.getState().color].en)}`)}><ImageDown size={14} />{t(x.zh, x.en)}</button> })}</div>}</div>
      <div className="hw"><button className={`hb text ${menu === 'q' ? 'on' : ''}`} title={t('画质', 'Quality')} onClick={() => setMenu(menu === 'q' ? null : 'q')}><Gauge size={15} />{t(TIERS[q.tier].zh, TIERS[q.tier].en)}<span className="fps">{q.fps}</span></button>
        {menu === 'q' && <div className="hpop hglass wide"><h6>{t('画质', 'Quality')}</h6>{[...ORDER].reverse().map((k) => <button key={k} className={q.tier === k ? 'sel' : ''} onClick={() => q.set({ tier: k, auto: false, scale: 1 })}>{t(TIERS[k].zh, TIERS[k].en)}{q.tier === k && <em>✓</em>}</button>)}<label className="ck"><input type="checkbox" checked={q.auto} onChange={(e) => q.set({ auto: e.target.checked })} />{t('根据帧率自动调整', 'Adapt to frame rate')}</label><p>{q.fps} FPS · {q.calls} draw calls · {(q.tris / 1000).toFixed(0)}k △ · {Math.round(q.scale * 100)}%</p></div>}</div>
      <button className="hb" title={t('重播开场', 'Replay intro')} aria-label={t('重播开场', 'Replay intro')} onClick={() => set({ intro: true, introT: 0, introPlaying: true, introPower: 'off', mode: 'showcase', explode: 0, isolated: null, selected: null, autoRotate: false, freeCam: false })}><RotateCcw size={16} /></button>
      <button className="hb" title={t('隐藏界面', 'Hide controls')} aria-label={t('隐藏界面', 'Hide controls')} onClick={() => set({ hudHidden: true })}><EyeOff size={16} /></button>
    </div>
  )
}
function IntroBar() {
  const c = useCtx(), { machine, rig, os } = c, t = useT(), set = machine.getState().set
  void os; void rig; void c
  const T = useMachine((s) => Math.floor(s.introT * 10) / 10), play = useMachine((s) => s.introPlaying)
  const cap = CAPTIONS.find((k) => T >= k[0] && T < k[1])
  return (
    <>
      <div className="caption"><AnimatePresence mode="wait">{cap && <motion.p key={cap[0]} initial={{ opacity: 0, y: 14, filter: 'blur(8px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0, y: -8, filter: 'blur(6px)' }} transition={{ duration: 0.7 }}>{t(cap[2], cap[3])}</motion.p>}</AnimatePresence></div>
      <div className="introbar">
        <button className="hb" aria-label={play ? t('暂停', 'Pause') : t('继续', 'Play')} onClick={() => set({ introPlaying: !play })}>{play ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}</button>
        <input type="range" min={0} max={INTRO_LEN - 0.05} step={0.05} value={T} aria-label={t('动画进度', 'Timeline')} style={{ ['--v' as any]: T / INTRO_LEN }} onChange={(e) => rig.seek?.(+e.target.value)} />
        <span className="num">{fmtTime(T)} / {fmtTime(INTRO_LEN)}</span>
        <button className="hb" aria-label={t('重新播放', 'Replay')} title={t('重新播放', 'Replay')} onClick={() => set({ introT: 0, introPlaying: true })}><RotateCcw size={15} /></button>
        <button className="hb text" onClick={() => set({ introT: INTRO_LEN })}>{t('跳过', 'Skip')}<SkipForward size={14} /></button>
      </div>
    </>
  )
}
function Showcase() {
  const c = useCtx(), { machine, rig, os } = c, t = useT(), set = machine.getState().set
  void os; void rig; void c
  const color = useMachine((s) => s.color), en = useMachine((s) => s.env), lid = useMachine((s) => s.lid), power = useMachine(effPower), lit = useMachine(screenLit)
  return (
    <>
      <AnimatePresence>
        {(power === 'login' || power === 'locked') && lid > 20 && <motion.button key="cta" className="cta" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} onClick={() => { login(c); set({ mode: 'operate' }) }}>{t(`以 ${os.getState().settings.userName} 登录`, `Log in as ${os.getState().settings.userName}`)}</motion.button>}
        {power === 'desktop' && lid > 20 && <motion.p key="tip" className="tip" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>{t('点按屏幕进入系统，点按键帽输入文字', 'Click the screen to step in. Click keycaps to type.')}</motion.p>}
      </AnimatePresence>
      <div className="ctx-bar hglass">
        <button className={`hb ${lit ? 'on' : ''}`} title={t('电源', 'Power')} aria-label={t('电源', 'Power')} onClick={() => { if (machine.getState().lid < 20) set({ lid: 108 }); const p = machine.getState().power; if (p === 'desktop') set({ powerDialog: true }); else pressPower(c) }}><PowerIcon size={16} /></button>
        <i className="sep" />
        <label className="lid"><span>{t('开合', 'Lid')}</span><input type="range" min={0} max={132} value={lid} style={{ ['--v' as any]: lid / 132 }} aria-label={t('屏幕开合角度', 'Lid angle')} onChange={(e) => set({ lid: +e.target.value })} /><b className="num">{Math.round(lid)}°</b></label>
        <i className="sep" />
        <div className="sws" role="radiogroup" aria-label={t('机身颜色', 'Finish')}>{(Object.keys(BODY) as BodyColor[]).map((k) => <button key={k} role="radio" aria-checked={color === k} className={`sw ${color === k ? 'on' : ''}`} title={t(BODY[k].zh, BODY[k].en)} aria-label={t(BODY[k].zh, BODY[k].en)} style={{ background: `linear-gradient(135deg,color-mix(in srgb,${BODY[k].css},#fff 26%),${BODY[k].css})` }} onClick={() => set({ color: k })} />)}</div>
        <i className="sep" />
        <div className="sws" role="radiogroup" aria-label={t('展示环境', 'Environment')}>{ENVS.map((k) => <button key={k.id} role="radio" aria-checked={en === k.id} className={`sw sq ${en === k.id ? 'on' : ''}`} title={t(k.zh, k.en)} aria-label={t(k.zh, k.en)} style={{ background: k.css }} onClick={() => set({ env: k.id })} />)}</div>
      </div>
    </>
  )
}
function ExplodeBar() {
  const c = useCtx(), { machine, rig, os } = c, t = useT(), set = machine.getState().set
  void os; void rig; void c
  const ex = useMachine((s) => s.explode), iso = useMachine((s) => s.isolated)
  if (iso) return null
  return (
    <div className="ctx-bar hglass">
      <button className="hb text" onClick={() => set({ explode: 1 })} disabled={ex === 1}>{t('一键分解', 'Explode')}</button>
      <label className="lid big"><input type="range" min={0} max={100} value={Math.round(ex * 100)} style={{ ['--v' as any]: ex }} aria-label={t('拆解进度', 'Teardown progress')} onChange={(e) => set({ explode: +e.target.value / 100 })} /><b className="num">{Math.round(ex * 100)}%</b></label>
      <button className="hb text" onClick={() => set({ explode: 0, hidden: [], selected: null })} disabled={ex === 0}>{t('重新组装', 'Reassemble')}</button>
    </div>
  )
}
function Teardown() {
  const c = useCtx(), { machine, rig, os } = c, t = useT(), set = machine.getState().set
  void os; void rig; void c
  const sel = useMachine((s) => s.selected), hov = useMachine((s) => s.hovered), iso = useMachine((s) => s.isolated), hidden = useMachine((s) => s.hidden), ex = useMachine((s) => s.explode)
  useEffect(() => { const i = setTimeout(() => machine.getState().mode === 'teardown' && machine.getState().explode === 0 && !machine.getState().busy && set({ explode: 1 }), 350); return () => clearTimeout(i) }, [])
  const p = sel ? PART_BY_ID.get(sel) : null
  const step = (d: number) => { const i = PARTS.findIndex((x) => x.id === sel), n = PARTS[(i + d + PARTS.length) % PARTS.length].id; set({ selected: n, isolated: iso ? n : null }) }
  return (
    <>
      <aside className="plist hglass scroll"><h6>{t('零件', 'Parts')} <em>{PARTS.length}</em></h6>
        {PARTS.map((x) => <div key={x.id} className={`pl ${sel === x.id ? 'on' : ''} ${hov === x.id ? 'hov' : ''} ${hidden.includes(x.id) ? 'off' : ''}`} onMouseEnter={() => set({ hovered: x.id })} onMouseLeave={() => set({ hovered: null })}><button onClick={() => set({ selected: x.id, isolated: iso ? x.id : null })}>{t(x.zh, x.en)}</button><button className="eye" aria-label={hidden.includes(x.id) ? t('显示', 'Show') : t('隐藏', 'Hide')} onClick={() => set({ hidden: hidden.includes(x.id) ? hidden.filter((h) => h !== x.id) : [...hidden, x.id] })}>{hidden.includes(x.id) ? <EyeOff size={13} /> : <Eye size={13} />}</button></div>)}
        {hidden.length > 0 && <button className="btn-h" onClick={() => set({ hidden: [] })}>{t('显示全部零件', 'Show all parts')}</button>}
      </aside>
      {!p && hov && ex > 0.05 && <div className="hovname">{t(PART_BY_ID.get(hov)!.zh, PART_BY_ID.get(hov)!.en)}</div>}
      <AnimatePresence>
        {p && <motion.aside className="pinfo hglass" key="info" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 30 }} transition={{ type: 'spring', stiffness: 360, damping: 34 }}>
          <button className="x" aria-label={t('关闭', 'Close')} onClick={() => set({ selected: null, isolated: null })}><X size={14} /></button>
          <h3>{p.zh}</h3><h5>{p.en}</h5><p>{p.desc}</p>
          <dl><dt>{t('主要功能', 'Function')}</dt><dd>{p.fn}</dd><dt>{t('所在位置', 'Location')}</dt><dd>{p.loc}</dd></dl>
          <div className="pa">
            {iso ? <button className="btn-h pri" onClick={() => set({ isolated: null })}><Undo2 size={14} />{t('返回全部零件', 'Back to all parts')}</button>
              : <button className="btn-h pri" onClick={() => set({ isolated: p.id })}><RotateCw size={14} />{t('单独查看并旋转', 'Isolate and rotate')}</button>}
            {!iso && <button className="btn-h" onClick={() => set({ hidden: hidden.length >= PARTS.length - 1 ? [] : PARTS.map((x) => x.id).filter((x) => x !== p.id) })}><EyeOff size={14} />{hidden.length >= PARTS.length - 1 ? t('显示全部零件', 'Show all parts') : t('隐藏其他零件', 'Hide other parts')}</button>}
            <div className="pn"><button className="btn-h" aria-label={t('上一个零件', 'Previous part')} onClick={() => step(-1)}><ChevronLeft size={15} /></button><button className="btn-h" aria-label={t('下一个零件', 'Next part')} onClick={() => step(1)}><ChevronRight size={15} /></button></div>
          </div>
          {iso && <p className="fine">{t('拖动可向任意方向旋转 360°，滚轮缩放，双击回正。', 'Drag to rotate freely, scroll to zoom, double-click to reset.')}</p>}
        </motion.aside>}
      </AnimatePresence>
    </>
  )
}
