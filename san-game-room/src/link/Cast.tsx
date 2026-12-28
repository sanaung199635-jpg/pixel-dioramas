// 电视 HDMI 2：手机投屏画面；以及配对码弹窗
import { useEffect, useRef } from 'react'
import { useRoom } from '../core/store'
import { useBridge } from './bridge'
export function CastLayer() {
  const c = useBridge((s) => s.cast), tick = useBridge((s) => s.tick), vol = useRoom((s) => s.volume), cv = useRef<HTMLCanvasElement>(null), vd = useRef<HTMLVideoElement>(null)
  useEffect(() => { if (vd.current) vd.current.volume = vol }, [vol, c?.url])
  useEffect(() => { const v = vd.current; if (v) void v.play().catch(() => { v.muted = true; void v.play().catch(() => {}) }) }, [c?.url])
  useEffect(() => {
    const k = cv.current, g = k?.getContext('2d'); if (!k || !g || !c) return
    if (c.kind === 'mirror' && c.frame) { k.width = c.frame.width; k.height = c.frame.height; g.drawImage(c.frame, 0, 0) }
    if (c.kind === 'music') { k.width = 1920; k.height = 1080; const b = c.bands ?? [], n = b.length || 1; g.fillStyle = '#0d0a24'; g.fillRect(0, 0, 1920, 1080); for (let i = 0; i < n; i++) { const h = 24 + b[i] * 620; g.fillStyle = `hsl(${210 + (i / n) * 130} 92% ${54 + b[i] * 18}%)`; g.beginPath(); g.roundRect(190 + (i * 1540) / n, 740 - h, 1540 / n - 8, h, 9); g.fill() } }
  }, [tick, c])
  if (!c) return null
  return <div className="castl">{c.kind === 'photo' && c.url ? <><img className="bk" src={c.url} alt="" /><img src={c.url} alt={c.title} /></> : c.kind === 'video' && c.url ? <video ref={vd} src={c.url} loop playsInline /> : <canvas ref={cv} className={c.kind} />}{(c.kind === 'music' || (c.kind === 'mirror' && !c.frame)) && <b className={c.kind}>{c.kind === 'music' ? c.title : '正在接收手机画面…'}</b>}</div>
}
export function LinkCode() {
  const { code, who } = useBridge(); if (!code) return null
  return <div className="lkcode" role="dialog" aria-label="配对码"><span>“{who}”请求连接游戏房</span><b>{code.slice(0, 3)} {code.slice(3)}</b><small>在手机“设备互联”中输入这组数字。如果不是你本人操作，请忽略。</small></div>
}
