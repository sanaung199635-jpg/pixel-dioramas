import { Component, lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { Tv } from './system/Tv'
import { Hud, cycleFpv, setView, skipIntro } from './ui/Hud'
import { hub } from './input/hub'
import { host } from './games/host'
import { room, setRoom, toast, useRoom, type View } from './core/store'
import { bump, profile } from './core/db'
import * as power from './system/power'
import * as disc from './core/disc'
import { rig } from './three/rig'
import { useQuality } from './core/quality'
import { putBack } from './core/disc'
import { LinkCode } from './link/Cast'
import { openedByPhone } from './link/bridge'

/** 先取回房间的扫描材质、模型与烘焙光照，再搭建场景 */
const Stage = lazy(async () => { const env = room().env, [m, a, g, p, h] = await Promise.all([import('./three/Stage'), import('./three/assets'), import('./three/gi'), import('./three/pad'), import('./three/hands')]); const lean = () => a.setTextureDrop(useQuality.getState().tier === 'low' ? 1 : 0); lean(); useQuality.subscribe(lean) // 标准档只取一半边长的贴图
  await Promise.all([a.loadRoomAssets(env), g.loadGi(env), p.loadPad(import.meta.env.BASE_URL + 'models/pad.bin'), h.loadHands(import.meta.env.BASE_URL + 'models/hand.bin')]); return { default: m.Stage } })
;(window as any).__sgr = { hub, host, room, setRoom, profile, power, disc, rig, setView, quality: async () => useQuality.getState() }

/** 页面级快捷键：不与手柄映射冲突的数字键 */
hub.hotkey = (code) => {
  const s = room()
  if (s.intro) { if (code === 'Space' || code === 'Enter') setRoom({ introPlaying: !s.introPlaying }); else if (code === 'Escape') skipIntro(); else if (code === 'ArrowRight') setRoom({ introT: Math.min(59.9, s.introT + 3) }); else if (code === 'ArrowLeft') setRoom({ introT: Math.max(0, s.introT - 3) }); return true }
  if (s.demo) { setRoom({ demo: false }); return true }
  if (s.clean && code === 'Escape') { setRoom({ clean: false }); return true }
  if (code === 'Digit9') { if (s.view !== 'teardown') { setRoom({ teardownOf: 'console' }); setView('teardown') } setRoom({ clean: !s.clean, part: null, hoverPart: null }); return true }
  const v = ({ Digit5: 'free', Digit6: 'sofa', Digit7: 'full', Digit8: 'teardown' } as Record<string, View>)[code]
  if (v) { setView(v); return true }
  if (code === 'Digit4' && s.view === 'sofa') { cycleFpv(); return true }
  if (code === 'Digit4' && s.view === 'free') { setRoom({ padView: !s.padView }); return true }
  if (code === 'Digit0' && s.view !== 'full') { setRoom({ panel: s.panel === 'help' ? null : 'help' }); return true }
  if (code === 'Escape') { if (s.isolated) { setRoom({ isolated: null }); return true } if (s.arrange) { setRoom({ arrange: false }); return true } if (s.held && s.discPhase !== 'loading') { putBack(); return true } if (s.panel) { setRoom({ panel: null }); return true } }
  return false
}
class Guard extends Component<{ children: React.ReactNode; fall: () => void }, { bad: boolean }> {
  state = { bad: false }
  static getDerivedStateFromError() { return { bad: true } }
  componentDidCatch(e: Error) { console.error('3D 场景启动失败', e); this.props.fall() }
  render() { return this.state.bad ? null : this.props.children }
}
export function App() {
  const h = useRef<HTMLDivElement>(null), t = useRef<HTMLDivElement>(null), [ready, setReady] = useState(false), [no3d, setNo3d] = useState(false), view = useRoom((s) => s.view)
  useEffect(() => {
    rig.host = h.current; rig.tv = t.current
    const want = sessionStorage.getItem('sgr:view') as View | null; sessionStorage.removeItem('sgr:view')
    if (want) setRoom({ view: want }); else if (!room().skipIntro && !openedByPhone()) setRoom({ intro: true, introT: 0, introPlaying: false, tvOn: false }); else setRoom({ view: 'sofa', lastRoomView: 'sofa', tvOn: true })
    if (!profile().counters['env:' + room().env]) bump('env:' + room().env)
    const ok = () => { setReady(true); if (room().intro) setRoom({ introPlaying: true, introT: 0 }) }
    addEventListener('sgr:ready', ok); return () => removeEventListener('sgr:ready', ok)
  }, [])
  // 没有 WebGL2 时退回纯电视模式，系统与游戏依然可用
  const fall = () => { setNo3d(true); setReady(true); setRoom({ intro: false, view: 'full' }); toast('这台设备无法启动 3D 场景，已切换到电视全屏模式', 'info') }
  useEffect(() => {
    if (!no3d) return
    const fit = () => { const w = h.current!.clientWidth, hh = h.current!.clientHeight, k = Math.min(w / 1920, hh / 1080); h.current!.style.zIndex = '4'; t.current!.style.transform = `translate(${(w - 1920 * k) / 2}px,${(hh - 1080 * k) / 2}px) scale(${k})` }
    fit(); addEventListener('resize', fit); return () => removeEventListener('resize', fit)
  }, [no3d])
  return (
    <div className="stage" data-view={view}>
      <Tv hostRef={h} tvRef={t} />
      {!no3d && <div className="cv"><Guard fall={fall}><Suspense fallback={null}>
        <Canvas flat linear dpr={1} frameloop="always" resize={{ offsetSize: true, debounce: 0 } as any} camera={{ fov: 32, near: 0.2, far: 1700, position: [12, 14, 26] }} gl={{ alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'high-performance', stencil: false }}><Stage /></Canvas>
      </Suspense></Guard></div>}
      <Hud />
      <LinkCode />
      <div className={'boot' + (ready ? ' out' : '')} aria-hidden={ready}><b>SAN GAME ROOM</b>{!ready && <span>正在搭建房间与编译光影…</span>}</div>
    </div>
  )
}
