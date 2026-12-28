// App Store 扩展软件。
import { useCallback, useEffect, useRef, useState } from 'react'
import { Flag, Pause, Play, Plus, RotateCcw, SkipForward, Undo2, X } from 'lucide-react'
import type { AppProps } from './registry'
import { useCtx, useOS } from '../machine/context'
import { useData, useNow, useT, useWinKeys } from '../os/hooks'
import { audio, systemGain, alarmTone } from '../core/sound'
import { uid } from '../core/util'
import { Bar, IconBtn, Seg } from './ui'

/* ───────── 待办事项 ───────── */
interface Todo { id: string; text: string; done: boolean }
export function Reminders({ win }: AppProps) {
  void win
  const t = useT(), [l, setL] = useData<Todo[]>('todos', []), [v, setV] = useState(''), [f, setF] = useState<'all' | 'open' | 'done'>('all')
  const add = () => { if (v.trim()) { setL([...l, { id: uid(), text: v.trim(), done: false }]); setV('') } }
  const show = l.filter((x) => (f === 'all' ? true : f === 'done' ? x.done : !x.done))
  return (<><Bar className="inset"><b className="bar-t">{t('待办事项', 'Reminders')}</b><i className="grow" /><Seg v={f} on={setF} items={[['all', t('全部', 'All')], ['open', t('未完成', 'Open')], ['done', t('已完成', 'Done')]]} /></Bar>
    <div className="todo"><h1>{l.filter((x) => !x.done).length}<small>{t('项待完成', 'to do')}</small></h1><form onSubmit={(e) => { e.preventDefault(); add() }}><input type="text" value={v} placeholder={t('添加一件事…', 'Add something…')} onChange={(e) => setV(e.target.value)} /><button className="btn pri" aria-label={t('添加', 'Add')}><Plus size={14} /></button></form>
      <ul className="scroll">{show.map((x) => <li key={x.id} className={x.done ? 'done' : ''}><button className="ck" role="checkbox" aria-checked={x.done} aria-label={x.text} onClick={() => setL(l.map((y) => (y.id === x.id ? { ...y, done: !y.done } : y)))} /><input type="text" value={x.text} aria-label={t('编辑事项', 'Edit')} onChange={(e) => setL(l.map((y) => (y.id === x.id ? { ...y, text: e.target.value } : y)))} /><button className="x" aria-label={t('删除', 'Delete')} onClick={() => setL(l.filter((y) => y.id !== x.id))}><X size={13} /></button></li>)}{!show.length && <p className="none">{t('清单是空的', 'Nothing here')}</p>}</ul>{l.some((x) => x.done) && <button className="btn" onClick={() => setL(l.filter((x) => !x.done))}>{t('清除已完成', 'Clear completed')}</button>}</div></>)
}
/* ───────── 番茄钟 ───────── */
export function Pomodoro() {
  const t = useT(), { os } = useCtx()
  const [c, setC] = useData('pomo', { work: 25, rest: 5, n: 0, day: '' })
  const [mode, setMode] = useState<'work' | 'rest'>('work'), [end, setEnd] = useState(0), [left, setLeft] = useState(c.work * 60000)
  useNow(250)
  const today = new Date().toDateString(), n = c.day === today ? c.n : 0, total = (mode === 'work' ? c.work : c.rest) * 60000, now = end ? Math.max(0, end - Date.now()) : left
  const sw = (m: 'work' | 'rest', run = false) => { const ms = (m === 'work' ? c.work : c.rest) * 60000; setMode(m); setLeft(ms); setEnd(run ? Date.now() + ms : 0) }
  useEffect(() => { if (end && Date.now() >= end) { alarmTone(); if (mode === 'work') setC({ ...c, n: n + 1, day: today }); os.getState().notify('pomodoro', mode === 'work' ? t('专注完成', 'Focus done') : t('休息结束', 'Break over'), mode === 'work' ? t(`休息 ${c.rest} 分钟吧。`, `Take ${c.rest} minutes.`) : t('准备开始下一轮。', 'Ready for the next round.')); sw(mode === 'work' ? 'rest' : 'work', true) } })
  const s = Math.ceil(now / 1000)
  return (<><Bar className="inset center"><Seg v={mode} on={(m) => sw(m)} items={[['work', t('专注', 'Focus')], ['rest', t('休息', 'Break')]]} /></Bar>
    <div className={`pomo ${mode}`}><div className="ring"><svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="92" className="r0" /><circle cx="100" cy="100" r="92" className="r1" strokeDasharray={578} strokeDashoffset={578 * (1 - now / total)} transform="rotate(-90 100 100)" /></svg><div><output className="num">{String(Math.floor(s / 60)).padStart(2, '0')}:{String(s % 60).padStart(2, '0')}</output><small>{t(`今天完成 ${n} 个`, `${n} done today`)}</small></div></div>
      <div className="row"><IconBtn label={t('重来', 'Restart')} onClick={() => sw(mode)}><RotateCcw size={17} /></IconBtn><button className="btn pri lg" onClick={() => (end ? (setLeft(now), setEnd(0)) : setEnd(Date.now() + left))}>{end ? <><Pause size={15} /> {t('暂停', 'Pause')}</> : <><Play size={15} /> {t('开始', 'Start')}</>}</button><IconBtn label={t('跳过', 'Skip')} onClick={() => sw(mode === 'work' ? 'rest' : 'work', !!end)}><SkipForward size={17} /></IconBtn></div>
      <div className="row num">{(['work', 'rest'] as const).map((k) => <label key={k}>{k === 'work' ? t('专注', 'Focus') : t('休息', 'Break')} <input type="number" min={1} max={90} value={c[k]} disabled={!!end} onChange={(e) => { const v = Math.max(1, Math.min(90, +e.target.value || 1)); setC({ ...c, [k]: v }); if (k === mode) setLeft(v * 60000) }} /> {t('分', 'min')}</label>)}</div></div></>)
}
/* ───────── 天气 ───────── */
interface City { name: string; lat: number; lon: number }
const W: [number[], string, string, string][] = [[[0], '晴', 'Clear', '☀️'], [[1, 2], '多云', 'Partly cloudy', '⛅'], [[3], '阴', 'Overcast', '☁️'], [[45, 48], '雾', 'Fog', '🌫️'], [[51, 53, 55, 56, 57], '毛毛雨', 'Drizzle', '🌦️'], [[61, 63, 65, 66, 67, 80, 81, 82], '雨', 'Rain', '🌧️'], [[71, 73, 75, 77, 85, 86], '雪', 'Snow', '🌨️'], [[95, 96, 99], '雷雨', 'Thunderstorm', '⛈️']]
const wx = (c: number) => W.find((x) => x[0].includes(c)) ?? W[1]
export function Weather() {
  const t = useT(), { os } = useCtx(), wifi = useOS((s) => s.settings.wifi), en = useOS((s) => s.settings.lang === 'en')
  const [city, setCity] = useData<City>('wx-city', { name: '曼谷', lat: 13.7525, lon: 100.4942 }), [d, setD] = useState<any>(null), [err, setErr] = useState(''), [q, setQ] = useState(''), [res, setRes] = useState<any[] | null>(null)
  const load = useCallback(() => { setErr(''); setD(null); if (!wifi) { setErr('off'); return } fetch(`https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day&hourly=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=7`).then((r) => { if (!r.ok) throw 0; return r.json() }).then(setD).catch(() => setErr('net')) }, [city, wifi])
  useEffect(() => { load(); const i = setInterval(load, 9e5); return () => clearInterval(i) }, [load])
  const find = async () => { if (!q.trim()) return; try { const r = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=6&language=${en ? 'en' : 'zh'}&name=${encodeURIComponent(q.trim())}`)).json(); setRes(r.results ?? []) } catch { setRes([]) } }
  const c = d?.current, w = c && wx(c.weather_code), lo = d ? Math.min(...d.daily.temperature_2m_min) : 0, hi = d ? Math.max(...d.daily.temperature_2m_max) : 1, h0 = d ? Math.max(0, d.hourly.time.findIndex((x: string) => x >= c.time.slice(0, 13))) : 0
  return (<div className={`wx ${c ? (c.is_day ? (c.weather_code < 3 ? 'day' : 'grey') : 'wx-night') : 'day'}`}><Bar className="inset clear"><i className="grow" /><form className="sbox" data-nodrag onSubmit={(e) => { e.preventDefault(); find() }}><input type="text" value={q} placeholder={t('搜索城市后按回车', 'Search city, press Enter')} onChange={(e) => { setQ(e.target.value); setRes(null) }} /></form>{res && <div className="sugg glass">{res.map((r) => <button key={r.id} onClick={() => { setCity({ name: r.name, lat: r.latitude, lon: r.longitude }); setRes(null); setQ('') }}><b>{r.name}</b><em>{[r.admin1, r.country].filter(Boolean).join(', ')}</em></button>)}{!res.length && <p className="none">{t('没有找到城市', 'No city found')}</p>}</div>}</Bar>
    <div className="scroll wx-b">{err ? <div className="empty"><h3>{err === 'off' ? t('Wi-Fi 已关闭', 'Wi-Fi is off') : t('无法获取天气', 'Weather unavailable')}</h3><button className="btn" onClick={() => (err === 'off' ? os.getState().open('settings', { tab: 'network' }) : load())}>{err === 'off' ? t('网络设置', 'Settings') : t('重试', 'Retry')}</button></div> : !d ? <div className="empty"><i className="spinner big" /></div> : <>
      <header><h2>{city.name === '曼谷' ? t('曼谷', 'Bangkok') : city.name}</h2><b className="num">{Math.round(c.temperature_2m)}°</b><p>{w![3]} {t(w![1], w![2])} · {t('体感', 'Feels')} {Math.round(c.apparent_temperature)}°</p></header>
      <section className="hrs">{d.hourly.time.slice(h0, h0 + 24).map((x: string, i: number) => <div key={x}><small>{i ? x.slice(11, 13) : t('现在', 'Now')}</small><span>{wx(d.hourly.weather_code[h0 + i])[3]}</span><b className="num">{Math.round(d.hourly.temperature_2m[h0 + i])}°</b></div>)}</section>
      <section className="dys">{d.daily.time.map((x: string, i: number) => { const a = d.daily.temperature_2m_min[i], b = d.daily.temperature_2m_max[i]; return <div key={x}><b>{i ? new Date(x + 'T00:00').toLocaleDateString(en ? 'en-US' : 'zh-CN', { weekday: 'short' }) : t('今天', 'Today')}</b><span>{wx(d.daily.weather_code[i])[3]}<small>{d.daily.precipitation_probability_max[i] ?? 0}%</small></span><em className="num">{Math.round(a)}°</em><i><u style={{ left: `${((a - lo) / (hi - lo || 1)) * 100}%`, right: `${((hi - b) / (hi - lo || 1)) * 100}%` }} /></i><em className="num">{Math.round(b)}°</em></div> })}</section>
      <section className="two"><div><small>{t('湿度', 'Humidity')}</small><b className="num">{c.relative_humidity_2m}%</b></div><div><small>{t('风速', 'Wind')}</small><b className="num">{Math.round(c.wind_speed_10m)} km/h</b></div></section><p className="fine">{t('数据来自 Open-Meteo', 'Data by Open-Meteo')}</p></>}</div></div>)
}
/* ───────── 2048 ───────── */
type Grid = number[]
export function slide(g: Grid, dir: 0 | 1 | 2 | 3): { g: Grid; add: number; moved: boolean } {
  const r = Array(16).fill(0); let add = 0
  for (let k = 0; k < 4; k++) {
    const ix = Array.from({ length: 4 }, (_, j) => (dir === 0 ? k * 4 + j : dir === 1 ? k * 4 + 3 - j : dir === 2 ? j * 4 + k : (3 - j) * 4 + k)), v = ix.map((i) => g[i]).filter(Boolean), o: number[] = []
    for (let i = 0; i < v.length; i++) if (v[i] === v[i + 1]) { o.push(v[i] * 2); add += v[i] * 2; i++ } else o.push(v[i])
    o.forEach((x, i) => { r[ix[i]] = x })
  }
  return { g: r, add, moved: r.some((x, i) => x !== g[i]) }
}
const spawn = (g: Grid) => { const e = g.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0); if (!e.length) return g; const n = [...g]; n[e[Math.floor(Math.random() * e.length)]] = Math.random() < 0.9 ? 2 : 4; return n }
const newG = () => spawn(spawn(Array(16).fill(0)))
export function Game2048({ win }: AppProps) {
  const t = useT(), [s, setS] = useData('g2048', { g: [] as Grid, score: 0, best: 0 }), prev = useRef<{ g: Grid; score: number } | null>(null), pd = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => { if (!s.g.length) setS({ ...s, g: newG() }) }, [])
  const g = s.g.length ? s.g : Array(16).fill(0), over = g.every(Boolean) && ([0, 1, 2, 3] as const).every((d) => !slide(g, d).moved)
  const mv = (d: 0 | 1 | 2 | 3) => { const r = slide(g, d); if (!r.moved) return; prev.current = { g, score: s.score }; const score = s.score + r.add; setS({ g: spawn(r.g), score, best: Math.max(score, s.best) }) }
  const fresh = () => { prev.current = null; setS({ g: newG(), score: 0, best: s.best }) }
  useWinKeys(win, (e) => { const k = ({ ArrowLeft: 0, ArrowRight: 1, ArrowUp: 2, ArrowDown: 3, KeyA: 0, KeyD: 1, KeyW: 2, KeyS: 3 } as Record<string, 0 | 1 | 2 | 3>)[e.code]; if (k !== undefined && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); mv(k) } })
  return (<div className="g2"><Bar className="inset clear"><i className="grow" /><IconBtn label={t('撤销', 'Undo')} disabled={!prev.current} onClick={() => { if (prev.current) { setS({ ...s, ...prev.current }); prev.current = null } }}><Undo2 size={15} /></IconBtn><button className="btn" onClick={fresh}>{t('新游戏', 'New Game')}</button></Bar><header><h1>2048</h1><div><small>{t('分数', 'Score')}</small><b className="num">{s.score}</b></div><div><small>{t('最佳', 'Best')}</small><b className="num">{s.best}</b></div></header>
    <div className="g2-b" onPointerDown={(e) => { pd.current = { x: e.clientX, y: e.clientY } }} onPointerUp={(e) => { const p = pd.current; pd.current = null; if (!p) return; const x = e.clientX - p.x, y = e.clientY - p.y; if (Math.max(Math.abs(x), Math.abs(y)) > 24) mv(Math.abs(x) > Math.abs(y) ? (x < 0 ? 0 : 1) : y < 0 ? 2 : 3) }}>{g.map((v, i) => <div key={i + '-' + v} className={`c c${Math.min(v, 4096)}`}>{v || ''}</div>)}{over && <div className="over"><h2>{t('没有可移动的方块了', 'No more moves')}</h2><button className="btn pri" onClick={fresh}>{t('再来一局', 'Play Again')}</button></div>}</div><p>{t('用方向键或滑动合并相同的数字', 'Arrow keys or swipe to merge')}</p></div>)
}
/* ───────── 扫雷 ───────── */
const LV = { easy: [9, 9, 10], mid: [12, 12, 24], hard: [16, 14, 40] } as const
export function Mines({ win }: AppProps) {
  const t = useT(), { os } = useCtx(), [lv, setLv] = useState<keyof typeof LV>('easy'), [best, setBest] = useData<Record<string, number>>('mines-best', {})
  const [w, h, n] = LV[lv], N = w * h, fresh = () => ({ mine: null as boolean[] | null, open: Array(N).fill(false) as boolean[], flag: Array(N).fill(false) as boolean[], st: 'play' as 'play' | 'win' | 'lose', t0: 0, t1: 0 })
  const [g, setG] = useState(fresh)
  const now = useNow(500)
  useEffect(() => { setG(fresh()); os.getState().patch(win, { w: w * 32 + 60, h: h * 32 + 176 }) }, [lv])
  const nb = (i: number) => { const x = i % w, y = (i / w) | 0, r: number[] = []; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) if ((a || b) && x + a >= 0 && x + a < w && y + b >= 0 && y + b < h) r.push((y + b) * w + x + a); return r }
  const cnt = (i: number) => nb(i).filter((j) => g.mine?.[j]).length
  const dig = (i: number) => {
    if (g.st !== 'play' || g.flag[i]) return
    let mine = g.mine, t0 = g.t0
    if (!mine) { const safe = new Set([i, ...nb(i)]), p = Array.from({ length: N }, (_, k) => k).filter((k) => !safe.has(k)); for (let k = p.length - 1; k > 0; k--) { const r = Math.floor(Math.random() * (k + 1)); [p[k], p[r]] = [p[r], p[k]] } mine = Array(N).fill(false); p.slice(0, n).forEach((k) => { mine![k] = true }); t0 = Date.now() }
    const open = [...g.open], c = (k: number) => nb(k).filter((j) => mine![j]).length
    const q = open[i] ? (nb(i).filter((k) => g.flag[k]).length === c(i) ? nb(i).filter((k) => !g.flag[k] && !open[k]) : []) : [i]
    let st: 'play' | 'win' | 'lose' = 'play'
    while (q.length) { const k = q.pop()!; if (open[k]) continue; open[k] = true; if (mine[k]) { st = 'lose'; continue } if (!c(k)) q.push(...nb(k).filter((j) => !open[j] && !g.flag[j])) }
    if (st !== 'lose' && open.every((o, k) => o || mine![k])) st = 'win'
    const t1 = st === 'play' ? 0 : Date.now()
    if (st === 'win') { const s = Math.round((t1 - t0) / 1000); if (!best[lv] || s < best[lv]) setBest({ ...best, [lv]: s }) }
    setG({ ...g, mine, open, st, t0, t1 })
  }
  const flag = (i: number) => { if (g.st === 'play' && !g.open[i]) setG({ ...g, flag: g.flag.map((f, k) => (k === i ? !f : f)) }) }
  const sec = g.t0 ? Math.max(0, Math.round(((g.t1 || now.getTime()) - g.t0) / 1000)) : 0
  return (<><Bar className="inset"><i className="grow" /><Seg v={lv} on={setLv} items={[['easy', t('初级', 'Easy')], ['mid', t('中级', 'Medium')], ['hard', t('高级', 'Hard')]]} /></Bar><div className="mn scroll"><header className="num"><b><Flag size={13} /> {n - g.flag.filter(Boolean).length}</b><button className="btn" onClick={() => setG(fresh())}>{g.st === 'win' ? t('胜利！再来一局', 'You won! Again') : g.st === 'lose' ? t('踩雷了，重来', 'Boom! Retry') : t('重新开始', 'Restart')}</button><b>{sec}s{best[lv] ? <small> / {best[lv]}s</small> : ''}</b></header>
    <div className="mn-g" style={{ gridTemplateColumns: `repeat(${w},30px)` }}>{g.open.map((o, i) => { const m = g.mine?.[i], c = o && !m ? cnt(i) : 0, sh = g.st === 'lose' && m; return <button key={i} aria-label={`${(i % w) + 1},${((i / w) | 0) + 1}`} className={`${o ? 'o' : ''} ${o && m ? 'b' : ''} n${c}`} onClick={() => dig(i)} onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); flag(i) }}>{o || sh ? (m ? '✹' : c || '') : g.flag[i] ? <Flag size={13} fill="currentColor" /> : ''}</button> })}</div><p>{t('左键翻开，右键插旗', 'Click to reveal, right-click to flag')}</p></div></>)
}
/* ───────── 钢琴 ───────── */
const KEYS = 'KeyZ KeyS KeyX KeyD KeyC KeyV KeyG KeyB KeyH KeyN KeyJ KeyM KeyQ Digit2 KeyW Digit3 KeyE KeyR Digit5 KeyT Digit6 KeyY Digit7 KeyU KeyI'.split(' '), BL = [1, 3, 6, 8, 10], NAME = ['C', '', 'D', '', 'E', 'F', '', 'G', '', 'A', '', 'B']
export function Piano({ win }: AppProps) {
  const t = useT(), { rig } = useCtx(), [snd, setSnd] = useData<string>('piano', 'piano'), [oct, setOct] = useState(4), [on, setOn] = useState<number[]>([])
  const play = useCallback((n: number) => {
    const c = audio(), f = 440 * 2 ** ((oct * 12 + 12 + n - 69) / 12), g = c.createGain(), T = c.currentTime, len = snd === 'pad' ? 2.4 : snd === 'organ' ? 0.9 : 1.6, v = 0.26 * systemGain()
    const H: [number, number, OscillatorType][] = snd === 'piano' ? [[1, 1, 'triangle'], [2, 0.32, 'sine'], [3, 0.12, 'sine'], [4.02, 0.06, 'sine']] : snd === 'organ' ? [[1, 0.6, 'sine'], [2, 0.5, 'sine'], [4, 0.3, 'sine'], [0.5, 0.4, 'sine']] : snd === 'bell' ? [[1, 0.8, 'sine'], [2.76, 0.4, 'sine'], [5.4, 0.18, 'sine']] : [[1, 0.4, 'sawtooth'], [1.006, 0.4, 'sawtooth'], [0.5, 0.3, 'sine']]
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = snd === 'pad' ? 1100 : 7000
    g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(v, T + (snd === 'pad' ? 0.25 : 0.006)); if (snd === 'organ') g.gain.setValueAtTime(v, T + len * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, T + len); lp.connect(g).connect(c.destination)
    for (const [m, a, ty] of H) { const o = c.createOscillator(), q = c.createGain(); o.type = ty; o.frequency.value = f * m; q.gain.value = a; o.connect(q).connect(lp); o.start(T); o.stop(T + len + 0.05) }
    setOn((l) => [...l, n]); setTimeout(() => setOn((l) => { const i = l.indexOf(n); return i < 0 ? l : [...l.slice(0, i), ...l.slice(i + 1)] }), 170)
  }, [oct, snd])
  useWinKeys(win, (e) => { if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return; const i = KEYS.indexOf(e.code); if (i >= 0) { e.preventDefault(); play(i) } })
  useEffect(() => { rig.osEl?.querySelector<HTMLElement>(`[data-win="${win}"]`)?.focus({ preventScroll: true }) }, [])
  const whites = KEYS.map((_, i) => i).filter((i) => !BL.includes(i % 12)), ww = 100 / whites.length
  const lab = (i: number) => KEYS[i].replace(/Key|Digit/, '')
  return (<><Bar className="inset"><b className="bar-t">{t('钢琴', 'Piano')}</b><i className="grow" /><Seg v={snd} on={setSnd} items={[['piano', t('钢琴', 'Piano')], ['organ', t('风琴', 'Organ')], ['bell', t('钟琴', 'Bell')], ['pad', t('合成', 'Pad')]]} /><select data-nodrag aria-label={t('八度', 'Octave')} value={oct} onChange={(e) => setOct(+e.target.value)}>{[2, 3, 4, 5].map((o) => <option key={o} value={o}>C{o}</option>)}</select></Bar>
    <div className="pno">{whites.map((i, k) => <button key={i} aria-label={NAME[i % 12] + (oct + ((i / 12) | 0))} className={`w ${on.includes(i) ? 'on' : ''}`} style={{ left: `${k * ww}%`, width: `${ww}%` }} onPointerDown={() => play(i)}><span>{NAME[i % 12]}</span><kbd>{lab(i)}</kbd></button>)}{KEYS.map((_, i) => i).filter((i) => BL.includes(i % 12)).map((i) => { const k = whites.filter((x) => x < i).length; return <button key={i} aria-label={`${NAME[(i % 12) - 1]}♯`} className={`k ${on.includes(i) ? 'on' : ''}`} style={{ left: `${k * ww - ww * 0.31}%`, width: `${ww * 0.62}%` }} onPointerDown={() => play(i)}><kbd>{lab(i)}</kbd></button> })}</div></>)
}
