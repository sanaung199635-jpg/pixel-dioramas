// 与 SAN PHONE 联动：只接受“打开本窗口的那个本机页面”的消息，必须先用屏幕上的 6 位配对码配对。
// 手机可以遥控电视、充当 P1–P4 手柄、调节氛围灯与照明、投屏到 HDMI 2，并请求一张房间照片。
import { create } from 'zustand'
import { shotRoom, toBlob } from '../core/shot'
import { room, setRoom, toast, useRoom } from '../core/store'
import { uid } from '../core/util'
import { byId } from '../games/catalog'
import { hub, useHub } from '../input/hub'
import { BTN_NAMES, type BtnName } from '../input/mapping'
import { powerOn } from '../system/power'
import { Device, windowPort } from './proto'

export interface Cast { kind: 'photo' | 'video' | 'mirror' | 'music'; title: string; url?: string; frame?: ImageBitmap; bands?: number[] }
export const useBridge = create<{ code: string | null; who: string; linked: boolean; cast: Cast | null; tick: number }>(() => ({ code: null, who: '', linked: false, cast: null, tick: 0 }))
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/
/** 由手机页面打开（?link=1）时跳过片头，直接坐到沙发上 */
export const openedByPhone = () => !!window.opener && new URLSearchParams(location.search).has('link')
let dev: Device | null = null, lastVol = 0.7
const KEYS: Record<string, BtnName> = { up: 'up', down: 'down', left: 'left', right: 'right', ok: 'a', back: 'b', home: 'ps', play: 'options' }
const state = () => { const s = room(); return { on: s.tvOn, vol: s.volume, mute: s.volume === 0, app: s.power === 'on' ? '主机已开机' : s.power === 'sleep' ? '主机睡眠中' : '主机未开机', title: s.tvInput === 'HDMI 2' ? '正在投屏' : s.session ? byId(s.session.id).zh : '', lamp: s.lampLevel, rgb: s.rgb, rgbLevel: s.rgbLevel, flow: s.rgbFlow, time: s.time } }
function uncast() { const c = useBridge.getState().cast; if (!c) return; if (c.url) URL.revokeObjectURL(c.url); c.frame?.close(); useBridge.setState({ cast: null }); if (room().tvInput === 'HDMI 2') setRoom({ tvInput: 'HDMI 1' }) }
const num = (v: any, a: number, b: number) => (typeof v === 'number' && isFinite(v) ? Math.min(b, Math.max(a, v)) : null)

function cmd(_from: string, d: any, blob?: Blob) {
  const s = room()
  if (d.c === 'key') {
    if (d.k === 'power') { if (s.tvOn) setRoom({ tvOn: false }); else { setRoom({ tvOn: true }); if (s.power === 'off' || s.power === 'sleep') powerOn() } return }
    if (d.k === 'vol+' || d.k === 'vol-') { setRoom({ volume: Math.round(Math.min(1, Math.max(0, s.volume + (d.k === 'vol+' ? 0.05 : -0.05))) * 100) / 100 }); return }
    if (d.k === 'mute') { if (s.volume) lastVol = s.volume; setRoom({ volume: s.volume ? 0 : lastVol }); return }
    if (s.tvInput === 'HDMI 2' && (d.k === 'back' || d.k === 'home')) { uncast(); dev?.push({ e: 'castend' }); return }
    const b = KEYS[d.k]; if (b) { hub.press(b, 1); setTimeout(() => hub.press(b, 0), 90) }
  } else if (d.c === 'pad' && Array.isArray(d.b) && Array.isArray(d.a)) {
    const slot = num(d.s, 0, 3) ?? 0; if (slot && !useHub.getState().joined[slot] && d.b.some((v: any) => v > 0.5)) hub.join(slot, true)
    BTN_NAMES.forEach((n, i) => { const v = num(d.b[i], 0, 1) ?? 0; if (v !== pressed[slot][i]) { pressed[slot][i] = v; hub.press(n, v, slot) } }); hub.stick(0, num(d.a[0], -1, 1) ?? 0, num(d.a[1], -1, 1) ?? 0, slot); hub.stick(1, num(d.a[2], -1, 1) ?? 0, num(d.a[3], -1, 1) ?? 0, slot)
  } else if (d.c === 'light' && d.p) {
    const p = d.p, main = p.id === 'main', key = main ? 'lampLevel' : 'rgbLevel', b = num(p.b, 0, 1)
    if (typeof p.c === 'string' && /^#[0-9a-f]{6}$/i.test(p.c)) setRoom({ rgb: p.c }); if (b !== null) setRoom({ [key]: b }); else if (p.on === false) setRoom({ [key]: 0 }); else if (p.on === true && room()[key] < 0.02) setRoom({ [key]: 0.7 }); if (typeof p.flow === 'boolean') setRoom({ rgbFlow: p.flow })
  } else if (d.c === 'time' && ['day', 'dusk', 'night'].includes(d.v)) setRoom({ time: d.v })
  else if (d.c === 'shot') void shoot()
  else if (d.c === 'cast' && ['photo', 'video', 'mirror', 'music'].includes(d.kind)) { uncast(); useBridge.setState({ cast: { kind: d.kind, title: String(d.title ?? '').slice(0, 40), url: blob ? URL.createObjectURL(blob) : undefined } }); setRoom({ tvOn: true, tvInput: 'HDMI 2' }) }
  else if (d.c === 'frame' && blob) void createImageBitmap(blob).then((f) => { const c = useBridge.getState().cast; if (c?.kind !== 'mirror') return f.close(); c.frame?.close(); c.frame = f; useBridge.setState((x) => ({ tick: x.tick + 1 })) }).catch(() => {})
  else if (d.c === 'spec' && Array.isArray(d.b)) { const c = useBridge.getState().cast; if (c?.kind === 'music') { c.bands = d.b.slice(0, 64).map((v: any) => num(v, 0, 1) ?? 0); useBridge.setState((x) => ({ tick: x.tick + 1 })) } }
  else if (d.c === 'title') { const c = useBridge.getState().cast; if (c) useBridge.setState({ cast: { ...c, title: String(d.title).slice(0, 40) } }) }
  else if (d.c === 'uncast') uncast()
}
const pressed = [0, 1, 2, 3].map(() => new Array(18).fill(0) as number[])
async function shoot() { if (!shotRoom.fn) return; toast('手机正在拍摄房间', 'camera'); try { const c = await shotRoom.fn(); dev?.push({ e: 'photo', name: 'SAN GAME ROOM' }, await toBlob(c, 'image/jpeg')) } catch (e) { console.warn('联动拍摄失败', e); dev?.push({ e: 'say', t: '拍摄失败' }) } }
export function startBridge() {
  if (!openedByPhone()) return
  let origin = ''; try { origin = new URL(document.referrer).origin } catch { /* 没有来源信息 */ } if (!LOCAL.test(origin)) return
  let id = ''; try { id = localStorage.getItem('sgr:link-id') ?? ''; if (!id) localStorage.setItem('sgr:link-id', (id = 'room-' + uid())) } catch { id = 'room-' + uid() }
  dev = new Device({ id, name: 'SAN GAME ROOM', kind: 'room', caps: ['tv', 'cast', 'pad', 'p4', 'light', 'shot'] }, { state, cmd, code: (code, who) => useBridge.setState({ code, who }), paired: (_, n) => { useBridge.setState({ linked: true }); toast(`已与“${n}”配对`, 'pad') } })
  dev.add(windowPort(window.opener as Window, origin)); useBridge.setState({ linked: dev.linked > 0 })
  let last = '', t = 0; useRoom.subscribe(() => { if (t) return; t = window.setTimeout(() => { t = 0; const s = JSON.stringify(state()); if (s !== last) { last = s; dev!.push({ e: 'state', s: JSON.parse(s) }) } }, 160) })
  const old = hub.rumble.bind(hub); hub.rumble = (slot, a, b, ms) => { old(slot, a, b, ms); dev!.push({ e: 'rumble', ms }) }
  useRoom.subscribe((s, p) => { if (p.tvInput === 'HDMI 2' && (s.tvInput !== 'HDMI 2' || !s.tvOn) && useBridge.getState().cast) { uncast(); dev!.push({ e: 'castend' }) } })
  ;(window as any).__link = { dev, useBridge }
}
