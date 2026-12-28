import { useEffect, useMemo, useRef, useState } from 'react'
import { Import, ListMusic, Music as Note, Pause, Play, Plus, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume2 } from 'lucide-react'
import type { AppProps } from './registry'
import { useCtx, useOS } from '../machine/context'
import { useData, useLocal, useMenus, useNodeURL, useT, useWinKeys } from '../os/hooks'
import * as fs from '../os/vfs'
import type { FNode } from '../os/vfs'
import { TRACKS, trackBlob } from '../os/tracks'
import { coverOf } from '../os/wallpapers'
import { audio } from '../core/sound'
import { fmtTime, pickFiles, rng, uid } from '../core/util'
import { Bar, Empty, IconBtn, SearchBox, Side, SideItem } from './ui'
import type { MenuItem } from '../os/store'

interface PL { id: string; name: string; ids: string[] }
const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7)
const trackOf = (n: FNode) => (n.gen?.startsWith('track:') ? +n.gen.slice(6) : -1)
/** 示例曲目使用绘制的封面，导入的歌曲用低饱和度渐变 */
export function Cover({ n, size, radius = 8 }: { n: FNode; size: number | string; radius?: number }) {
  const k = trackOf(n), src = k >= 0 ? coverOf(k) : ''
  const bg = useMemo(() => { const h = rng(hash(n.name))() * 360; return `linear-gradient(150deg,hsl(${h} 22% 58%),hsl(${(h + 40) % 360} 26% 24%))` }, [n.name])
  return <span className="cover" style={{ width: size, height: size, background: k >= 0 ? '#1b1c22' : bg, borderRadius: radius }}>{src ? <img src={src} alt="" draggable={false} /> : <Note />}</span>
}
export function Music({ win, props }: AppProps) {
  const { os, rig } = useCtx(), t = useT(), local = useLocal(), S = () => os.getState()
  const nodes = useOS((s) => s.nodes), sysVol = useOS((s) => (s.settings.muted ? 0 : s.settings.volume))
  const [pls, setPls] = useData<PL[]>('playlists', [])
  const [conf, setConf] = useData<{ vol: number; loop: 'all' | 'one' | 'off'; shuffle: boolean }>('music-conf', { vol: 0.9, loop: 'all', shuffle: false })
  const [view, setView] = useState('all'), [q, setQ] = useState('')
  const [cur, setCur] = useState<string | null>(props.node ?? null)
  const [play, setPlay] = useState(!!props.node)
  const [pos, setPos] = useState(0), [dur, setDur] = useState(0), [err, setErr] = useState('')
  const el = useRef<HTMLAudioElement>(null), viz = useRef<HTMLCanvasElement>(null), an = useRef<AnalyserNode | null>(null)
  const all = useMemo(() => fs.sorted(Object.values(nodes).filter((n) => n.type === 'file' && fs.kindOf(n) === 'audio' && !fs.inTrash(nodes, n.id))), [nodes])
  const pl = pls.find((p) => p.id === view)
  const list = (pl ? pl.ids.map((i) => all.find((n) => n.id === i)).filter(Boolean) as FNode[] : all).filter((n) => !q || n.name.toLowerCase().includes(q.toLowerCase()))
  const node = cur ? nodes[cur] : undefined, url = useNodeURL(node, true)
  const nm = (n: FNode) => n.name.replace(/\.[^.]+$/, ''), by = (n: FNode) => (n.gen?.startsWith('track:') ? TRACKS[+n.gen.slice(6)]?.artist ?? '' : t('本地导入', 'Imported'))
  useEffect(() => { if (props.node && props.nonce) { setCur(props.node); setPlay(true) } }, [props.nonce])
  useEffect(() => { const a = el.current!; a.volume = Math.max(0, Math.min(1, conf.vol * sysVol)) }, [conf.vol, sysVol])
  useEffect(() => { const a = el.current!; if (!url) return; setErr(''); if (play) start(); else a.pause() }, [url, play])
  const start = () => {
    const a = el.current!
    if (!an.current) try { const c = audio(), s = c.createMediaElementSource(a), n = c.createAnalyser(); n.fftSize = 128; n.smoothingTimeConstant = 0.82; s.connect(n); n.connect(c.destination); an.current = n } catch { /* 无分析器时仅播放 */ }
    audio(); a.play().catch((e) => { if (e.name !== 'AbortError') { setPlay(false); setErr(e.name === 'NotAllowedError' ? t('点按播放键开始播放', 'Press play to start') : t('无法播放此文件', 'Can’t play this file')) } })
  }
  const pick = (id: string) => { if (id === cur) { el.current!.currentTime = 0; setPlay(true); if (play) start() } else { el.current!.pause(); setCur(id); setPos(0); setPlay(true) } }
  const step = (d: number, auto = false) => {
    const L = list.length ? list : all; if (!L.length) return
    if (d < 0 && el.current!.currentTime > 3) { el.current!.currentTime = 0; return }
    const i = L.findIndex((n) => n.id === cur)
    if (auto && conf.loop === 'off' && !conf.shuffle && i === L.length - 1) { setPlay(false); return }
    let k = (i + d + L.length) % L.length
    if (conf.shuffle && L.length > 1) do k = Math.floor(Math.random() * L.length); while (k === i)
    pick(L[k].id)
  }
  useEffect(() => { const n = node ?? all[0]; if (n?.gen?.startsWith('track:')) trackBlob(+n.gen.slice(6)).catch(() => {}) }, [])
  const toggle = () => { if (!cur) { if (list[0]) pick(list[0].id) } else setPlay(!play) }
  const live = useRef({ step, toggle }); live.current = { step, toggle }
  useEffect(() => { const h = (e: Event) => { const d = (e as CustomEvent).detail; d === 'toggle' ? live.current.toggle() : live.current.step(d === 'next' ? 1 : -1) }; const o = rig.osEl!; o.addEventListener('macverse-media', h); return () => o.removeEventListener('macverse-media', h) }, [])
  useEffect(() => {
    if (!play) return
    let r = 0; const buf = new Uint8Array(64)
    const f = () => { r = requestAnimationFrame(f); const c = viz.current, a = an.current; if (!c || !a || !c.offsetParent) return; a.getByteFrequencyData(buf); const g = c.getContext('2d')!, w = c.width, h = c.height; g.clearRect(0, 0, w, h); const n = 40, bw = w / n; for (let i = 0; i < n; i++) { const v = (buf[1 + i] / 255) ** 1.4 * h; g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.roundRect(i * bw + bw * 0.2, h - Math.max(2, v), bw * 0.6, Math.max(2, v), 2); g.fill() } }
    f(); return () => cancelAnimationFrame(r)
  }, [play])
  useWinKeys(win, (e) => { if ((e.target as HTMLElement).closest('input,button')) return; if (e.key === ' ') { e.preventDefault(); toggle() } if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1) })
  const imp = async () => { for (const f of await pickFiles('audio/*')) { const n = await S().importFile(f, 'music'); if (n && pl) setPls((l) => l.map((x) => (x.id === pl.id ? { ...x, ids: [...x.ids, n.id] } : x))) } }
  const mk = async (first?: string) => { const n = await S().ask({ title: t('新建播放列表', 'New Playlist'), input: t('我的播放列表', 'My Playlist'), ok: t('创建', 'Create') }); if (typeof n === 'string' && n.trim()) { const p = { id: uid(), name: n.trim(), ids: first ? [first] : [] }; setPls((l) => [...l, p]); setView(p.id) } }
  const items = (n: FNode): MenuItem[] => [{ label: t('播放', 'Play'), on: () => pick(n.id) }, { label: t('加入播放列表', 'Add to Playlist'), sub: [...pls.map((p) => ({ label: p.name, checked: p.ids.includes(n.id), on: () => setPls((l) => l.map((x) => (x.id === p.id ? { ...x, ids: x.ids.includes(n.id) ? x.ids.filter((y) => y !== n.id) : [...x.ids, n.id] } : x))) })), { label: t('新建播放列表…', 'New Playlist…'), on: () => { mk(n.id) } }] }, { sep: true }, { label: pl ? t('从播放列表移除', 'Remove from Playlist') : t('移到废纸篓', 'Move to Trash'), danger: true, on: () => { if (pl) setPls((l) => l.map((x) => (x.id === pl.id ? { ...x, ids: x.ids.filter((y) => y !== n.id) } : x))); else { if (n.id === cur) { setPlay(false); setCur(null) } S().fsDo((k) => os.setState({ nodes: fs.trash(k, [n.id]) })) } } }]
  useMenus(win, [{ label: 'file', items: () => [{ label: t('导入音乐…', 'Import…'), on: imp }, { label: t('新建播放列表…', 'New Playlist…'), on: () => { mk() } }, { sep: true }] }, { label: t('控制', 'Controls'), items: () => [{ label: play ? t('暂停', 'Pause') : t('播放', 'Play'), on: toggle }, { label: t('下一首', 'Next'), on: () => step(1) }, { label: t('上一首', 'Previous'), on: () => step(-1) }] }])
  const LOOP = { all: 'one', one: 'off', off: 'all' } as const
  return (
    <div className="split">
      <Side><h6>{t('资料库', 'Library')}</h6><SideItem on={view === 'all'} icon={<Note size={15} />} count={all.length} onClick={() => setView('all')}>{t('所有歌曲', 'Songs')}</SideItem><h6>{t('播放列表', 'Playlists')}</h6>{pls.map((p) => <SideItem key={p.id} on={view === p.id} icon={<ListMusic size={15} />} onClick={() => setView(p.id)} onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); os.setState({ menu: { ...local(e.clientX, e.clientY), items: [{ label: t('重新命名', 'Rename'), on: async () => { const n = await S().ask({ title: t('播放列表名称', 'Playlist Name'), input: p.name }); if (typeof n === 'string' && n.trim()) setPls((l) => l.map((x) => (x.id === p.id ? { ...x, name: n.trim() } : x))) } }, { label: t('删除播放列表', 'Delete Playlist'), danger: true, on: () => { setPls((l) => l.filter((x) => x.id !== p.id)); setView('all') } }] } }) }}>{p.name}</SideItem>)}<SideItem icon={<Plus size={15} />} onClick={() => { mk() }}>{t('新建播放列表', 'New Playlist')}</SideItem></Side>
      <div className="main">
        <Bar><b className="bar-t">{pl?.name ?? t('所有歌曲', 'Songs')}</b><i className="grow" /><SearchBox v={q} on={setQ} /><button className="btn" onClick={imp}><Import size={14} /> {t('导入', 'Import')}</button></Bar>
        {!node && view === 'all' && !q && all.some((n) => trackOf(n) >= 0) && <section className="mu-al">{all.filter((n) => trackOf(n) >= 0).slice(0, 3).map((n) => <button key={n.id} aria-label={t(`播放专辑 ${nm(n)}`, `Play album ${nm(n)}`)} onClick={() => pick(n.id)}><Cover n={n} size="100%" radius={10} /><i><Play size={16} fill="currentColor" /></i><b>{nm(n)}</b><small>{by(n)}</small></button>)}</section>}
        {node && <section className="mu-now"><i className="bg"><Cover n={node} size="100%" radius={0} /></i><Cover n={node} size={132} radius={10} /><div><small>{play ? t('正在播放', 'Now Playing') : t('已暂停', 'Paused')}</small><h2>{nm(node)}</h2><p>{err || by(node)}</p><canvas ref={viz} width={440} height={64} /></div></section>}
        <div className="scroll mu-l">{list.length ? <table className="f-list"><tbody>{list.map((n, i) => <tr key={n.id} data-node={n.name} className={n.id === cur ? 'cur' : ''} onDoubleClick={() => pick(n.id)} onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); os.setState({ menu: { ...local(e.clientX, e.clientY), items: items(n) } }) }}><td className="num ix"><button aria-label={t(`播放${nm(n)}`, `Play ${nm(n)}`)} onClick={() => (n.id === cur ? setPlay(!play) : pick(n.id))}>{n.id === cur && play ? <Pause size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" />}</button><span>{n.id === cur && play ? <i className="eq"><b /><b /><b /></i> : i + 1}</span></td><td><Cover n={n} size={36} radius={5} /><b>{nm(n)}</b></td><td>{by(n)}</td></tr>)}</tbody></table> : <Empty icon={<ListMusic size={40} strokeWidth={1.200} />} title={t('没有歌曲', 'No songs')} body={pl ? t('在歌曲上点按右键，选择“加入播放列表”。', 'Right-click a song to add it.') : undefined}><button className="btn pri" onClick={imp}>{t('导入音乐', 'Import Music')}</button></Empty>}</div>
        <footer className="mu-c"><div className="b"><IconBtn label={t('随机播放', 'Shuffle')} on={conf.shuffle} onClick={() => setConf({ ...conf, shuffle: !conf.shuffle })}><Shuffle size={14} /></IconBtn><IconBtn label={t('上一首', 'Previous')} onClick={() => step(-1)}><SkipBack size={17} fill="currentColor" /></IconBtn><button className="pp" aria-label={play ? t('暂停', 'Pause') : t('播放', 'Play')} onClick={toggle}>{play ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}</button><IconBtn label={t('下一首', 'Next')} onClick={() => step(1)}><SkipForward size={17} fill="currentColor" /></IconBtn><IconBtn label={t({ all: '列表循环', one: '单曲循环', off: '不循环' }[conf.loop], { all: 'Repeat all', one: 'Repeat one', off: 'No repeat' }[conf.loop])} on={conf.loop !== 'off'} onClick={() => setConf({ ...conf, loop: LOOP[conf.loop] })}>{conf.loop === 'one' ? <Repeat1 size={14} /> : <Repeat size={14} />}</IconBtn></div>
          <span className="num">{fmtTime(pos)}</span><input type="range" className="seek" aria-label={t('播放进度', 'Seek')} min={0} max={dur || 1} step={0.1} value={Math.min(pos, dur || 1)} disabled={!node} onChange={(e) => { el.current!.currentTime = +e.target.value; setPos(+e.target.value) }} style={{ ['--p' as any]: `${dur ? (pos / dur) * 100 : 0}%` }} /><span className="num">{fmtTime(dur)}</span><Volume2 size={15} /><input type="range" className="vol" aria-label={t('音量', 'Volume')} min={0} max={1} step={0.01} value={conf.vol} onChange={(e) => setConf({ ...conf, vol: +e.target.value })} style={{ ['--p' as any]: `${conf.vol * 100}%` }} /></footer>
        <audio ref={el} src={url ?? undefined} loop={conf.loop === 'one'} onTimeUpdate={(e) => !e.currentTarget.paused && setPos(e.currentTarget.currentTime)} onLoadedMetadata={(e) => setDur(isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)} onEnded={() => step(1, true)} onError={() => url && setErr(t('无法播放此文件', 'Can’t play this file'))} />
      </div>
    </div>
  )
}
