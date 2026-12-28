import { useEffect, useMemo, useRef, useState } from 'react'
import { Info, OctagonX } from 'lucide-react'
import type { AppProps } from './registry'
import { useCtx, useLayers, useOS } from '../machine/context'
import { useT } from '../os/hooks'
import { useQuality } from '../core/quality'
import { appOf, type AppId } from './registry'
import { fmtBytes, rng } from '../core/util'
import { AppIcon } from './icons'
import { Bar, IconBtn, SearchBox, Seg } from './ui'

const seed = (s: string) => [...s].reduce((a, c) => a * 31 + c.charCodeAt(0), 7)
interface Row { id: string; app?: AppId; name: string; wins: number; cpu: number; mem: number }
/** 实测：浏览器主线程每秒绘制帧数 */
function useFPS() {
  const [h, set] = useState<number[]>([])
  useEffect(() => { let r = 0, n = 0, t0 = performance.now(); const f = (t: number) => { n++; if (t - t0 >= 1000) { const v = Math.round((n * 1000) / (t - t0)); set((l) => [...l, v].slice(-60)); n = 0; t0 = t } r = requestAnimationFrame(f) }; r = requestAnimationFrame(f); return () => cancelAnimationFrame(r) }, [])
  return h
}
function Spark({ d, max, color }: { d: number[]; max: number; color: string }) {
  const W = 300, H = 74, p = d.map((v, i) => `${W - (d.length - 1 - i) * (W / 59)},${H - 2 - Math.min(1, v / max) * (H - 6)}`)
  return <svg className="spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>{[0.25, 0.5, 0.75].map((y) => <line key={y} x1="0" x2={W} y1={H * y} y2={H * y} />)}{p.length > 1 && <><polygon points={`${p[0].split(',')[0]},${H} ${p.join(' ')} ${W},${H}`} fill={color} opacity=".16" /><polyline points={p.join(' ')} fill="none" stroke={color} strokeWidth="1.8" vectorEffect="non-scaling-stroke" /></>}</svg>
}
export function Activity({ props }: AppProps) {
  void props
  const { os } = useCtx(), t = useT(), S = () => os.getState()
  const wins = useOS((s) => s.wins), layers = useLayers((s) => s.open), ql = useQuality()
  const [tab, setTab] = useState<'proc' | 'real'>('proc'), [sel, setSel] = useState<string | null>(null), [q, setQ] = useState(''), [sort, setSort] = useState<{ k: 'name' | 'cpu' | 'mem' | 'wins'; d: 1 | -1 }>({ k: 'cpu', d: -1 })
  const [tk, setTk] = useState(0), [cpu, setCpu] = useState<number[]>([]), [st, setSt] = useState<{ use: number; quota: number } | null>(null)
  const fps = useFPS(), born = useRef(performance.now())
  useEffect(() => { const f = () => { setTk((x) => x + 1); navigator.storage?.estimate?.().then((e) => setSt({ use: e.usage ?? 0, quota: e.quota ?? 0 })).catch(() => {}) }; f(); const i = setInterval(f, 2000); return () => clearInterval(i) }, [])
  const rows = useMemo(() => {
    const m = new Map<AppId, number>(); wins.forEach((w) => m.set(w.app, (m.get(w.app) ?? 0) + 1))
    const mk = (id: string, name: string, w: number, base: number, mem: number, app?: AppId): Row => { const r = rng(seed(id) + tk * 97)(); return { id, app, name, wins: w, cpu: +(base * (0.4 + r)).toFixed(1), mem: mem * (0.97 + r * 0.06) } }
    return [mk('kernel', 'kernel_task', 0, 2.4, 412e6), mk('ws', 'WindowServer', 0, 3 + wins.length * 0.7, 380e6 + wins.length * 24e6), mk('dock', t('程序坞', 'Dock'), 0, 0.5, 62e6), ...[...m].map(([a, n]) => { const d = appOf(a), k = rng(seed(a))(); return mk(a, t(d.zh, d.en), n, 0.6 + k * 5 + n * 0.5, 60e6 + k * 340e6 + n * 30e6, a) })]
  }, [tk, wins, t])
  const total = rows.reduce((a, r) => a + r.cpu, 0), mem = rows.reduce((a, r) => a + r.mem, 0) + 5.2e9
  useEffect(() => { setCpu((l) => [...l, total].slice(-60)) }, [tk])
  const list = rows.filter((r) => r.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => (sort.k === 'name' ? a.name.localeCompare(b.name) : a[sort.k] - b[sort.k]) * sort.d)
  const cur = rows.find((r) => r.id === sel && r.app)
  const quit = async () => { if (!cur) return; const ok = await S().ask({ title: t(`要退出“${cur.name}”吗？`, `Quit “${cur.name}”?`), body: t(`它有 ${cur.wins} 个打开的窗口。`, `It has ${cur.wins} open window(s).`), ok: t('退出', 'Quit'), danger: true, icon: cur.app }); if (ok) { S().quit(cur.app!); setSel(null) } }
  const heap = (performance as any).memory as { usedJSHeapSize: number; jsHeapSizeLimit: number } | undefined, f = fps[fps.length - 1] ?? 0
  const R: [string, string, string][] = [
    [t('画面帧率', 'Frame rate'), f ? `${f} FPS` : '…', t('最近一秒内浏览器实际绘制的帧数', 'Frames painted in the last second')],
    [t('JavaScript 内存', 'JavaScript heap'), heap ? `${fmtBytes(heap.usedJSHeapSize)} / ${fmtBytes(heap.jsHeapSizeLimit)}` : t('此浏览器不提供', 'Not available'), t('仅 Chrome 与 Edge 提供', 'Chrome and Edge only')],
    [t('页面元素', 'DOM elements'), document.getElementsByTagName('*').length.toLocaleString(), t('整个网页，包含所有嵌套层', 'Whole page, all layers')],
    [t('本地存储', 'Local storage'), st ? fmtBytes(st.use) : '…', st ? t(`浏览器允许上限约 ${fmtBytes(st.quota)}`, `Browser limit about ${fmtBytes(st.quota)}`) : ''],
    [t('3D 绘制调用', '3D draw calls'), `${ql.calls}`, t(`最近一次渲染 · ${ql.tris.toLocaleString()} 个三角形 · 画质 ${ql.tier}`, `Last 3D frame · ${ql.tris.toLocaleString()} triangles · ${ql.tier}`)],
    [t('已打开的电脑层数', 'Open layers'), `${layers.length}`, t('铺满后父层 3D 场景会暂停', 'Parent 3D scenes pause while covered')],
    [t('处理器线程', 'Logical processors'), `${navigator.hardwareConcurrency ?? '—'}`, t('真实电脑，由浏览器报告', 'Your real computer, as reported')],
    [t('监视器已运行', 'Monitor uptime'), `${Math.round((performance.now() - born.current) / 1000)} s`, ''],
  ]
  const TH = ({ k, c, r }: { k: typeof sort.k; c: string; r?: boolean }) => <th className={r ? 'r' : ''} onClick={() => setSort((s) => ({ k, d: s.k === k ? (-s.d as 1) : k === 'name' ? 1 : -1 }))}>{c}{sort.k === k && (sort.d > 0 ? ' ▴' : ' ▾')}</th>
  return (
    <>
      <Bar className="inset"><b className="bar-t">{t('活动监视器', 'Activity Monitor')}</b><Seg v={tab} on={setTab} items={[['proc', t('进程（模拟）', 'Processes (simulated)')], ['real', t('实测数据', 'Measured')]]} /><i className="grow" />{tab === 'proc' && <><IconBtn label={t('退出所选软件', 'Quit selected app')} disabled={!cur} onClick={quit}><OctagonX size={16} /></IconBtn><SearchBox v={q} on={setQ} /></>}</Bar>
      {tab === 'proc' ? <><p className="note sim"><Info size={13} />{t('软件列表与窗口数量是真实的；CPU 与内存占用是模拟数值，不代表你的真实电脑。', 'App list and window counts are real. CPU and memory are simulated and don’t reflect your computer.')}</p>
        <div className="f-body scroll"><table className="f-list act"><thead><tr><TH k="name" c={t('名称', 'Name')} /><TH k="cpu" c={t('CPU %（模拟）', 'CPU % (sim)')} r /><TH k="mem" c={t('内存（模拟）', 'Memory (sim)')} r /><TH k="wins" c={t('窗口', 'Windows')} r /></tr></thead><tbody>{list.map((r) => <tr key={r.id} data-proc={r.id} className={sel === r.id ? 'sel' : ''} onClick={() => setSel(r.id)} onDoubleClick={() => r.app && S().activate(r.app)}><td>{r.app ? <AppIcon id={r.app} size={18} /> : <i className="sysi" />}{r.name}</td><td className="r num">{r.cpu.toFixed(1)}</td><td className="r num">{fmtBytes(r.mem)}</td><td className="r num">{r.app ? r.wins : '—'}</td></tr>)}</tbody></table></div>
        <footer className="act-f"><div><small>{t('CPU 负载（模拟）', 'CPU load (sim)')}</small><b className="num">{total.toFixed(1)}%</b><Spark d={cpu} max={60} color="#30a46c" /></div><div><small>{t('内存压力（模拟）', 'Memory (sim)')}</small><b className="num">{fmtBytes(mem)} / 128 GB</b><div className="meter"><i style={{ width: `${(mem / 128e9) * 100}%` }} /></div></div></footer></>
        : <div className="scroll act-r"><p className="note"><Info size={13} />{t('以下数据由浏览器实时测量。', 'These values are measured live by your browser.')}</p><section><div><small>{t('实时帧率', 'Live FPS')}</small><b className="num">{f || '…'}<em> FPS</em></b></div><Spark d={fps} max={Math.max(60, ...fps) * 1.1} color="#0a84ff" /></section><dl>{R.map(([a, b, c]) => <div key={a}><dt>{a}</dt><dd className="num">{b}</dd><span>{c}</span></div>)}</dl></div>}
    </>
  )
}
