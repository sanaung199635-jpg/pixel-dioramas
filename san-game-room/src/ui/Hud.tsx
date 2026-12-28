// 房间层的操作界面：视角、房间 / 电视 / 主机面板、开场控制、拆解与光盘操作条。
import { useEffect, useRef, useState } from 'react'
import { FPV, room, setRoom, toast, useRoom, type Room } from '../core/store'
import { ORDER, TIERS, useQuality } from '../core/quality'
import { Icon } from './Icon'
import { COLORS, ENVS } from '../system/Settings'
import { CHAPTERS, INTRO_LEN, rig } from '../three/rig'
import { CONSOLE_PARTS } from '../three/console'
import { PAD_PARTS } from '../three/pad'
import { TV_PARTS } from '../three/tv'
import { STUDIOS } from '../three/studio'
import { byId } from '../games/catalog'
import { eject, flipBox, insert, openBox, putBack, takeDisc } from '../core/disc'
import { play, powerOn, pressPower, restart, shutdown, sleep } from '../system/power'
import { takeShot } from '../core/shot'
import { useHub } from '../input/hub'
import { PC } from '../system/Pads'
import { sfx } from '../core/audio'
import './hud.css'

const VIEWS: [Room['view'], string, string, string][] = [['free', '自由观察', 'orbit', '5'], ['sofa', '沙发视角', 'sofa', '6'], ['full', '电视全屏', 'full', '7'], ['teardown', '拆解', 'layers', '8']]
export function setView(v: Room['view']) {
  const s = room()
  if (s.intro || s.view === v) return
  if (s.held) putBack()
  sfx('open')
  setRoom({ view: v, demo: false, clean: false, arrange: false, panel: null, padView: false, isolated: null, part: null, hoverPart: null, ...(v === 'free' || v === 'sofa' ? { lastRoomView: v } : {}), ...(v === 'teardown' ? { explode: 0 } : { autoRotate: false }) })
}
/** 沙发视角里循环切换 纯净 → 沉浸双手 → 仅手柄 */
export const cycleFpv = () => { const i = FPV.findIndex(([k]) => k === room().fpv), [k, zh] = FPV[(i + 1) % FPV.length]; setRoom({ fpv: k }); sfx('tick'); toast(`第一人称：${zh}`, 'pad') }
export const PARTS = { console: CONSOLE_PARTS, pad: PAD_PARTS, tv: TV_PARTS }
const Ib = ({ n, t, on, f, k }: { n: string; t: string; on?: boolean; f(): void; k?: string }) => <button className={'ib' + (on ? ' on' : '')} title={k ? `${t}（${k}）` : t} aria-label={t} onClick={f}><Icon n={n} s={21} /></button>
const Seg = <T extends string | number>({ v, set, list }: { v: T; set(v: T): void; list: [T, string][] }) => <div className="seg">{list.map(([k, l]) => <button key={k} className={v === k ? 'on' : ''} onClick={() => set(k)}>{l}</button>)}</div>
const Range = ({ label, v, set, min = 0, max = 1, step = 0.01, fmt = (x: number) => Math.round(x * 100) + '%' }: { label: string; v: number; set(v: number): void; min?: number; max?: number; step?: number; fmt?(v: number): string }) => <label className="rg"><span>{label}<b>{fmt(v)}</b></span><input type="range" aria-label={label} min={min} max={max} step={step} value={v} onChange={(e) => set(+e.target.value)} style={{ ['--p' as string]: ((v - min) / (max - min)) * 100 + '%' }} /></label>
const Tg = ({ label, v, set, hint }: { label: string; v: boolean; set(v: boolean): void; hint?: string }) => <button className={'tg' + (v ? ' on' : '')} role="switch" aria-checked={v} onClick={() => set(!v)}><span>{label}{hint && <small>{hint}</small>}</span><i /></button>

export function Hud() {
  const s = useRoom(), [hide, setHide] = useState(false), pure = s.view === 'sofa' && s.fpv === 'clean' && s.power === 'on' && s.tvOn && !s.panel && !s.held && !s.intro, idle = useIdle(pure)
  if (s.intro) return <Intro />
  if (s.view === 'full') return <FullBar />
  if (s.clean) return <Clean />
  if (hide || s.demo) return <div className="ui"><button className="unhide" onClick={() => { setHide(false); setRoom({ demo: false }) }}>{s.demo ? '展示模式 · 点击退出' : '显示界面'}</button></div>
  const td = s.view === 'teardown'
  return (
    <div className={'ui' + (pure ? ' pure' + (idle ? ' idle' : '') : '')} data-td={td ? s.studio : undefined}>
      <header className="hd">
        <div className="brand"><b>SAN GAME ROOM</b><Status /></div>
        <nav className="views" aria-label="视角">{VIEWS.map(([v, l, i, k]) => <button key={v} className={s.view === v ? 'on' : ''} title={`${l}（${k}）`} onClick={() => setView(v)}><Icon n={i} s={19} /><span>{l}</span></button>)}</nav>
        <div className="tools">
          {!td && <><Ib n="sofa" t="房间" on={s.panel === 'room'} f={() => tog('room')} /><Ib n="tv" t="电视" on={s.panel === 'tv'} f={() => tog('tv')} /><Ib n="disc" t="主机" on={s.panel === 'console'} f={() => tog('console')} /></>}
          {s.view === 'free' && <Ib n="pad" t="拿起手柄" on={s.padView} f={() => setRoom({ padView: !s.padView })} k="4" />}
          {s.view === 'sofa' && <Ib n="pad" t={`第一人称：${FPV.find(([k]) => k === s.fpv)![1]}`} on={s.fpv !== 'clean'} f={cycleFpv} k="4" />}
          <Ib n="camera" t={td ? '高清产品照' : '房间高清截图'} f={() => void takeShot('room')} />
          <Ib n="orbit" t="重置视角" f={() => rig.resetView?.()} />
          <Ib n="help" t="操作指南" on={s.panel === 'help'} f={() => tog('help')} k="0" />
          {td ? <Ib n="film" t="纯净展示：隐藏全部界面" f={() => setRoom({ clean: true })} k="9" /> : <Ib n="x" t="隐藏界面" f={() => setHide(true)} />}
        </div>
      </header>
      {s.panel === 'room' && <RoomPanel />}{s.panel === 'tv' && <TvPanel />}{s.panel === 'console' && <ConsolePanel />}{s.panel === 'help' && <Help />}
      {td ? <TeardownUI /> : s.held ? <DiscBar /> : s.arrange ? <div className="bar"><span>拖动主机、音响、手柄底座、光盘架或绿植即可移动</span><button onClick={() => setRoom({ offsets: {} })}>恢复默认</button><button className="pri" onClick={() => setRoom({ arrange: false })}>完成</button></div> : <Prompt />}
      {(td || s.view === 'free') && s.toast && s.power !== 'on' && <div className="rt" key={s.toast.id}>{s.toast.icon && <Icon n={s.toast.icon} s={20} />}{s.toast.text}</div>}
      <div className="tip" ref={(e) => { rig.tip = e }} />
    </div>
  )
}
/** 纯净游戏模式：鼠标静止一会儿后界面淡出，移动即恢复 */
function useIdle(on: boolean) {
  const [idle, set] = useState(false)
  useEffect(() => { if (!on) { set(false); return } let t = 0; const f = () => { set(false); clearTimeout(t); t = window.setTimeout(() => set(true), 2200) }; f(); addEventListener('pointermove', f); addEventListener('pointerdown', f); return () => { removeEventListener('pointermove', f); removeEventListener('pointerdown', f); clearTimeout(t) } }, [on])
  return idle
}
const tog = (p: NonNullable<Room['panel']>) => setRoom({ panel: room().panel === p ? null : p })

function Status() {
  const p = useRoom((s) => s.power), ses = useRoom((s) => s.session), disc = useRoom((s) => s.disc), rd = useRoom((s) => s.discReading), joined = useHub((h) => h.joined), pads = useHub((h) => h.pads)
  const t = { off: '主机已关机', booting: '正在启动', on: ses ? `${byId(ses.id).zh} · ${ses.phase === 'paused' ? '已暂停' : ses.phase === 'loading' ? '载入中' : '运行中'}` : rd ? '正在读取光盘' : '主机待命', sleep: '睡眠中', shutting: '正在关机', restarting: '正在重启' }[p]
  return <div className={'stt ' + p}><i />{t}{disc && <span title={`光驱内：${byId(disc).zh}`}><Icon n="disc" s={14} />{byId(disc).zh}</span>}{joined.map((j, i) => j && <em key={i} style={{ background: PC[i] }} title={pads.find((x) => x.slot === i)?.id ?? '键盘 / 屏幕手柄'}>P{i + 1}</em>)}</div>
}
/** 根据当前状态提示下一步 */
function Prompt() {
  const s = useRoom()
  if (s.power === 'off') return <div className="bar"><button className="pri" onClick={() => powerOn()}><Icon n="power" s={20} />开机</button><span>也可以点机身电源键，或按 <kbd>Esc</kbd></span></div>
  if (s.power === 'sleep') return <div className="bar"><button className="pri" onClick={() => powerOn()}><Icon n="power" s={20} />唤醒主机</button><span>游戏进度已保留</span></div>
  if (s.power !== 'on') return null
  if (!s.tvOn) return <div className="bar"><button className="pri" onClick={() => setRoom({ tvOn: true })}><Icon n="tv" s={20} />打开电视</button></div>
  if (s.tvInput !== 'HDMI 1') return <div className="bar"><button className="pri" onClick={() => setRoom({ tvInput: 'HDMI 1' })}><Icon n="input" s={20} />切回 HDMI 1</button><span>主机接在 HDMI 1</span></div>
  if (!s.hints) return null
  return <div className="bar thin"><span><kbd>方向键</kbd>选择</span><span><kbd>空格</kbd>确定</span><span><kbd>Esc</kbd>主页菜单</span>{s.view === 'free' && <span>拖动旋转 · 滚轮缩放 · 点架上的盒子取光盘</span>}{s.view === 'sofa' && <span>按住画面可环顾四周</span>}</div>
}
function FullBar() {
  const last = useRoom((s) => s.lastRoomView), [open, setOpen] = useState(true)
  useEffect(() => { const t = setTimeout(() => setOpen(false), 2600); return () => clearTimeout(t) }, [])
  const fs = () => { document.fullscreenElement ? void document.exitFullscreen() : void document.documentElement.requestFullscreen().catch(() => {}) }
  return <div className={'fb' + (open ? ' in' : '')} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}><div><button onClick={() => setView(last)}><Icon n={last === 'sofa' ? 'sofa' : 'orbit'} s={19} />返回房间<kbd>6</kbd></button><button onClick={fs}><Icon n="full" s={19} />浏览器全屏</button><button onClick={() => void takeShot('tv')}><Icon n="camera" s={19} />截图<kbd>1</kbd></button></div></div>
}

/* ———— 开场控制 ———— */
function Intro() {
  const t = useRoom((s) => s.introT), on = useRoom((s) => s.introPlaying), rate = useRoom((s) => s.introRate), ch = CHAPTERS.filter(([a]) => t >= a).at(-1)!, [idle, setIdle] = useState(false), tm = useRef(0)
  useEffect(() => { const f = () => { setIdle(false); clearTimeout(tm.current); tm.current = setTimeout(() => setIdle(true), 2800) as unknown as number }; f(); addEventListener('pointermove', f); addEventListener('keydown', f); return () => { removeEventListener('pointermove', f); removeEventListener('keydown', f); clearTimeout(tm.current) } }, [])
  return <div className={'ui intro' + (idle && on ? ' idle' : '')}>
    {t < 4.6 && <div className="it-t" style={{ opacity: Math.min(1, t / 1.2) * Math.min(1, (4.6 - t) / 0.8) }}><h1>SAN GAME ROOM</h1><p>从一颗芯片开始</p></div>}
    <div className="it-c"><div className="it-l"><b>{ch[1]}</b><span className="num">{Math.floor(t).toString().padStart(2, '0')} / {INTRO_LEN} 秒</span></div>
      <div className="it-b"><input type="range" aria-label="开场进度" min={0} max={INTRO_LEN - 0.05} step={0.05} value={t} onChange={(e) => setRoom({ introT: +e.target.value })} style={{ ['--p' as string]: (t / INTRO_LEN) * 100 + '%' }} />{CHAPTERS.slice(1).map(([a, n]) => <i key={a} style={{ left: (a / INTRO_LEN) * 100 + '%' }} title={n} />)}</div>
      <div className="it-k"><button aria-label={on ? '暂停' : '播放'} onClick={() => setRoom({ introPlaying: !on })}><Icon n={on ? 'pause' : 'play'} s={22} /></button><button onClick={() => setRoom({ introRate: rate === 1 ? 2 : rate === 2 ? 4 : 1, introPlaying: true })}><Icon n="ff" s={20} />{rate}×</button><button onClick={() => setRoom({ introT: 0, introPlaying: true })}><Icon n="restart" s={20} />重播</button><button className="pri" onClick={skipIntro}>跳过<Icon n="right" s={18} /></button></div></div>
  </div>
}
export const skipIntro = () => setRoom({ introT: INTRO_LEN, introPlaying: true, introRate: 1 })

/* ———— 面板 ———— */
const Panel = ({ t, children }: { t: string; children: React.ReactNode }) => <aside className="pn"><h2>{t}<button aria-label="关闭" onClick={() => setRoom({ panel: null })}><Icon n="x" s={18} /></button></h2><div className="pb">{children}</div></aside>
const RGBS = ['#4d7dff', '#9b5cff', '#ff4fa3', '#ff5a3c', '#ffb14a', '#5dff9b', '#39e6ff', '#ffffff']
function RoomPanel() {
  const s = useRoom(), q = useQuality()
  return <Panel t="房间">
    <div className="envs">{ENVS.map(([id, zh], i) => <button key={id} className={'env e-' + id + (s.env === id ? ' on' : '')} onClick={() => setRoom({ env: id })}><small>0{i + 1}</small>{zh}</button>)}</div>
    <h3>时间</h3><Seg v={s.time} set={(v) => setRoom({ time: v })} list={[['day', '白天'], ['dusk', '黄昏'], ['night', '夜晚']]} />
    <h3>灯光</h3><div className="sw">{RGBS.map((c) => <button key={c} aria-label={'氛围灯颜色 ' + c} className={!s.rgbFlow && s.rgb === c ? 'on' : ''} style={{ background: c }} onClick={() => setRoom({ rgb: c, rgbFlow: false })} />)}<label className="cust" title="自定义颜色"><input type="color" aria-label="自定义颜色" value={s.rgb} onChange={(e) => setRoom({ rgb: e.target.value, rgbFlow: false })} /></label></div>
    <Range label="氛围灯亮度" v={s.rgbLevel} set={(v) => setRoom({ rgbLevel: v })} /><Range label="室内灯亮度" v={s.lampLevel} set={(v) => setRoom({ lampLevel: v })} />
    <Tg label="彩虹流动" v={s.rgbFlow} set={(v) => setRoom({ rgbFlow: v })} />
    <h3>第一人称</h3><Seg v={s.fpv} set={(v) => { setView('sofa'); setRoom({ fpv: v }) }} list={FPV} /><Tg label="呼吸与手腕微动" hint="关闭后镜头与双手完全静止" v={s.sway} set={(v) => setRoom({ sway: v })} />
    <h3>布置与展示</h3><div className="two"><button onClick={() => { setView('free'); setRoom({ arrange: true, panel: null }) }}><Icon n="move" s={18} />移动设备</button><button onClick={() => { setView('free'); setRoom({ demo: true, panel: null }) }}><Icon n="film" s={18} />自动展示</button><button onClick={() => setRoom({ intro: true, introT: 0, introPlaying: true, introRate: 1, panel: null })}><Icon n="play" s={18} />重播开场</button><button className={s.autoRotate ? 'on' : ''} onClick={() => { setView('free'); setRoom({ autoRotate: !s.autoRotate, panel: 'room' }) }}><Icon n="orbit" s={18} />缓慢环绕</button></div>
    <h3>画质</h3><Seg v={q.tier} set={(v) => q.set({ tier: v, auto: false, scale: 1 })} list={ORDER.map((t) => [t, TIERS[t].zh])} /><Tg label="动态分辨率" hint={`当前 ${q.fps} FPS · 倍率 ${Math.round(q.scale * 100)}%`} v={q.auto} set={(v) => q.set({ auto: v })} />
  </Panel>
}
function TvPanel() {
  const s = useRoom()
  return <Panel t="电视遥控">
    <div className="two"><button className={s.tvOn ? 'on' : ''} onClick={() => setRoom({ tvOn: !s.tvOn })}><Icon n="power" s={18} />{s.tvOn ? '关闭电视' : '打开电视'}</button><button onClick={() => { setRoom({ tvOn: true }); setView('full') }}><Icon n="full" s={18} />全屏</button></div>
    <h3>输入源</h3><Seg v={s.tvInput} set={(v) => setRoom({ tvInput: v, tvOn: true })} list={[['HDMI 1', 'HDMI 1'], ['HDMI 2', 'HDMI 2'], ['HDMI 3', 'HDMI 3'], ['电视', '电视']]} /><p>主机接在 HDMI 1。主机开机时会自动切换过来。</p>
    <Range label="屏幕亮度" v={s.tvBright} min={0.2} set={(v) => setRoom({ tvBright: v })} /><Range label="音量" v={s.volume} set={(v) => setRoom({ volume: v })} />
    <h3>画面模式</h3><Seg v={s.tvMode} set={(v) => setRoom({ tvMode: v })} list={[['standard', '标准'], ['game', '游戏'], ['cinema', '电影'], ['vivid', '鲜艳']]} />
    <h3>尺寸</h3><Seg v={s.tvSize} set={(v) => setRoom({ tvSize: v })} list={[[55, '55 英寸'], [65, '65 英寸'], [85, '85 英寸']]} />
    <h3>安装</h3><Seg v={s.tvMount} set={(v) => setRoom({ tvMount: v })} list={[['stand', '桌面底座'], ['wall', '壁挂']]} />
  </Panel>
}
function ConsolePanel() {
  const s = useRoom()
  return <Panel t="主机">
    <div className="two"><button className={s.power === 'on' ? 'on' : ''} onClick={pressPower}><Icon n="power" s={18} />{s.power === 'on' ? '睡眠' : '开机'}</button><button disabled={!s.disc} onClick={eject}><Icon n="eject" s={18} />弹出光盘</button><button disabled={s.power !== 'on'} onClick={restart}><Icon n="restart" s={18} />重新启动</button><button disabled={s.power === 'off'} onClick={() => shutdown()}><Icon n="moon" s={18} />关机</button></div>
    <p>{s.disc ? `光驱内：《${byId(s.disc).zh}》` : '光驱内没有光盘。点架上的游戏盒可以取出光盘放入主机。'}</p>
    <h3>外壳</h3><div className="cols">{COLORS.map(([id, zh, c]) => <button key={id} className={s.color === id ? 'on' : ''} onClick={() => setRoom({ color: id })}><i style={{ background: c }} />{zh}</button>)}</div>
    <h3>摆放</h3><Seg v={s.pose} set={(v) => setRoom({ pose: v })} list={[['vertical', '竖放'], ['horizontal', '横放']]} />
    <h3>查看</h3><div className="two"><button onClick={() => { setView('free'); rig.look?.('console') }}><Icon n="orbit" s={18} />靠近主机</button><button onClick={() => { setRoom({ teardownOf: 'console' }); setView('teardown') }}><Icon n="layers" s={18} />拆解主机</button></div>
    {s.power === 'on' && <button className="wide" onClick={sleep}><Icon n="moon" s={18} />进入睡眠（橙色呼吸灯）</button>}
  </Panel>
}
function Help() {
  const L: [string, [string, string][]][] = [
    ['键盘（玩家 1）', [['W A S D', '左摇杆'], ['T F G H', '右摇杆'], ['方向键', '十字键 / 菜单选择'], ['空格 / 回车 / K', '✕ 确定'], ['L / 退格', '○ 返回'], ['J', '□'], ['I', '△'], ['Q / E', 'L1 / R1'], ['左 Shift / Z', 'L2'], ['C / U', 'R2'], ['1 / 2 / 3', '创建（截图）/ 触摸板 / 选项'], ['Esc', '主页菜单、开机']]],
    ['房间', [['5 6 7 8', '自由 / 沙发 / 全屏 / 拆解'], ['4', '自由视角：拿起或放下手柄；沙发视角：切换 纯净 / 双手 / 仅手柄'], ['9', '纯净产品展示（隐藏全部界面）'], ['0', '打开本指南'], ['鼠标左键拖动', '旋转视角'], ['右键拖动 / 滚轮', '平移 / 缩放'], ['双击空白', '重置视角']]],
    ['实体手柄', [['USB 或蓝牙连接后按任意键', '自动识别为 P1、P2'], ['手柄管理', '分配玩家、改键、测试'], ['键盘双人', '在“手柄管理”打开；P2 用方向键与小键盘']]],
  ]
  return <Panel t="操作指南">{L.map(([t, l]) => <section key={t}><h3>{t}</h3><dl>{l.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl></section>)}<p>按键可在系统“手柄管理 → 自定义映射”里修改。本作品为个人学习用途，与索尼互动娱乐无关。</p></Panel>
}

/* ———— 光盘操作条 ———— */
function DiscBar() {
  const id = useRoom((s) => s.held)!, ph = useRoom((s) => s.discPhase), g = byId(id)
  return <div className="disc"><small>{g.genre} · {g.players} · {g.license}</small><h1>{g.zh}</h1><h4>{g.en}</h4><p>{ph === 'disc' ? '按住光盘，拖到主机正面的光驱口松手，会被自动吸入。' : ph === 'loading' ? '正在吸入光盘…' : ph === 'open' ? '光盘在右侧托盘里，点一下取出。' : g.desc}</p>
    {ph !== 'loading' && <div className="db">
      {ph === 'hand' && <><button className="pri" onClick={openBox}>打开盒子</button><button onClick={flipBox}><Icon n="swap" s={18} />翻面</button></>}
      {ph === 'open' && <><button className="pri" onClick={takeDisc}>取出光盘</button><button onClick={openBox}>合上</button></>}
      {ph === 'disc' && <button className="pri" onClick={() => insert()}><Icon n="disc" s={18} />放入光驱</button>}
      {ph !== 'disc' && <button onClick={() => { putBack(); room().power === 'on' ? play(id) : powerOn() }}>{room().power === 'on' ? '数字版直接启动' : '先开机'}</button>}
      <button onClick={putBack}>放回架上</button></div>}
    <span className="by">© {g.author}</span></div>
}

/* ———— 拆解 ———— */
function TeardownUI() {
  const s = useRoom(), list = PARTS[s.teardownOf], cur = s.isolated ?? s.part, p = list.find((x) => x.id === cur), step = (d: number) => { const i = list.findIndex((x) => x.id === cur), n = list[(i + d + list.length) % list.length].id; setRoom({ part: n, isolated: s.isolated ? n : null }) }
  const anim = useRef(0), run = (to: number) => { cancelAnimationFrame(anim.current); const a = room().explode, t0 = performance.now(), d = 2600 * Math.abs(to - a) + 200; setRoom({ isolated: null }); sfx('assemble'); const f = () => { const k = Math.min(1, (performance.now() - t0) / d); setRoom({ explode: a + (to - a) * (k * k * (3 - 2 * k)) }); if (k < 1 && room().view === 'teardown') anim.current = requestAnimationFrame(f); else if (to === 0) sfx('box') }; anim.current = requestAnimationFrame(f) }
  useEffect(() => () => cancelAnimationFrame(anim.current), [])
  const ld = useRef<HTMLDivElement>(null)
  useEffect(() => { const e = ld.current!, q = <T extends Element>(x: string) => e.querySelector(x) as unknown as T; rig.leader = { root: e, box: q('.lead-t'), zh: q('b'), en: q('small'), path: q('.ln'), halo: q('.ha'), dot: q('g'), id: '', w: 0 }; return () => { rig.leader = null } }, [])
  const shots = s.teardownOf === 'console' ? SHOT_LIST : SHOT_LIST.slice(0, 3)
  return <>
    <div className="lead" ref={ld} aria-hidden="true"><svg><path className="ha" /><path className="ln" /><g><circle r="7" /><circle r="2.6" /></g></svg><div className="lead-t"><b /><small /></div></div>
    <aside className="tl"><Seg v={s.teardownOf} set={(v) => setRoom({ teardownOf: v })} list={[['console', '主机'], ['pad', '手柄'], ['tv', '电视']]} /><ul>{list.map((x) => <li key={x.id}><button className={cur === x.id ? 'on' : ''} onMouseEnter={() => setRoom({ hoverPart: x.id })} onMouseLeave={() => setRoom({ hoverPart: null })} onClick={() => setRoom({ part: x.id, isolated: s.isolated ? x.id : null })}><img src={`${import.meta.env.BASE_URL}thumbs/${s.teardownOf}-${x.id}.webp`} width={60} height={43} alt="" draggable={false} decoding="async" /><span>{x.zh}</span><Icon n="right" s={15} /></button></li>)}</ul></aside>
    {p && <aside className="tc"><small>{p.en}</small><h1>{p.zh}</h1><dl><dt>作用</dt><dd>{p.role}</dd><dt>位置</dt><dd>{p.where}</dd></dl>
      <div className="db">{s.isolated ? <button className="pri" onClick={() => setRoom({ isolated: null })}><Icon n="left" s={18} />返回整机</button> : <button className="pri" onClick={() => setRoom({ isolated: p.id })}>单独查看</button>}<button aria-label="上一个零件" onClick={() => step(-1)}><Icon n="left" s={18} /></button><button aria-label="下一个零件" onClick={() => step(1)}><Icon n="right" s={18} /></button></div>{s.isolated && <span className="by">按住拖动，可朝任意方向翻转 360°</span>}</aside>}
    <div className="dk">
      <div className="sh"><nav aria-label="镜位">{shots.map(([id, l]) => <button key={id} onClick={() => { sfx('tick'); rig.shotView?.(id) }}>{l}</button>)}</nav><div className="stu" role="radiogroup" aria-label="展示环境">{STUDIOS.map((x) => <button key={x.id} role="radio" aria-checked={s.studio === x.id} aria-label={x.zh} title={x.zh} className={s.studio === x.id ? 'on' : ''} onClick={() => setRoom({ studio: x.id })}><i style={{ background: x.sw }} /></button>)}<span>{STUDIOS.find((x) => x.id === s.studio)?.zh}</span></div></div>
      <div className="ex"><button className="pri" onClick={() => run(s.explode > 0.5 ? 0 : 1)}>{s.explode > 0.5 ? '一键组装' : '一键拆解'}</button><input type="range" aria-label="拆解程度" min={0} max={1} step={0.005} value={s.explode} onChange={(e) => { cancelAnimationFrame(anim.current); setRoom({ explode: +e.target.value, isolated: null }) }} style={{ ['--p' as string]: s.explode * 100 + '%' }} /><b className="num">{Math.round(s.explode * 100)}%</b><button className={s.autoRotate ? 'on' : ''} onClick={() => setRoom({ autoRotate: !s.autoRotate })}><Icon n="orbit" s={18} />环绕</button><button onClick={() => setRoom({ clean: true })}><Icon n="full" s={18} />纯净展示</button></div>
    </div>
  </>
}
const SHOT_LIST: [string, string][] = [['hero', '45°'], ['front', '正面'], ['back', '背面'], ['usb', '接口'], ['slot', '光驱'], ['seam', '接缝'], ['shell', '外壳'], ['vent', '格栅'], ['base', '底座'], ['rear', '后部接口']]
/** 纯净展示：画面上只剩产品，移动鼠标时短暂出现退出提示 */
function Clean() {
  const [on, setOn] = useState(true), t = useRef(0)
  useEffect(() => { const f = () => { setOn(true); clearTimeout(t.current); t.current = setTimeout(() => setOn(false), 1800) as unknown as number }; f(); addEventListener('pointermove', f); return () => { removeEventListener('pointermove', f); clearTimeout(t.current) } }, [])
  return <div className={'ui clean' + (on ? '' : ' idle')}><button className="unhide" onClick={() => setRoom({ clean: false })}>退出纯净展示<kbd>Esc</kbd></button></div>
}
