import { useEffect, useMemo, useState } from 'react'
import { Plus, X } from 'lucide-react'
import type { AppProps } from './registry'
import { useOS } from '../machine/context'
import { useData, useEsc, useNow, useT } from '../os/hooks'
import { uid } from '../core/util'
import { Bar, Empty, Seg, Toggle } from './ui'

const CITY: [string, string, string][] = [['Asia/Bangkok', '曼谷', 'Bangkok'], ['Asia/Yangon', '仰光', 'Yangon'], ['Asia/Shanghai', '北京', 'Beijing'], ['Asia/Hong_Kong', '香港', 'Hong Kong'], ['Asia/Taipei', '台北', 'Taipei'], ['Asia/Tokyo', '东京', 'Tokyo'], ['Asia/Seoul', '首尔', 'Seoul'], ['Asia/Singapore', '新加坡', 'Singapore'], ['Asia/Kolkata', '新德里', 'New Delhi'], ['Asia/Dubai', '迪拜', 'Dubai'], ['Europe/Moscow', '莫斯科', 'Moscow'], ['Europe/Paris', '巴黎', 'Paris'], ['Europe/London', '伦敦', 'London'], ['America/Sao_Paulo', '圣保罗', 'São Paulo'], ['America/New_York', '纽约', 'New York'], ['America/Los_Angeles', '旧金山', 'San Francisco'], ['Pacific/Honolulu', '檀香山', 'Honolulu'], ['Australia/Sydney', '悉尼', 'Sydney'], ['Pacific/Auckland', '奥克兰', 'Auckland']]
export const zoned = (d: Date, tz: string) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(d).map((x) => [x.type, +x.value])); return p as { year: number; month: number; day: number; hour: number; minute: number; second: number } }
const offset = (d: Date, tz: string) => { const z = zoned(d, tz); return Math.round((Date.UTC(z.year, z.month - 1, z.day, z.hour, z.minute, z.second) - d.getTime()) / 60000) }

function Face({ h, m, s, size = 74 }: { h: number; m: number; s: number; size?: number }) {
  const day = h >= 6 && h < 18
  return <svg viewBox="0 0 100 100" width={size} height={size} className={`face ${day ? '' : 'nite'}`} aria-hidden><circle cx="50" cy="50" r="48" className="fb" />{Array.from({ length: size > 100 ? 60 : 12 }, (_, i) => <line key={i} x1="50" y1="5" x2="50" y2={i % (size > 100 ? 5 : 1) ? 8 : 12} transform={`rotate(${i * (size > 100 ? 6 : 30)} 50 50)`} className="tk" />)}{size > 100 && Array.from({ length: 12 }, (_, i) => { const a = ((i + 1) / 6) * Math.PI; return <text key={i} x={50 + Math.sin(a) * 33} y={53 - Math.cos(a) * 33}>{i + 1}</text> })}<line x1="50" y1="50" x2="50" y2="27" className="hh" transform={`rotate(${(h % 12) * 30 + m / 2} 50 50)`} /><line x1="50" y1="50" x2="50" y2="14" className="mh" transform={`rotate(${m * 6 + s / 10} 50 50)`} /><line x1="50" y1="58" x2="50" y2="11" className="sh" transform={`rotate(${s * 6} 50 50)`} /><circle cx="50" cy="50" r="2.4" className="ct" /></svg>
}
interface Alarm { id: string; time: string; label: string; on: boolean; days: number[] }
interface Timer { end: number; left: number; total: number }
interface Watch { start: number; acc: number; laps: number[] }

export function Clock({ props }: AppProps) {
  const t = useT(), en = useOS((s) => s.settings.lang === 'en'), h24 = useOS((s) => s.settings.h24)
  const [tab, setTab] = useState<'world' | 'alarm' | 'watch' | 'timer'>(props.tab ?? 'world')
  useEffect(() => { if (props.tab) setTab(props.tab) }, [props.nonce])
  return (
    <>
      <Bar className="inset center"><Seg v={tab} on={setTab} items={[['world', t('世界时钟', 'World')], ['alarm', t('闹钟', 'Alarm')], ['watch', t('秒表', 'Stopwatch')], ['timer', t('计时器', 'Timer')]]} /></Bar>
      <div className="ck-body scroll">{tab === 'world' ? <World {...{ t, en, h24 }} /> : tab === 'alarm' ? <Alarms t={t} /> : tab === 'watch' ? <Stopwatch t={t} /> : <TimerView t={t} />}</div>
    </>
  )
}
type T = (z: string, e: string) => string
function World({ t, en, h24 }: { t: T; en: boolean; h24: boolean }) {
  const now = useNow(1000)
  const [list, setList] = useData<string[]>('cities', ['Asia/Bangkok', 'Asia/Shanghai', 'Asia/Yangon', 'Europe/London', 'America/New_York'])
  const base = offset(now, list[0] ?? 'Asia/Bangkok')
  const show = (tz: string) => now.toLocaleTimeString(en ? 'en-US' : 'zh-CN', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: !h24 })
  const name = (tz: string) => { const c = CITY.find((x) => x[0] === tz); return c ? t(c[1], c[2]) : tz.split('/').pop()!.replace(/_/g, ' ') }
  const m = list[0] ?? 'Asia/Bangkok', z = zoned(now, m)
  return (
    <div className="world">
      <section className="w-main"><Face h={z.hour} m={z.minute} s={z.second} size={210} /><div><h2>{name(m)}</h2><b className="num">{now.toLocaleTimeString(en ? 'en-US' : 'zh-CN', { timeZone: m, hour12: !h24 })}</b><p>{now.toLocaleDateString(en ? 'en-US' : 'zh-CN', { timeZone: m, month: 'long', day: 'numeric', weekday: 'long' })}</p></div></section>
      <ul>{list.slice(1).map((tz) => { const q = zoned(now, tz), df = (offset(now, tz) - base) / 60, dd = Date.UTC(q.year, q.month - 1, q.day) - Date.UTC(z.year, z.month - 1, z.day); return <li key={tz}><Face h={q.hour} m={q.minute} s={q.second} size={58} /><div><b>{name(tz)}</b><span>{dd === 0 ? t('今天', 'Today') : dd > 0 ? t('明天', 'Tomorrow') : t('昨天', 'Yesterday')}, {df === 0 ? t('时间相同', 'same time') : `${df > 0 ? '+' : ''}${df} ${t('小时', 'h')}`}</span></div><b className="num big">{show(tz)}</b><button className="x" aria-label={t(`移除${name(tz)}`, `Remove ${name(tz)}`)} onClick={() => setList(list.filter((x) => x !== tz))}><X size={13} /></button><button className="btn sm" onClick={() => setList([tz, ...list.filter((x) => x !== tz)])}>{t('设为主时钟', 'Make main')}</button></li> })}</ul>
      <select aria-label={t('添加城市', 'Add city')} value="" onChange={(e) => e.target.value && setList([...list, e.target.value])}><option value="">{t('＋ 添加城市', '＋ Add city')}</option>{CITY.filter((c) => !list.includes(c[0])).map((c) => <option key={c[0]} value={c[0]}>{t(c[1], c[2])}</option>)}</select>
    </div>
  )
}
function Alarms({ t }: { t: T }) {
  const [list, setList] = useData<Alarm[]>('alarms', [])
  const [ed, setEd] = useState<Alarm | null>(null)
  useEsc(!!ed, () => setEd(null))
  const W = [t('日', 'S'), t('一', 'M'), t('二', 'T'), t('三', 'W'), t('四', 'T'), t('五', 'F'), t('六', 'S')]
  const rep = (d: number[]) => (!d.length ? t('仅一次', 'Once') : d.length === 7 ? t('每天', 'Every day') : d.join() === '1,2,3,4,5' ? t('工作日', 'Weekdays') : t('每周', 'Every ') + d.map((x) => W[x]).join(t('、', ' ')))
  const save = (a: Alarm) => { setList([...list.filter((x) => x.id !== a.id), a].sort((x, y) => x.time.localeCompare(y.time))); setEd(null) }
  const add = () => { const d = new Date(Date.now() + 6e4); setEd({ id: uid(), time: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, label: '', on: true, days: [] }) }
  return (
    <div className="alarms"><div className="row-h"><h2>{t('闹钟', 'Alarms')}</h2><button className="btn pri" onClick={add}><Plus size={14} /> {t('添加闹钟', 'Add Alarm')}</button></div>
      {!list.length && <Empty title={t('还没有闹钟', 'No alarms')} body={t('时间到时会在通知中心提醒并响铃。只要网页开着就会生效。', 'You’ll get a sound and a notification while this page is open.')} />}
      <ul>{list.map((a) => <li key={a.id} className={a.on ? '' : 'off'}><button className="al-m" onClick={() => setEd(a)}><b className="num">{a.time}</b><span>{a.label || t('闹钟', 'Alarm')} · {rep(a.days)}</span></button><Toggle on={a.on} label={a.time} set={(on) => save({ ...a, on })} /><button className="x" aria-label={t('删除闹钟', 'Delete alarm')} onClick={() => setList(list.filter((x) => x.id !== a.id))}><X size={13} /></button></li>)}</ul>
      {ed && <div className="sheet-bg" onPointerDown={(e) => e.target === e.currentTarget && setEd(null)}><form className="sheet glass" onSubmit={(e) => { e.preventDefault(); save({ ...ed, on: true }) }}><h3>{t('编辑闹钟', 'Edit Alarm')}</h3><label><span>{t('时间', 'Time')}</span><input type="time" required value={ed.time} onChange={(e) => setEd({ ...ed, time: e.target.value })} /></label><label><span>{t('标签', 'Label')}</span><input type="text" value={ed.label} placeholder={t('闹钟', 'Alarm')} onChange={(e) => setEd({ ...ed, label: e.target.value })} /></label><div className="days">{W.map((w, i) => <button type="button" key={i} aria-pressed={ed.days.includes(i)} className={ed.days.includes(i) ? 'on' : ''} onClick={() => setEd({ ...ed, days: ed.days.includes(i) ? ed.days.filter((x) => x !== i) : [...ed.days, i].sort() })}>{w}</button>)}</div><div className="sheet-b"><button type="button" className="btn" onClick={() => setEd(null)}>{t('取消', 'Cancel')}</button><button className="btn pri">{t('存储', 'Save')}</button></div></form></div>}
    </div>
  )
}
const ms = (v: number) => { const c = Math.floor(v / 10), h = Math.floor(c / 360000), p = (x: number) => String(x).padStart(2, '0'); return `${h ? h + ':' : ''}${p(Math.floor(c / 6000) % 60)}:${p(Math.floor(c / 100) % 60)}.${p(c % 100)}` }
function useRaf(on: boolean) { const [, f] = useState(0); useEffect(() => { if (!on) return; let r = 0; const k = () => { f((x) => x + 1); r = requestAnimationFrame(k) }; k(); return () => cancelAnimationFrame(r) }, [on]) }
function Stopwatch({ t }: { t: T }) {
  const [w, setW] = useData<Watch>('watch', { start: 0, acc: 0, laps: [] })
  const run = w.start > 0
  useRaf(run)
  const el = w.acc + (run ? Date.now() - w.start : 0), last = w.laps.reduce((a, b) => a + b, 0)
  const mn = Math.min(...w.laps), mx = Math.max(...w.laps)
  return (
    <div className="watch"><output className="num huge">{ms(el)}</output>
      <div className="rbtn"><button onClick={() => (run ? setW({ ...w, laps: [el - last, ...w.laps] }) : setW({ start: 0, acc: 0, laps: [] }))} disabled={!run && !el}>{run ? t('计次', 'Lap') : t('复位', 'Reset')}</button><button className={run ? 'red' : 'green'} onClick={() => setW(run ? { ...w, start: 0, acc: el } : { ...w, start: Date.now() })}>{run ? t('停止', 'Stop') : t('启动', 'Start')}</button></div>
      <ol className="laps num">{(run || w.laps.length > 0) && el > 0 && <li><span>{t('计次', 'Lap')} {w.laps.length + 1}</span><b>{ms(el - last)}</b></li>}{w.laps.map((l, i) => <li key={w.laps.length - i} className={w.laps.length > 1 ? (l === mn ? 'best' : l === mx ? 'worst' : '') : ''}><span>{t('计次', 'Lap')} {w.laps.length - i}</span><b>{ms(l)}</b></li>)}</ol></div>
  )
}
function TimerView({ t }: { t: T }) {
  const [tm, setTm] = useData<Timer>('timer', { end: 0, left: 0, total: 0 })
  const [hms, setHms] = useData<[number, number, number]>('timer-set', [0, 5, 0])
  useNow(200)
  const active = tm.end > 0 || tm.left > 0, left = tm.end ? Math.max(0, tm.end - Date.now()) : tm.left, k = tm.total ? left / tm.total : 0
  const start = (n: number) => n > 0 && setTm({ end: Date.now() + n, left: n, total: n })
  const s = Math.ceil(left / 1000), p = (v: number) => String(v).padStart(2, '0')
  const at = useMemo(() => (tm.end ? new Date(tm.end) : null), [tm.end])
  return (
    <div className="watch">
      {active ? <div className="ring"><svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="92" className="r0" /><circle cx="100" cy="100" r="92" className="r1" strokeDasharray={578} strokeDashoffset={578 * (1 - k)} transform="rotate(-90 100 100)" /></svg><div><output className="num">{Math.floor(s / 3600) > 0 && Math.floor(s / 3600) + ':'}{p(Math.floor(s / 60) % 60)}:{p(s % 60)}</output><small>{at ? t('结束于 ', 'Ends ') + `${p(at.getHours())}:${p(at.getMinutes())}` : t('已暂停', 'Paused')}</small></div></div>
        : <><div className="hms">{hms.map((v, i) => <label key={i}><input type="number" min={0} max={i ? 59 : 23} value={v} onChange={(e) => setHms(hms.map((x, j) => (j === i ? Math.max(0, Math.min(i ? 59 : 23, +e.target.value || 0)) : x)) as [number, number, number])} /><span>{[t('小时', 'hr'), t('分钟', 'min'), t('秒', 'sec')][i]}</span></label>)}</div><div className="chips">{[1, 3, 5, 10, 25, 60].map((n) => <button key={n} className="btn" onClick={() => start(n * 6e4)}>{t(`${n} 分钟`, `${n} min`)}</button>)}</div></>}
      <div className="rbtn"><button disabled={!active} onClick={() => setTm({ end: 0, left: 0, total: 0 })}>{t('取消', 'Cancel')}</button>{active ? (tm.end ? <button className="orange" onClick={() => setTm({ ...tm, end: 0, left })}>{t('暂停', 'Pause')}</button> : <button className="green" onClick={() => setTm({ ...tm, end: Date.now() + tm.left })}>{t('继续', 'Resume')}</button>) : <button className="green" onClick={() => start((hms[0] * 3600 + hms[1] * 60 + hms[2]) * 1000)}>{t('启动', 'Start')}</button>}</div>
    </div>
  )
}
