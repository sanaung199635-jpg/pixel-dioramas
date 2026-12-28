import { useEffect, useRef, useState } from 'react'
import { Clapperboard, FolderOpen, Maximize, Pause, Play, SkipBack, SkipForward, Sparkles, Volume2, VolumeX } from 'lucide-react'
import type { AppProps } from './registry'
import { useCtx, useOS } from '../machine/context'
import { useMenus, useNodeURL, useT, useWinKeys } from '../os/hooks'
import * as fs from '../os/vfs'
import { fmtTime, pickFiles } from '../core/util'
import { Empty } from './ui'

/** 用画布实时录制一段示例影片（约 6 秒） */
async function makeSample(on: (p: number) => void): Promise<Blob> {
  const c = document.createElement('canvas'); c.width = 960; c.height = 540
  const g = c.getContext('2d')!, st = c.captureStream(30), ty = ['video/webm;codecs=vp9', 'video/webm', 'video/mp4'].find((x) => MediaRecorder.isTypeSupported(x))
  const r = new MediaRecorder(st, { mimeType: ty, videoBitsPerSecond: 4e6 }), parts: Blob[] = []
  r.ondataavailable = (e) => e.data.size && parts.push(e.data)
  const done = new Promise<Blob>((res) => { r.onstop = () => res(new Blob(parts, { type: (ty ?? 'video/webm').split(';')[0] })) })
  const t0 = performance.now(), L = 6
  const draw = () => {
    const t = (performance.now() - t0) / 1000, k = t / L
    const b = g.createLinearGradient(0, 0, 960, 540); b.addColorStop(0, `hsl(${230 + k * 60} 60% 12%)`); b.addColorStop(1, `hsl(${280 + k * 70} 65% 24%)`); g.fillStyle = b; g.fillRect(0, 0, 960, 540)
    g.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 26; i++) { const a = t * (0.5 + i * 0.03) + i * 0.7, R = 60 + i * 8, x = 480 + Math.cos(a) * R * 1.5, y = 260 + Math.sin(a * 1.3) * R * 0.7, q = g.createRadialGradient(x, y, 0, x, y, 46); q.addColorStop(0, `hsla(${200 + i * 7 + k * 120} 95% 65% / .6)`); q.addColorStop(1, 'transparent'); g.fillStyle = q; g.fillRect(x - 50, y - 50, 100, 100) }
    g.globalCompositeOperation = 'source-over'; g.fillStyle = `rgba(255,255,255,${Math.min(1, t / 1.2)})`; g.font = '600 54px system-ui'; g.textAlign = 'center'; g.fillText('MacVerse', 480, 262); g.font = '400 22px system-ui'; g.fillText('A Computer Within a Computer', 480, 302)
    on(Math.min(1, k)); if (t < L) setTimeout(draw, 33); else r.stop()
  }
  r.start(500); draw()
  return done
}
export function QuickTime({ win, props }: AppProps) {
  const { os } = useCtx(), t = useT(), S = () => os.getState()
  const nodes = useOS((s) => s.nodes), sys = useOS((s) => (s.settings.muted ? 0 : s.settings.volume))
  const [id, setId] = useState<string | null>(props.node ?? null)
  const node = id ? nodes[id] : undefined, url = useNodeURL(node, true)
  const v = useRef<HTMLVideoElement>(null), box = useRef<HTMLDivElement>(null)
  const [st, set] = useState({ play: false, pos: 0, dur: 0, vol: 1, rate: 1, err: '' })
  const [idle, setIdle] = useState(false), [rec, setRec] = useState<number | null>(null)
  const tm = useRef(0), fix = useRef(false)
  const vids = fs.sorted(Object.values(nodes).filter((n) => n.type === 'file' && fs.kindOf(n) === 'video' && !fs.inTrash(nodes, n.id)))
  const up = (p: Partial<typeof st>) => set((s) => ({ ...s, ...p }))
  useEffect(() => { if (props.node && props.nonce) setId(props.node) }, [props.nonce])
  useEffect(() => { S().patch(win, { title: node?.name ?? t('QuickTime 播放器', 'QuickTime Player') }); up({ pos: 0, dur: 0, err: '' }) }, [id, t])
  useEffect(() => { if (v.current) v.current.volume = Math.min(1, st.vol * sys) }, [st.vol, sys, url])
  useEffect(() => { if (v.current) v.current.playbackRate = st.rate }, [st.rate, url])
  const imp = async () => { const [f] = await pickFiles('video/*', false); if (f) { const n = await S().importFile(f, 'movies'); if (n) setId(n.id) } }
  const sample = async () => { setRec(0); try { const b = await makeSample(setRec); const n = await S().importFile(new File([b], `示例影片.${b.type.includes('mp4') ? 'mp4' : 'webm'}`, { type: b.type }), 'movies'); if (n) setId(n.id) } catch (e) { S().ask({ title: t('无法生成示例影片', 'Can’t create sample'), body: String((e as Error).message), cancel: null }) } setRec(null) }
  const toggle = () => { const e = v.current; if (!e) return; e.paused ? e.play().catch(() => {}) : e.pause() }
  const seek = (x: number) => { if (v.current) { v.current.currentTime = Math.max(0, Math.min(st.dur || 1e9, x)); up({ pos: v.current.currentTime }) } }
  const full = () => { const e = box.current!; document.fullscreenElement ? document.exitFullscreen() : e.requestFullscreen?.().catch(() => S().toggleFull(win)) }
  const wake = () => { setIdle(false); clearTimeout(tm.current); tm.current = window.setTimeout(() => setIdle(true), 2400) }
  useWinKeys(win, (e) => { if (!node) return; if (e.key === ' ' || e.key === 'k') { e.preventDefault(); toggle() } if (e.key === 'ArrowRight') seek(st.pos + 5); if (e.key === 'ArrowLeft') seek(st.pos - 5); if (e.key === 'f') full(); if (e.key === 'm') up({ vol: st.vol ? 0 : 1 }) })
  useMenus(win, [{ label: 'file', items: () => [{ label: t('打开真实电脑上的影片…', 'Open Video…'), on: imp }, ...(vids.length ? [{ label: t('影片文件夹', 'Movies'), sub: vids.map((n) => ({ label: n.name, on: () => setId(n.id) })) }] : []), { sep: true }] }, { label: t('播放', 'Playback'), items: () => [0.5, 1, 1.25, 1.5, 2].map((r) => ({ label: `${r}×`, checked: st.rate === r, on: () => up({ rate: r }) })) }])
  if (!node) return (
    <div className="qt-e"><Empty icon={<Clapperboard size={48} strokeWidth={1.1} />} title={t('打开一段影片', 'Open a video')} body={t('影片只在本机播放和保存，不会上传。', 'Videos play locally and are never uploaded.')}>
      <div className="row"><button className="btn pri" onClick={imp}><FolderOpen size={14} /> {t('导入本地影片', 'Import Video')}</button><button className="btn" disabled={rec !== null} onClick={sample}><Sparkles size={14} /> {rec !== null ? t(`正在录制 ${Math.round(rec * 100)}%`, `Recording ${Math.round(rec * 100)}%`) : t('生成示例影片', 'Create Sample')}</button></div>
      {vids.length > 0 && <div className="qt-l">{vids.map((n) => <button key={n.id} onClick={() => setId(n.id)}><Clapperboard size={14} />{n.name}</button>)}</div>}</Empty></div>
  )
  return (
    <div ref={box} className={`qt ${idle && st.play ? 'idle' : ''}`} onPointerMove={wake} onPointerLeave={() => setIdle(true)}>
      {url && <video ref={v} src={url} autoPlay playsInline onClick={toggle} onDoubleClick={full} onPlay={() => up({ play: true })} onPause={() => up({ play: false })} onError={() => up({ err: t('浏览器不支持此影片的编码格式', 'This browser can’t decode the video') })}
        onLoadedMetadata={(e) => { const d = e.currentTarget.duration; if (isFinite(d)) up({ dur: d }); else { fix.current = true; e.currentTarget.currentTime = 1e7 } }}
        onDurationChange={(e) => { const d = e.currentTarget.duration; if (isFinite(d)) { up({ dur: d }); if (fix.current) { fix.current = false; e.currentTarget.currentTime = 0; e.currentTarget.play().catch(() => {}) } } }}
        onTimeUpdate={(e) => !fix.current && up({ pos: e.currentTarget.currentTime })} />}
      {st.err && <p className="qt-err">{st.err}</p>}
      <div className="qt-c glass" onDoubleClick={(e) => e.stopPropagation()}><div><button aria-label={t('静音', 'Mute')} onClick={() => up({ vol: st.vol ? 0 : 1 })}>{st.vol ? <Volume2 size={15} /> : <VolumeX size={15} />}</button><input type="range" className="vol" aria-label={t('音量', 'Volume')} min={0} max={1} step={0.01} value={st.vol} style={{ ['--p' as any]: `${st.vol * 100}%` }} onChange={(e) => up({ vol: +e.target.value })} /><i className="grow" /><button aria-label={t('后退 10 秒', 'Back 10s')} onClick={() => seek(st.pos - 10)}><SkipBack size={17} fill="currentColor" /></button><button className="pp" aria-label={st.play ? t('暂停', 'Pause') : t('播放', 'Play')} onClick={toggle}>{st.play ? <Pause size={24} fill="currentColor" /> : <Play size={24} fill="currentColor" />}</button><button aria-label={t('前进 10 秒', 'Forward 10s')} onClick={() => seek(st.pos + 10)}><SkipForward size={17} fill="currentColor" /></button><i className="grow" /><select aria-label={t('播放速度', 'Speed')} value={st.rate} onChange={(e) => up({ rate: +e.target.value })}>{[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 4].map((r) => <option key={r} value={r}>{r}×</option>)}</select><button aria-label={t('全屏', 'Full screen')} onClick={full}><Maximize size={15} /></button></div>
        <div><span className="num">{fmtTime(st.pos)}</span><input type="range" className="seek" aria-label={t('播放进度', 'Seek')} min={0} max={st.dur || 1} step={0.01} value={Math.min(st.pos, st.dur || 1)} style={{ ['--p' as any]: `${st.dur ? (st.pos / st.dur) * 100 : 0}%` }} onChange={(e) => seek(+e.target.value)} /><span className="num">-{fmtTime(st.dur - st.pos)}</span></div></div>
    </div>
  )
}
