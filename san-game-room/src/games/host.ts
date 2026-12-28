// 游戏启动器：管理唯一的游戏 iframe。启动 / 暂停 / 恢复 / 重新开始 / 退出，存档、计时、排行榜、成就事件。
// iframe 使用 sandbox（无同源权限），所有通信走 postMessage；切换视角只改外层 transform，游戏实例不会重载。
import { room, setRoom, toast, useRoom, type Session } from '../core/store'
import { addLaunch, addPlay, addScore, patchProfile, patchStat, profile } from '../core/db'
import { byId } from './catalog'
import { hub, useHub } from '../input/hub'
import { fire } from '../ach/trophies'
import { uid } from '../core/util'
import type { PadState } from '../input/mapping'

type Msg = { sgr: 1; id: string; run: string; t: string; [k: string]: any }
const waits = new Map<string, (v: any) => void>()

export const colors = { w: 16, h: 9, data: new Uint8Array(16 * 9 * 3), at: 0 }

class GameHost {
  layer: HTMLElement | null = null
  frame: HTMLIFrameElement | null = null
  test = false
  log: { t: string; name?: string; data?: any; at: number }[] = []
  onKey: ((m: Msg) => void) | null = null
  private acc = 0
  private lastTick = 0
  private booted = false
  private wasView = true

  constructor() { addEventListener('message', (e) => this.recv(e)) }

  post(t: string, d: object = {}) { this.frame?.contentWindow?.postMessage({ sgr: 1, t, ...d }, '*') }

  launch(id: string, o: { players?: number; via?: Session['via'] } = {}) {
    this.dispose()
    const g = byId(id), run = uid(), players = Math.min(g.max, o.players ?? 1)
    addLaunch(id)
    this.booted = false
    setRoom({ session: { id, run, players, phase: 'loading', status: 'loading', via: o.via ?? 'digital', fps: 0, since: Date.now() }, quick: false })
    this.mount(id, run, players)
    if (players === 2) { if (!useHub.getState().joined[1]) { setRoom({ kb2: true }) } fire('sys:duo') }
  }
  private mount(id: string, run: string, players: number) {
    const f = document.createElement('iframe'), h = room().gameRes, w = Math.round((h * 16) / 9)
    f.setAttribute('sandbox', 'allow-scripts allow-pointer-lock')
    f.allow = 'autoplay; gamepad'
    f.title = byId(id).zh
    f.name = JSON.stringify({ id, run, save: profile().saves[id] ?? {}, volume: room().volume * (this.wasView ? 1 : 0), sample: room().view !== 'full', opts: { players }, test: this.test })
    f.style.cssText = `position:absolute;left:0;top:0;border:0;width:${w}px;height:${h}px;transform:scale(${1920 / w});transform-origin:0 0;background:#000;color-scheme:normal`
    f.src = `games/${id}/index.html`
    this.frame = f
    this.layer!.appendChild(f)
    this.log = []
    this.lastTick = performance.now(); this.acc = 0
    setTimeout(() => { const s = room().session; if (s?.run === run && s.phase === 'loading') this.patch({ error: '加载时间过长，请检查本地服务是否正常，或退出后重试' }) }, 25000)
  }
  private patch(p: Partial<Session>) { const s = room().session; if (s) setRoom({ session: { ...s, ...p } }) }

  pause() { const s = room().session; if (!s || s.phase !== 'running') return; this.post('pause'); this.patch({ phase: 'paused' }); this.commit() }
  resume() { const s = room().session; if (!s || s.phase !== 'paused') return; this.post('resume'); this.lastTick = performance.now(); this.patch({ phase: 'running' }); this.push(hub.pads) }
  restart() {
    const s = room().session
    if (!s) return
    this.commit(); this.frame?.remove(); this.booted = false
    const run = uid()
    setRoom({ session: { ...s, run, phase: 'loading', status: 'loading', error: undefined, since: Date.now() } })
    this.mount(s.id, run, s.players)
  }
  /** 退出：销毁 iframe，释放其 WebGL / 音频资源 */
  dispose() {
    if (!this.frame) return
    this.commit()
    this.frame.remove(); this.frame = null
    colors.data.fill(0)
  }
  quit() { this.dispose(); setRoom({ session: null, quick: false }) }

  /** 主画面不可见时静音等 */
  volume(v: number) { this.post('volume', { v }) }
  push(p: PadState[]) {
    const s = room().session
    if (!s || s.phase !== 'running' || room().quick || room().dialog) return
    const j = useHub.getState().joined
    this.post('pads', { pads: p.map((x, i) => (j[i] ? { b: x.b, a: x.a } : null)) })
  }
  /** 菜单打开时清空游戏侧按键，避免角色一直跑 */
  neutral() { const j = useHub.getState().joined; this.post('pads', { pads: j.map((x) => (x ? { b: new Array(18).fill(0), a: [0, 0, 0, 0] } : null)) }) }

  private commit() { if (this.acc > 0) { const s = room().session; if (s) addPlay(s.id, this.acc); this.acc = 0 } }
  /** 每秒调用：只统计真正在运行（未暂停、页面可见）的时间 */
  second() {
    const t = performance.now(), dt = (t - this.lastTick) / 1000
    this.lastTick = t
    const s = room().session
    if (s?.phase === 'running' && !document.hidden) { this.acc += Math.min(dt, 2); if (this.acc >= 5) this.commit() }
  }

  shot(w = 1920): Promise<string> { return this.ask('shot', { w }, 8000) }
  eval(code: string): Promise<any> { return this.ask('eval', { code }, 8000) }
  private ask(t: string, d: object, ms: number) {
    const sid = uid()
    return new Promise<any>((ok, no) => { waits.set(sid, ok); this.post(t, { sid, ...d }); setTimeout(() => { if (waits.delete(sid)) no(new Error('游戏没有响应：' + t)) }, ms) })
  }

  private recv(e: MessageEvent) {
    const m = e.data as Msg, s = room().session
    if (!m || m.sgr !== 1 || !this.frame || e.source !== this.frame.contentWindow || !s || m.run !== s.run) return
    if (m.t === 'colors') { if (m.data?.length === colors.data.length) { colors.data.set(m.data); colors.at = performance.now() } return }
    if (m.t === 'fps') { if (m.fps !== s.fps) this.patch({ fps: m.fps }); return }
    if (m.t === 'key') { this.onKey?.(m); return }
    if (m.t === 'rumble') { hub.rumble(+m.pad || 0, +m.s || 0, +m.w || 0, +m.ms || 100); return }
    if (m.t === 'shot' || m.t === 'eval') { const f = waits.get(m.sid); if (f) { waits.delete(m.sid); f(m.t === 'shot' ? m.url : m.value) } return }
    this.log.push({ t: m.t, name: m.name ?? m.status ?? m.message, data: m.data, at: performance.now() })
    if (this.log.length > 300) this.log.splice(0, 100)
    if (m.t === 'boot') this.booted = true
    else if (m.t === 'ready') { this.lastTick = performance.now(); this.patch({ phase: 'running', error: undefined }); this.push(hub.pads); this.post('pads', { pads: hub.pads.map((x, i) => (useHub.getState().joined[i] ? { b: x.b, a: x.a } : null)) }) }
    else if (m.t === 'status') this.patch({ status: String(m.status) })
    else if (m.t === 'save') patchProfile({ saves: { ...profile().saves, [s.id]: clean(m.data) } })
    else if (m.t === 'error') { console.warn(`[${s.id}]`, m.message, m.stack); if (s.phase === 'loading') this.patch({ error: String(m.message).slice(0, 160) }) }
    else if (m.t === 'event') this.event(s, String(m.name), m.data ?? {})
  }
  private event(s: Session, name: string, d: any) {
    if (name === 'restart') { this.restart(); return }
    const g = byId(s.id)
    patchStat(s.id, (x) => ({ events: { ...x.events, [name]: (x.events[name] ?? 0) + 1 }, levels: typeof d.level === 'number' ? Math.max(x.levels, d.level) : name === 'hole' && typeof d.hole === 'number' ? Math.max(x.levels, d.hole) : x.levels }))
    let best = false
    if (s.id === 'racing' && name === 'lap') best = addScore(s.id, d.time, true, 1)
    else if (s.id === 'astray' && name === 'level') best = addScore(s.id, d.level, false, 1)
    else if (name === 'over' && typeof d.score === 'number') best = addScore(s.id, d.score, !!g.score.lower, s.players)
    if (best && (profile().stats[s.id]?.events[name] ?? 0) > 1) toast(`${g.zh}：刷新个人纪录！`, 'star')
    fire(`${s.id}:${name}`, d)
  }
  get alive() { return !!this.frame && this.booted }
}
const clean = (o: any) => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => typeof v === 'string').map(([k, v]) => [k.slice(0, 200), (v as string).slice(0, 2_000_000)]))
export const host = new GameHost()

export function startHost() {
  hub.onPads = (p) => host.push(p.map((x) => x ?? { b: [], a: [] }) as PadState[])
  const iv = setInterval(() => host.second(), 1000)
  const un = useRoom.subscribe((s, p) => {
    if (s.volume !== p.volume) host.volume(s.volume)
    if (s.view !== p.view) host.post('sample', { on: s.view !== 'full' })
    if ((s.quick || s.dialog) && !(p.quick || p.dialog)) host.neutral()
  })
  hub.lost = () => { const s = room(); if (s.session?.phase === 'running' && s.autoPause) { host.pause(); setRoom({ quick: true }) } }
  const vis = () => { if (document.hidden && room().autoPause && room().session?.phase === 'running') { host.pause(); setRoom({ quick: true }) } }
  document.addEventListener('visibilitychange', vis)
  return () => { clearInterval(iv); un(); document.removeEventListener('visibilitychange', vis) }
}
