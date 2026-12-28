// 手柄管理：分配、加入/退出、测试页、自定义映射
import { useEffect, useRef, useState } from 'react'
import { back, go, room, setRoom, useRoom } from '../core/store'
import { hub, useHub } from '../input/hub'
import { BTN, BTN_NAMES, KB1, KB2, KB_LABEL, KIND_ZH, LABEL, keyName, type BtnName, type KbAct } from '../input/mapping'
import { F, Layer } from './focus'
import { Icon } from '../ui/Icon'
import { Act, Slide, Toggle } from './bits'
import { Bg, Hints, Top } from './Shell'

export const PC = ['#3d8bff', '#ff4d5e', '#39d98a', '#ffb53d']
export function Pads() {
  const { pads, joined } = useHub(), r = useRoom(), [map, setMap] = useState<null | 'kb1' | 'kb2' | number>(null)
  return (
    <Layer k="pads" className="padsv" back={back}>
      <Bg id="antigravity" dim={0.8} />
      <Top />
      <h1>手柄管理</h1>
      <div className="slots">
        {[0, 1, 2, 3].map((i) => {
          const mine = pads.filter((p) => p.slot === i), kb = i === 0 || (i === 1 && r.kb2)
          return (
            <F key={i} id={'pl-' + i} auto={i === 0} className={'slot' + (joined[i] ? '' : ' no')} style={{ '--pc': PC[i] } as any} onOk={() => i > 0 && hub.join(i, !joined[i])}>
              <i className="bar" /><b>玩家 {i + 1}</b><Icon n="pad" s={96} w={1.1} />
              <span>{mine.length ? mine.map((p) => KIND_ZH[p.kind]).join('、') : kb ? (i ? '键盘（第二套按键）' : '键盘 / 点击 3D 手柄') : joined[i] ? '等待设备' : '未加入'}</span>
              {i > 0 && <small>{joined[i] ? '✕ 退出' : '✕ 加入'}</small>}
            </F>
          )
        })}
      </div>
      <div className="rows two" data-scroll="y" data-margin="40">
        {pads.map((p) => <Act key={p.index} id={'pd-' + p.index} label={KIND_ZH[p.kind]} hint={`${p.buttons} 键 · ${p.standard ? '标准映射' : '兼容映射'} · ${p.rumble ? '支持振动' : '不支持振动，已自动关闭'}`} icon="pad" onOk={() => hub.assign(p.index, (p.slot + 1) % 4)}><b style={{ color: PC[p.slot] }}>玩家 {p.slot + 1}</b><Icon n="swap" /></Act>)}
        {!pads.length && <Act id="pd-none" label="没有检测到实体手柄" hint="用 USB 或蓝牙连接后，按手柄上的任意键即可识别" icon="pad" onOk={() => {}}>等待连接</Act>}
        <Act id="pd-test" label="手柄测试" hint="查看每个按键、摇杆与扳机的实时数值" icon="speed" onOk={() => go('padtest')}><Icon n="right" /></Act>
        <Toggle id="pd-kb2" label="键盘双人" hint="玩家 2 使用方向键 + 小键盘 1/2/3/5" icon="two" v={r.kb2} set={(v) => setRoom({ kb2: v })} />
        <Act id="pd-map1" label="键盘映射 · 玩家 1" icon="grid" onOk={() => setMap('kb1')}><Icon n="right" /></Act>
        <Act id="pd-map2" label="键盘映射 · 玩家 2" icon="grid" onOk={() => setMap('kb2')}><Icon n="right" /></Act>
        {pads.map((p) => <Act key={'m' + p.index} id={'pd-m' + p.index} label={`按键映射 · ${KIND_ZH[p.kind]}`} icon="grid" onOk={() => setMap(p.index)}><Icon n="right" /></Act>)}
        <Slide id="pd-dz" label="摇杆死区" hint="摇杆漂移时调大" icon="orbit" v={r.deadzone} min={0} max={0.4} step={0.02} set={(v) => setRoom({ deadzone: v })} />
        <Toggle id="pd-vib" label="振动" hint="手柄不支持时自动降级为 3D 手柄抖动动画" icon="volume" v={r.vibration} set={(v) => setRoom({ vibration: v })} />
      </div>
      <Hints list={[['a', '确定'], ['b', '返回']]} />
      {map !== null && <MapView which={map} close={() => setMap(null)} />}
    </Layer>
  )
}
function MapView({ which, close }: { which: 'kb1' | 'kb2' | number; close(): void }) {
  const h = useHub(), [wait, setWait] = useState<string | null>(null), stop = useRef<null | (() => void)>(null)
  useEffect(() => () => stop.current?.(), [])
  const kb = typeof which === 'string', pad = kb ? null : h.pads.find((p) => p.index === which), rm = pad ? h.remap[pad.id] ?? {} : {}
  const acts = kb ? (Object.keys(KB_LABEL) as KbAct[]).filter((a) => which === 'kb1' || !['ru', 'rd', 'rl', 'rr', 'up', 'down', 'left', 'right', 'create', 'touch', 'l3', 'r3', 'ps'].includes(a)) : BTN_NAMES.filter((b) => b !== 'ps')
  const listen = (a: string) => {
    setWait(a)
    // 等确认键松开后再开始监听，避免把它自己录进去
    setTimeout(() => { stop.current = hub.listen((c) => {
      stop.current = null; setWait(null)
      if (kb && c.code && c.code !== 'Escape') {
        const m = { ...h[which] }
        for (const k of Object.keys(m) as KbAct[]) m[k] = m[k]!.filter((x) => x !== c.code)
        m[a as KbAct] = [c.code]
        useHub.setState({ [which]: m } as any)
      } else if (!kb && pad && c.button != null) useHub.setState({ remap: { ...h.remap, [pad.id]: { ...rm, [BTN[a as BtnName]]: c.button } } })
    }) }, 260)
  }
  return (
    <Layer k={'map-' + which} className="sheet" back={() => { if (!stop.current) close() }}>
      <h2>{kb ? `键盘映射 · 玩家 ${which === 'kb1' ? 1 : 2}` : '手柄按键映射'}</h2><p>选中一项按 ✕，然后按下新的{kb ? '键盘按键' : '手柄按键'}。{kb && '同一个键只会保留给最后设置的动作。'}</p>
      <div className="mapgrid" data-scroll="y" data-margin="60">
        {acts.map((a, i) => <F key={a} id={'mp-' + a} auto={i === 0} className={'mp' + (wait === a ? ' wait' : '')} onOk={() => listen(a)}><span>{kb ? KB_LABEL[a as KbAct] : LABEL[a as BtnName]}</span><b>{wait === a ? '请按键…' : kb ? (h[which][a as KbAct] ?? []).map(keyName).join(' / ') || '未设置' : `按钮 ${rm[BTN[a as BtnName]] ?? BTN[a as BtnName]}`}</b></F>)}
      </div>
      <div className="acts in"><F id="mp-reset" className="btn" onOk={() => (kb ? useHub.setState({ [which]: { ...(which === 'kb1' ? KB1 : KB2) } } as any) : pad && useHub.setState({ remap: { ...h.remap, [pad.id]: {} } }))}><Icon n="restart" />恢复默认</F><F id="mp-close" className="btn" onOk={close}><Icon n="check" />完成</F></div>
    </Layer>
  )
}
/** 手柄测试：每帧直接改 DOM，不经过 React */
export function PadTest() {
  const ref = useRef<SVGSVGElement>(null), val = useRef<HTMLDivElement>(null), [slot, setSlot] = useState(0), joined = useHub((s) => s.joined)
  useEffect(() => {
    let id = 0
    const loop = () => {
      id = requestAnimationFrame(loop)
      const p = hub.pads[slot], svg = ref.current
      if (!svg) return
      for (const n of BTN_NAMES) { const e = svg.querySelector<SVGElement>(`[data-b="${n}"]`), v = p.b[BTN[n]]; if (e) { e.style.fill = v > 0.02 ? PC[slot] : ''; e.style.fillOpacity = v > 0.02 ? String(0.25 + v * 0.75) : '' } }
      for (const k of [0, 1]) svg.querySelector<SVGElement>(`[data-s="${k}"]`)?.setAttribute('transform', `translate(${p.a[k * 2] * 26} ${p.a[k * 2 + 1] * 26})`)
      if (val.current) val.current.textContent = `左摇杆 ${p.a[0].toFixed(2)}, ${p.a[1].toFixed(2)}    右摇杆 ${p.a[2].toFixed(2)}, ${p.a[3].toFixed(2)}    L2 ${p.b[6].toFixed(2)}    R2 ${p.b[7].toFixed(2)}`
    }
    loop()
    return () => cancelAnimationFrame(id)
  }, [slot])
  const C = (n: BtnName, x: number, y: number, r: number) => <circle data-b={n} cx={x} cy={y} r={r} />
  return (
    <Layer k="padtest" className="ptest" back={() => { if (room().screen === 'padtest') back() }}>
      <Bg id="antigravity" dim={0.86} />
      <h1>手柄测试</h1>
      <div className="acts in">{[0, 1, 2, 3].filter((i) => joined[i]).map((i) => <F key={i} id={'pt-' + i} auto={i === 0} className={'btn' + (slot === i ? ' main' : '')} onOk={() => setSlot(i)}>玩家 {i + 1}</F>)}<F id="pt-vib" className="btn" onOk={() => { hub.rumble(slot, 1, 0.6, 500) }}><Icon n="volume" />测试振动</F></div>
      <svg ref={ref} viewBox="0 0 900 560" className="ptsvg" style={{ '--pc': PC[slot] } as any}>
        <path className="body" d="M240 120c-70 0-104 30-124 100L58 420c-20 80 60 130 112 60l70-92c20-24 40-34 70-34h280c30 0 50 10 70 34l70 92c52 70 132 20 112-60l-58-200c-20-70-54-100-124-100z" />
        <rect data-b="l2" x="150" y="22" width="120" height="44" rx="14" /><rect data-b="r2" x="630" y="22" width="120" height="44" rx="14" /><rect data-b="l1" x="150" y="78" width="120" height="26" rx="12" /><rect data-b="r1" x="630" y="78" width="120" height="26" rx="12" />
        <rect data-b="touch" x="310" y="136" width="280" height="130" rx="22" /><path className="lightbar" d="M300 140v110M600 140v110" />
        <rect data-b="create" x="270" y="140" width="16" height="42" rx="8" /><rect data-b="options" x="614" y="140" width="16" height="42" rx="8" />
        <path data-b="up" d="M176 180h36v34l-18 18-18-18z" /><path data-b="down" d="M176 306h36v-34l-18-18-18 18z" /><path data-b="left" d="M132 225h34l18 18-18 18h-34z" /><path data-b="right" d="M256 225h-34l-18 18 18 18h34z" />
        {C('y', 706, 186, 25)}{C('b', 760, 240, 25)}{C('a', 706, 294, 25)}{C('x', 652, 240, 25)}{C('ps', 450, 306, 20)}
        <circle className="well" cx="335" cy="345" r="58" /><circle className="well" cx="565" cy="345" r="58" /><g data-s="0">{C('l3', 335, 345, 40)}</g><g data-s="1">{C('r3', 565, 345, 40)}</g>
      </svg>
      <div ref={val} className="ptval num" />
      <Hints list={[['b', '返回']]} />
    </Layer>
  )
}
