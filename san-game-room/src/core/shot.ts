// 截图：电视画面（系统界面或正在运行的游戏）与房间高清截图，都存入本机相册。
import { host } from '../games/host'
import { room, toast, hasSignal } from './store'
import { addShot, bump } from './db'
import { fire } from '../ach/trophies'
import { sfx } from './audio'
import { uid } from './util'
import { byId } from '../games/catalog'

const load = (url: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url })
/** 当前电视画面 → 画布（尺寸 w × w*9/16） */
export async function captureTv(w = 1920): Promise<HTMLCanvasElement> {
  const s = room(), c = document.createElement('canvas'), h = Math.round((w * 9) / 16)
  c.width = w; c.height = h
  const g = c.getContext('2d')!
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h)
  if (!s.tvOn) return c
  if (hasSignal(s) && s.front && s.session && host.alive) g.drawImage(await load(await host.shot(w)), 0, 0, w, h)
  const el = document.querySelector<HTMLElement>('[data-tv-os]')
  if (el && el.childElementCount) {
    if (!(window as any).domShot) await new Promise((ok, no) => { const x = document.createElement('script'); x.src = 'games/_runtime/dom-shot.js'; x.onload = ok; x.onerror = no; document.head.appendChild(x) })
    g.drawImage(await (window as any).domShot.domToCanvas(el, { width: 1920, height: 1080, scale: w / 1920 }), 0, 0, w, h)
  }
  return c
}
/** 画布编码成图片。HTMLCanvasElement.toBlob 会排到浏览器空闲时才执行，运行游戏时可能拖上好几秒，所以优先用离屏画布 */
export const toBlob = async (c: HTMLCanvasElement, type = 'image/png'): Promise<Blob> => {
  if (typeof OffscreenCanvas !== 'undefined') try { const o = new OffscreenCanvas(c.width, c.height); o.getContext('2d')!.drawImage(c, 0, 0); return await o.convertToBlob({ type, quality: 0.95 }) } catch (e) { console.warn('离屏编码不可用，改用普通方式', e) }
  return slowBlob(c, type)
}
const slowBlob = (c: HTMLCanvasElement, type: string) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('编码失败'))), type, 0.95))
let busy = false
export async function takeShot(kind: 'tv' | 'room' = 'tv') {
  if (busy) return
  busy = true
  try {
    const s = room()
    sfx('shutter')
    const c = kind === 'room' && shotRoom.fn ? await shotRoom.fn() : await captureTv(1920)
    const from = kind === 'room' ? '房间' : s.front && s.session ? byId(s.session.id).zh : '系统'
    await addShot({ id: uid(), at: Date.now(), from, w: c.width, h: c.height, blob: await toBlob(c) })
    bump('shots'); fire('sys:shot')
    toast(`已保存到相册（${c.width}×${c.height}）`, 'camera')
  } catch (e) { console.warn(e); toast('截图失败：' + (e as Error).message, 'x') } finally { busy = false }
}
/** 由 3D 场景注册：渲染一张高清房间图 */
export const shotRoom: { fn: null | (() => Promise<HTMLCanvasElement>) } = { fn: null }
