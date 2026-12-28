import { useEffect, useRef, useState } from 'react'
import { Brush, Circle, Download, Eraser, FilePlus2, FolderOpen, Highlighter, ImagePlus, Minus, MoveUpRight, PaintBucket, Pipette, Redo2, Save, Square, Trash2, Type, Undo2 } from 'lucide-react'
import type { AppProps } from './registry'
import { useCtx, useOS } from '../machine/context'
import { nodeBlob, useData, useEsc, useMenus, useT, useWinKeys } from '../os/hooks'
import { blobPut } from '../core/db'
import { download, pickFiles, uid } from '../core/util'
import { IconBtn, SaveSheet, Toggle } from './ui'
import * as fs from '../os/vfs'

type Tool = 'brush' | 'marker' | 'eraser' | 'line' | 'arrow' | 'rect' | 'ellipse' | 'fill' | 'pick' | 'text'
const TOOLS: [Tool, any, string, string, string][] = [['brush', Brush, '画笔', 'Brush', 'b'], ['marker', Highlighter, '荧光笔', 'Marker', 'm'], ['eraser', Eraser, '橡皮擦', 'Eraser', 'e'], ['line', Minus, '直线', 'Line', 'l'], ['arrow', MoveUpRight, '箭头', 'Arrow', 'a'], ['rect', Square, '矩形', 'Rectangle', 'r'], ['ellipse', Circle, '椭圆', 'Ellipse', 'o'], ['fill', PaintBucket, '填充', 'Fill', 'g'], ['pick', Pipette, '取色', 'Eyedropper', 'i'], ['text', Type, '文字', 'Text', 't']]
const COLORS = ['#1d1d1f', '#8e8e93', '#ffffff', '#ff453a', '#ff9f0a', '#ffd60a', '#30d158', '#40c8e0', '#0a84ff', '#5e5ce6', '#bf5af2', '#a2845e']
const W = 1280, H = 800, MAXU = 30

export function Paint({ win, props }: AppProps) {
  const { os, depth } = useCtx(), t = useT(), S = () => os.getState()
  const cv = useRef<HTMLCanvasElement>(null), ov = useRef<HTMLCanvasElement>(null)
  const undo = useRef<ImageData[]>([]), redo = useRef<ImageData[]>([])
  const [, tick] = useState(0), bump = () => tick((x) => x + 1)
  const [tool, setTool] = useState<Tool>('brush')
  const [c, setC] = useData('paint-conf', { color: '#0a84ff', size: 8, fill: false })
  const [doc, setDoc] = useState<string | null>(null), [dirty, setDirty] = useState(false), [sheet, setSheet] = useState(false)
  const [txt, setTxt] = useState<{ x: number; y: number; v: string } | null>(null)
  useEsc(!!txt, () => setTxt(null))
  const name = useOS((s) => (doc ? s.nodes[doc]?.name : undefined))
  const G = () => cv.current!.getContext('2d', { willReadFrequently: true })!
  useEffect(() => { S().patch(win, { title: `${name ?? t('未命名画作', 'Untitled')}${dirty ? ' •' : ''}` }) }, [name, dirty, t])
  const blank = () => { const g = G(); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H) }
  const snap = () => { undo.current.push(G().getImageData(0, 0, W, H)); if (undo.current.length > MAXU) undo.current.shift(); redo.current = []; setDirty(true); bump() }
  const drawBlob = async (b: Blob) => { const i = await createImageBitmap(b), k = Math.min(W / i.width, H / i.height), g = G(); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.drawImage(i, (W - i.width * k) / 2, (H - i.height * k) / 2, i.width * k, i.height * k); i.close() }
  const load = async (id: string) => { const n = S().nodes[id]; if (!n) return; try { const b = await nodeBlob(n); if (!cv.current) return; blank(); await drawBlob(b); undo.current = []; redo.current = []; setDoc(n.gen ? null : id); setDirty(false); bump() } catch { S().ask({ title: t('无法打开图片', 'Can’t open image'), cancel: null }) } }
  useEffect(() => { blank(); if (props.node) load(props.node) }, [])
  useEffect(() => { if (props.nonce && props.node) load(props.node) }, [props.nonce])
  const move = (a: typeof undo, b: typeof undo) => { const i = a.current.pop(); if (!i) return; b.current.push(G().getImageData(0, 0, W, H)); G().putImageData(i, 0, 0); setDirty(true); bump() }
  const pt = (e: { clientX: number; clientY: number }) => { const r = cv.current!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H } }
  const shape = (g: CanvasRenderingContext2D, a: { x: number; y: number }, b: { x: number; y: number }, k: boolean) => {
    g.strokeStyle = g.fillStyle = c.color; g.lineWidth = c.size; g.lineCap = g.lineJoin = 'round'
    let { x, y } = b
    if (k) { if (tool === 'line' || tool === 'arrow') { const an = Math.round(Math.atan2(y - a.y, x - a.x) / (Math.PI / 4)) * (Math.PI / 4), d = Math.hypot(x - a.x, y - a.y); x = a.x + Math.cos(an) * d; y = a.y + Math.sin(an) * d } else { const d = Math.max(Math.abs(x - a.x), Math.abs(y - a.y)); x = a.x + Math.sign(x - a.x || 1) * d; y = a.y + Math.sign(y - a.y || 1) * d } }
    g.beginPath()
    if (tool === 'rect') g.rect(a.x, a.y, x - a.x, y - a.y)
    else if (tool === 'ellipse') g.ellipse((a.x + x) / 2, (a.y + y) / 2, Math.abs(x - a.x) / 2, Math.abs(y - a.y) / 2, 0, 0, 7)
    else { g.moveTo(a.x, a.y); g.lineTo(x, y); if (tool === 'arrow') { const n = Math.atan2(y - a.y, x - a.x), h = 10 + c.size * 2.4; for (const s of [-1, 1]) { g.moveTo(x, y); g.lineTo(x - Math.cos(n + s * 0.5) * h, y - Math.sin(n + s * 0.5) * h) } } }
    if (c.fill && (tool === 'rect' || tool === 'ellipse')) g.fill()
    g.stroke()
  }
  const flood = (px: number, py: number) => {
    const g = G(), im = g.getImageData(0, 0, W, H), d = new Uint32Array(im.data.buffer), x0 = px | 0, y0 = py | 0
    if (x0 < 0 || y0 < 0 || x0 >= W || y0 >= H) return
    const h = parseInt(c.color.slice(1), 16), to = (255 << 24 | (h & 255) << 16 | (h & 0xff00) | h >> 16) >>> 0, from = d[y0 * W + x0]
    if (from === to) return
    const near = (v: number) => { if (v === from) return true; if (v === to) return false; let s = 0; for (let k = 0; k < 24; k += 8) s += Math.abs(((v >>> k) & 255) - ((from >>> k) & 255)); return s < 60 }
    snap()
    const st = [y0 * W + x0]
    while (st.length) { let p = st.pop()!; const y = (p / W) | 0, L = y * W; while (p > L && near(d[p - 1])) p--; let u = false, q = false; for (; p < L + W && near(d[p]); p++) { d[p] = to; if (y > 0) { const n = near(d[p - W]); if (n && !u) st.push(p - W); u = n } if (y < H - 1) { const n = near(d[p + W]); if (n && !q) st.push(p + W); q = n } } }
    g.putImageData(im, 0, 0)
  }
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    const p = pt(e), g = G()
    if (txt) { commitText(); return }
    if (tool === 'fill') return flood(p.x, p.y)
    if (tool === 'pick') { const d = g.getImageData(p.x, p.y, 1, 1).data; setC({ ...c, color: '#' + [d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('') }); setTool('brush'); return }
    if (tool === 'text') { e.preventDefault(); setTxt({ ...p, v: '' }); return }
    snap()
    const free = tool === 'brush' || tool === 'marker' || tool === 'eraser', o = ov.current!.getContext('2d')!
    let last = p, mid = p
    const w = (v: { pressure?: number; pointerType?: string }) => (tool === 'marker' ? c.size * 3 : tool === 'eraser' ? c.size * 2 : c.size) * (v.pointerType === 'pen' ? 0.4 + (v.pressure ?? 0.5) * 1.2 : 1)
    const seg = (x: CanvasRenderingContext2D, a: typeof p, b: typeof p, ct: typeof p, lw: number) => { x.lineCap = x.lineJoin = 'round'; x.lineWidth = lw; x.strokeStyle = tool === 'eraser' ? '#fff' : c.color; x.beginPath(); x.moveTo(a.x, a.y); x.quadraticCurveTo(ct.x, ct.y, b.x, b.y); x.stroke() }
    const lay = tool === 'marker' ? o : g
    if (tool === 'marker') ov.current!.style.opacity = '.4'
    if (free) seg(lay, p, { x: p.x + 0.01, y: p.y }, p, w(e))
    const mv = (ev: PointerEvent) => {
      if (free) for (const q of ev.getCoalescedEvents?.().length ? ev.getCoalescedEvents() : [ev]) { const n = pt(q), m = { x: (last.x + n.x) / 2, y: (last.y + n.y) / 2 }; seg(lay, mid, m, last, w(ev)); mid = m; last = n }
      else { o.clearRect(0, 0, W, H); shape(o, p, (last = pt(ev)), ev.shiftKey) }
    }
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up)
      if (free) { seg(lay, mid, last, last, w(ev)); if (tool === 'marker') { g.globalAlpha = 0.4; g.drawImage(ov.current!, 0, 0); g.globalAlpha = 1 } } else if (Math.hypot(last.x - p.x, last.y - p.y) > 2) shape(g, p, last, ev.shiftKey)
      o.clearRect(0, 0, W, H); ov.current!.style.opacity = '1'; bump()
    }
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up)
  }
  const commitText = () => { if (txt?.v.trim()) { snap(); const g = G(), s = 14 + c.size * 2; g.fillStyle = c.color; g.font = `600 ${s}px system-ui,sans-serif`; g.textBaseline = 'top'; txt.v.split('\n').forEach((l, i) => g.fillText(l, txt.x, txt.y + i * s * 1.3)) } setTxt(null) }
  const png = () => new Promise<Blob>((r) => cv.current!.toBlob((b) => r(b!), 'image/png'))
  const saveAs = async (nm: string, dir: string) => { const n = await S().importFile(new File([await png()], nm, { type: 'image/png' }), dir); if (n) { setDoc(n.id); setDirty(false); setSheet(false); S().notify('paint', t('已存储画作', 'Drawing saved'), fs.pathOf(S().nodes, n.id)) } }
  const save = async () => { const n = doc ? S().nodes[doc] : null; if (!n || n.mime !== 'image/png') { setSheet(true); return } const b = await png(), id = `L${depth}:${uid()}`; await blobPut(id, b); os.setState((s) => ({ nodes: { ...s.nodes, [n.id]: { ...n, blob: id, size: b.size, mtime: Date.now() } } })); setDirty(false) }
  const exp = async () => download(await png(), (name ?? t('画作.png', 'drawing.png')).replace(/\.[^.]+$/, '') + '.png')
  const fresh = async () => { if (dirty && !(await S().ask({ title: t('放弃当前画作？', 'Discard this drawing?'), body: t('尚未存储的改动会丢失。', 'Unsaved changes will be lost.'), ok: t('放弃', 'Discard'), danger: true }))) return; blank(); undo.current = []; redo.current = []; setDoc(null); setDirty(false); bump() }
  const place = async () => { const [f] = await pickFiles('image/*', false); if (f) { snap(); await drawBlob(f); bump() } }
  const openV = () => { S().open('finder', { dir: 'pictures' }, true) }
  useWinKeys(win, (e) => {
    if ((e.target as HTMLElement).closest('input,textarea')) return
    if (e.ctrlKey || e.metaKey) { if (e.code === 'KeyZ') { e.preventDefault(); e.shiftKey ? move(redo, undo) : move(undo, redo) } if (e.code === 'KeyY') { e.preventDefault(); move(redo, undo) } if (e.code === 'KeyS') { e.preventDefault(); save() } return }
    const k = TOOLS.find((x) => x[4] === e.key.toLowerCase()); if (k && !e.altKey) setTool(k[0])
    if (e.key === '[') setC({ ...c, size: Math.max(1, c.size - 2) }); if (e.key === ']') setC({ ...c, size: Math.min(80, c.size + 2) })
  })
  useMenus(win, [{ label: 'file', items: () => [{ label: t('新建画布', 'New'), on: fresh }, { label: t('从图片文件夹打开…', 'Open from Pictures…'), on: openV }, { label: t('存储', 'Save'), key: 'Ctrl S', on: save }, { label: t('存储为…', 'Save As…'), on: () => setSheet(true) }, { sep: true }, { label: t('置入本地图片…', 'Place Image…'), on: place }, { label: t('导出 PNG', 'Export PNG'), on: exp }, { sep: true }] }])
  return (
    <>
      <div className="tbx"><IconBtn label={t('新建', 'New')} onClick={fresh}><FilePlus2 size={15} /></IconBtn><IconBtn label={t('打开图片', 'Open picture')} onClick={openV}><FolderOpen size={15} /></IconBtn><IconBtn label={t('置入本地图片', 'Place image')} onClick={place}><ImagePlus size={15} /></IconBtn><IconBtn label={t('存储', 'Save')} onClick={save}><Save size={15} /></IconBtn><IconBtn label={t('导出 PNG', 'Export PNG')} onClick={exp}><Download size={15} /></IconBtn><i className="vr" /><IconBtn label={t('撤销', 'Undo')} disabled={!undo.current.length} onClick={() => move(undo, redo)}><Undo2 size={15} /></IconBtn><IconBtn label={t('重做', 'Redo')} disabled={!redo.current.length} onClick={() => move(redo, undo)}><Redo2 size={15} /></IconBtn><IconBtn label={t('清空画布', 'Clear')} onClick={() => { snap(); blank() }}><Trash2 size={15} /></IconBtn><i className="grow" /><label className="pz"><i style={{ width: Math.min(26, 3 + c.size / 2.4), height: Math.min(26, 3 + c.size / 2.4), background: c.color }} /><input type="range" aria-label={t('笔刷大小', 'Brush size')} min={1} max={80} value={c.size} onChange={(e) => setC({ ...c, size: +e.target.value })} /><span className="num">{c.size}px</span></label><span className="pf">{t('填充形状', 'Fill shape')} <Toggle on={c.fill} label={t('填充形状', 'Fill shape')} set={(fill) => setC({ ...c, fill })} /></span></div>
      <div className="pt"><aside>{TOOLS.map(([k, I, z, en, h]) => <IconBtn key={k} on={tool === k} label={`${t(z, en)}（${h.toUpperCase()}）`} onClick={() => { commitText(); setTool(k) }}><I size={17} /></IconBtn>)}<div className="pal">{COLORS.map((x) => <button key={x} aria-label={x} className={c.color === x ? 'on' : ''} style={{ background: x }} onClick={() => setC({ ...c, color: x })} />)}<input type="color" aria-label={t('自定颜色', 'Custom colour')} value={c.color} onChange={(e) => setC({ ...c, color: e.target.value })} /></div></aside>
        <div className="pt-s"><div className={`pt-c t-${tool}`}><canvas ref={cv} width={W} height={H} onPointerDown={down} /><canvas ref={ov} width={W} height={H} className="ov" />{txt && <textarea autoFocus value={txt.v} placeholder={t('输入文字', 'Type here')} style={{ left: `${(txt.x / W) * 100}%`, top: `${(txt.y / H) * 100}%`, color: c.color, fontSize: `${((14 + c.size * 2) / W) * 100}cqw` }} onChange={(e) => setTxt({ ...txt, v: e.target.value })} onBlur={commitText} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setTxt(null) } if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); commitText() } }} />}</div></div></div>
      {sheet && <SaveSheet name={name?.replace(/\.[^.]+$/, '.png') ?? t('我的画作.png', 'My Drawing.png')} dir="desktop" exts=".png" onSave={saveAs} onClose={() => setSheet(false)} />}
    </>
  )
}
