// 覆盖在系统 / 游戏之上的层：快捷菜单、弹窗、载入、成就弹出、提示条
import { useEffect, useState } from 'react'
import { byId } from '../games/catalog'
import { artURL } from '../games/art'
import { host } from '../games/host'
import { go, setRoom, useRoom } from '../core/store'
import { useProfile } from '../core/db'
import { TIER_ZH, onTrophy, type Trophy } from '../ach/trophies'
import { takeShot } from '../core/shot'
import { fmtPlay } from '../core/util'
import { F, Layer } from './focus'
import { Btn, Icon } from '../ui/Icon'
import { Cup } from './bits'
import { back2game, closeQuick, goHome, play, quitGame, restart, shutdown, sleep } from './power'
import { useHub } from '../input/hub'
import { PC } from './Pads'

export function Quick() {
  const s = useRoom((r) => r.session), front = useRoom((r) => r.front), vol = useRoom((r) => r.volume), view = useRoom((r) => r.view), recent = useProfile((p) => p.recent), joined = useHub((h) => h.joined), [pow, setPow] = useState(false)
  const g = s && byId(s.id), others = recent.filter((id) => id !== s?.id).slice(0, 5)
  return (
    <Layer k="quick" className="quick" back={() => (pow ? setPow(false) : closeQuick())}>
      <div className="q-shade" />
      {g && s && <div className="q-game"><img src={artURL(g.id, 'cover')} alt="" /><div><small>{s.phase === 'paused' ? '已暂停' : '运行中'}</small><h1>{g.zh}</h1><p>{g.en} · 累计 {fmtPlay(useProfile.getState().stats[g.id]?.time ?? 0)}{s.players === 2 ? ' · 双人' : ''}</p>
        <div className="q-ctl">{g.controls.slice(0, 6).map(([k, v]) => <span key={k + v}><b>{k}</b>{v}</span>)}</div></div></div>}
      {others.length > 0 && <div className="q-sw"><small>切换游戏</small><div>{others.map((id) => <F key={id} id={'qs-' + id} className="q-tile" onOk={() => { setRoom({ quick: false }); play(id) }} label={byId(id).zh}><img src={artURL(id, 'cover')} alt="" /></F>)}</div></div>}
      <div className="q-bar">
        {s && <F id="q-resume" auto className="qi" onOk={back2game}><Icon n="play" fill s={40} /><span>继续</span></F>}
        <F id="q-home" auto={!s} className="qi" onOk={goHome}><Icon n="home" s={40} /><span>主页</span></F>
        {s && <F id="q-re" className="qi" onOk={() => { setRoom({ quick: false, front: true }); host.restart() }}><Icon n="restart" s={40} /><span>重新开始</span></F>}
        {s && <F id="q-exit" className="qi" onOk={quitGame}><Icon n="exit" s={40} /><span>退出游戏</span></F>}
        <F id="q-shot" className="qi" onOk={() => { setRoom({ quick: false }); setTimeout(() => { void takeShot('tv').then(() => setRoom({ quick: true })) }, 60) }}><Icon n="camera" s={40} /><span>截图</span></F>
        <F id="q-pads" className="qi" onOk={() => { setRoom({ quick: false, front: false }); go('pads') }}><span className="qpads">{joined.map((j, i) => j && <i key={i} style={{ background: PC[i] }} />)}</span><Icon n="pad" s={40} /><span>手柄</span></F>
        <F id="q-view" className="qi" onOk={() => { setRoom({ view: view === 'full' ? 'sofa' : 'full' }); if (front) back2game() }}><Icon n={view === 'full' ? 'sofa' : 'full'} s={40} /><span>{view === 'full' ? '回到沙发' : '电视全屏'}</span></F>
        <F id="q-vol" className="qi vol" onLeft={() => { setRoom({ volume: Math.max(0, +(vol - 0.05).toFixed(2)) }); return true }} onRight={() => { setRoom({ volume: Math.min(1, +(vol + 0.05).toFixed(2)) }); return true }} onOk={() => setRoom({ volume: vol ? 0 : 0.7 })}><Icon n={vol ? 'volume' : 'mute'} s={40} /><span className="sl"><i style={{ width: vol * 100 + '%' }} /></span></F>
        <F id="q-pow" className="qi" onOk={() => setPow(!pow)}><Icon n="power" s={40} /><span>电源</span></F>
      </div>
      {pow && <Layer k="quick-pow" className="q-pow" back={() => setPow(false)}><F id="qp-s" auto className="row" onOk={sleep}><Icon n="moon" s={34} />睡眠</F><F id="qp-r" className="row" onOk={restart}><Icon n="restart" s={34} />重新启动</F><F id="qp-o" className="row" onOk={() => shutdown()}><Icon n="power" s={34} />关机</F></Layer>}
    </Layer>
  )
}
export function Dialog() {
  const d = useRoom((s) => s.dialog)!
  const no = () => setRoom({ dialog: null })
  return <Layer k="dialog" className="dlg" back={no}><div><h2>{d.title}</h2><p>{d.text}</p><div className="acts in">{d.cancel && <F id="dl-no" auto={d.danger} className="btn" onOk={no}>{d.cancel}</F>}<F id="dl-ok" auto={!d.danger} className={'btn main' + (d.danger ? ' red' : '')} onOk={d.onOk}>{d.ok}</F></div></div></Layer>
}
/** 载入画面：显示真实阶段，不做假进度条 */
export function Loading() {
  const s = useRoom((r) => r.session)!, disc = useRoom((r) => r.discReading), g = byId(s.id), stage = s.error ? '启动遇到问题' : host.alive ? '正在初始化游戏' : disc ? '正在读取光盘' : '正在载入本地游戏文件'
  const [, tick] = useState(0)
  useEffect(() => { const i = setInterval(() => tick((x) => x + 1), 200); return () => clearInterval(i) }, [])
  const c = <><img className="ld-bg" src={artURL(s.id)} alt="" /><div className="ld-sh" /><div className="ld-in"><small>{g.en}</small><h1>{g.zh}</h1><p>{s.error ?? g.tagline}</p>{!s.error && <div className="ld-dots"><i /><i /><i /><span>{stage}</span></div>}
    {s.error && <div className="acts in"><F id="ld-re" auto className="btn main" onOk={() => host.restart()}><Icon n="restart" />重试</F><F id="ld-x" className="btn" onOk={quitGame}><Icon n="exit" />返回主页</F></div>}</div>
    <div className="ld-ctl">{g.controls.slice(0, 6).map(([k, v]) => <span key={k + v}><b>{k}</b>{v}</span>)}</div></>
  return s.error ? <Layer k="ld-err" className="ld" back={quitGame}>{c}</Layer> : <div className="ld">{c}</div>
}
export function TrophyPop() {
  const [t, set] = useState<Trophy | null>(null), [vis, setVis] = useState(false)
  useEffect(() => { onTrophy.show = (x) => { if (x) { set(x); setVis(true) } else setVis(false) }; return () => { onTrophy.show = null } }, [])
  return <div className={'tpop' + (vis ? ' in' : '')}>{t && <><Cup t={t.tier} s={72} /><span><small>获得{TIER_ZH[t.tier]}成就</small><b>{t.zh}</b><em>{t.desc}</em></span></>}</div>
}
export function Toast() {
  const t = useRoom((s) => s.toast)
  return <div className={'tst' + (t ? ' in' : '')}>{t && <><Icon n={t.icon ?? 'info'} s={30} />{t.text}</>}</div>
}
export const psHint = () => <span className="psh"><Btn b="ps" />Esc 打开快捷菜单</span>
