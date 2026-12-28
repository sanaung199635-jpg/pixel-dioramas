// 电视：固定 1920×1080 的真实 DOM，层次为 游戏 iframe → 系统界面 → 电视自身 OSD。
// 视角切换只改变最外层的 transform，游戏与系统始终是同一个实例。
import { useEffect, useRef, useState } from 'react'
import { hasSignal, useRoom } from '../core/store'
import { host } from '../games/host'
import { Boot, Detail, Home, Library, Users } from './Shell'
import { Gallery, Profile } from './Me'
import { PadTest, Pads } from './Pads'
import { Settings } from './Settings'
import { Dialog, Loading, Quick, Toast, TrophyPop } from './Overlay'
import { CastLayer } from '../link/Cast'
import { useBridge } from '../link/bridge'
import './os.css'

const MODE = { standard: 'none', game: 'contrast(1.04)', cinema: 'saturate(.92) sepia(.1) contrast(1.02) brightness(.93)', vivid: 'saturate(1.35) contrast(1.08)' }
export function Tv({ hostRef, tvRef }: { hostRef: React.Ref<HTMLDivElement>; tvRef: React.Ref<HTMLDivElement> }) {
  const s = useRoom(), game = useRef<HTMLDivElement>(null), sig = hasSignal(s), cast = useBridge((b) => !!b.cast) && s.tvInput === 'HDMI 2'
  useEffect(() => { host.layer = game.current }, [])
  const showGame = s.tvOn && sig && s.power === 'on' && s.front && !!s.session
  const loading = showGame && (s.session!.phase === 'loading' || s.session!.status === 'loading' || !!s.session!.error)
  return (
    <div className="tv-host" ref={hostRef}>
      <div className={'tv' + (s.reduceMotion ? ' calm' : '')} ref={tvRef} style={{ filter: MODE[s.tvMode] }}>
        <div className="tv-game" ref={game} style={{ visibility: showGame ? 'visible' : 'hidden' }} />
        <div className="os" data-tv-os>
          {s.tvOn && sig && <>
            {s.power === 'booting' && <Boot />}
            {(s.power === 'shutting' || s.power === 'restarting') && <div className="bye"><i /><span>{s.power === 'shutting' ? '正在关闭…' : '正在重新启动…'}</span></div>}
            {s.power === 'on' && !showGame && (s.screen === 'users' ? <Users /> : s.screen === 'library' ? <Library /> : s.screen === 'detail' ? <Detail /> : s.screen === 'profile' || s.screen === 'board' ? <Profile /> : s.screen === 'gallery' ? <Gallery /> : s.screen === 'pads' ? <Pads /> : s.screen === 'padtest' ? <PadTest /> : s.screen === 'settings' || s.screen === 'credits' || s.screen === 'storage' ? <Settings /> : <Home />)}
            {loading && <Loading />}
            {s.power === 'on' && s.quick && <Quick />}
            {s.power === 'on' && s.dialog && <Dialog />}
            <TrophyPop /><Toast />
          </>}
        </div>
        {s.tvOn && !sig && (cast ? <CastLayer /> : <NoSignal />)}
        <Osd />
        <div className="tv-dim" style={{ opacity: s.tvOn ? (1 - s.tvBright) * 0.75 : 0 }} />
        <div className={'tv-off' + (s.tvOn ? '' : ' in')} />
      </div>
    </div>
  )
}
function NoSignal() {
  const inp = useRoom((s) => s.tvInput), p = useRoom((s) => s.power)
  return <div className="nosig"><div><b>{inp === '电视' ? '没有电视信号源' : '无信号'}</b><span>{inp === 'HDMI 1' ? (p === 'sleep' ? 'HDMI 1 · 主机处于睡眠状态' : 'HDMI 1 · 主机未开机') : inp === '电视' ? '请选择 HDMI 1 返回主机' : `${inp} · 没有连接设备`}</span></div></div>
}
/** 电视自身的屏幕提示：输入源 / 音量 / 亮度变化时显示 */
function Osd() {
  const inp = useRoom((s) => s.tvInput), vol = useRoom((s) => s.volume), br = useRoom((s) => s.tvBright), on = useRoom((s) => s.tvOn), mode = useRoom((s) => s.tvMode), quick = useRoom((s) => s.quick), scr = useRoom((s) => s.screen)
  const phone = useBridge((b) => !!b.cast)
  const [m, setM] = useState<{ k: string; n: number } | null>(null), prev = useRef({ inp, vol, br, on, mode })
  useEffect(() => {
    const p = prev.current, k = p.inp !== inp || (on && !p.on) ? 'in' : p.vol !== vol ? 'vol' : p.br !== br ? 'br' : p.mode !== mode ? 'mode' : ''
    prev.current = { inp, vol, br, on, mode }
    if (!k || !on || quick || (scr === 'settings' && k !== 'in')) return
    const n = Date.now()
    setM({ k, n })
    const t = setTimeout(() => setM((x) => (x?.n === n ? null : x)), 2600)
    return () => clearTimeout(t)
  }, [inp, vol, br, on, mode])
  if (!m || !on) return null
  return <div className={'tosd ' + m.k}>{m.k === 'in' ? <><b>{inp}</b><span>{inp === 'HDMI 1' ? '主机' : inp === '电视' ? '调谐器' : inp === 'HDMI 2' && phone ? '手机投屏' : '空闲'}</span></> : m.k === 'mode' ? <><b>画面模式</b><span>{{ standard: '标准', game: '游戏', cinema: '电影', vivid: '鲜艳' }[mode]}</span></> : <><span>{m.k === 'vol' ? '音量' : '亮度'}</span><i><u style={{ width: `${(m.k === 'vol' ? vol : br) * 100}%` }} /></i><b className="num">{Math.round((m.k === 'vol' ? vol : br) * 100)}</b></>}</div>
}
