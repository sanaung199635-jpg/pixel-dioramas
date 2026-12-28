// 输入中枢：键盘 + 真实手柄 + 点击 3D 手柄 → 虚拟手柄 P1..P4 → 系统导航 / 游戏 / 3D 手柄动画。
// 键盘事件即时下发，真实手柄每个显示帧轮询一次，不经过 React，避免额外输入延迟。
import { create } from 'zustand'
import { BTN, BTN_NAMES, KB1, KB2, emptyPad, fromGamepad, fromKeys, mergePads, padKind, type BtnName, type KbMap, type PadKind, type PadState } from './mapping'
import { room, toast, useRoom } from '../core/store'
import { sfx } from '../core/audio'

export interface RealPad { index: number; id: string; kind: PadKind; slot: number; standard: boolean; rumble: boolean; buttons: number }
interface HubState { pads: RealPad[]; joined: boolean[]; kb1: KbMap; kb2: KbMap; remap: Record<string, Record<number, number>>; last: 'keyboard' | PadKind; set(p: Partial<HubState>): void }
const KEY = 'sgr:input'
const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') } catch { return {} } })()
export const useHub = create<HubState>((set) => ({ pads: [], joined: [true, false, false, false], kb1: { ...KB1, ...saved.kb1 }, kb2: { ...KB2, ...saved.kb2 }, remap: saved.remap ?? {}, last: 'keyboard', set: (p) => set(p) }))
useHub.subscribe((s, p) => { if (s.kb1 !== p.kb1 || s.kb2 !== p.kb2 || s.remap !== p.remap) try { localStorage.setItem(KEY, JSON.stringify({ kb1: s.kb1, kb2: s.kb2, remap: s.remap })) } catch {} })

export type NavEvent = BtnName
type NavFn = (e: NavEvent, pad: number) => void
const down = new Set<string>()
const virt = [emptyPad(), emptyPad(), emptyPad(), emptyPad()]
let out: PadState[] = virt.map(emptyPad)
let prev: PadState[] = virt.map(emptyPad)
const hold = new Map<string, number>()
let raf = 0, capture: null | ((c: { code?: string; button?: number }) => void) = null
const DIRS: BtnName[] = ['up', 'down', 'left', 'right']

export const hub = {
  /** 当前合成后的四只虚拟手柄 */
  get pads() { return out },
  /** 接收系统导航事件 */
  nav: null as NavFn | null,
  /** 游戏运行时接收整组手柄状态 */
  onPads: null as ((p: (PadState | null)[]) => void) | null,
  /** 返回 true 表示按键已被页面快捷键消费 */
  hotkey: null as ((code: string, e: { ctrl: boolean }) => boolean) | null,
  key(code: string, on: boolean, o: { repeat?: boolean; ctrl?: boolean; alt?: boolean; meta?: boolean } = {}) {
    if (o.repeat) return
    if (on && capture) { const c = capture; capture = null; c({ code }); return }
    if (on && (o.ctrl || o.alt || o.meta)) return
    if (on && this.hotkey?.(code, { ctrl: !!o.ctrl })) return
    if (on) down.add(code); else down.delete(code)
    if (on && useHub.getState().last !== 'keyboard') useHub.setState({ last: 'keyboard' })
    this.pump()
  },
  /** 点击 / 触摸 3D 手柄 */
  press(b: BtnName, v: number, slot = 0) { virt[slot].b[BTN[b]] = v; this.pump() },
  stick(which: 0 | 1, x: number, y: number, slot = 0) { virt[slot].a[which * 2] = x; virt[slot].a[which * 2 + 1] = y; this.pump() },
  releaseAll() { down.clear(); virt.forEach((p) => { p.b.fill(0); p.a.fill(0) }); this.pump() },
  /** 等待用户按下一个键/手柄按钮，用于自定义映射 */
  listen(fn: (c: { code?: string; button?: number }) => void) { capture = fn; return () => { if (capture === fn) capture = null } },
  has: (code: string) => down.has(code),

  pump() {
    const s = useHub.getState(), r = room(), twoKb = r.kb2
    const skip = twoKb ? new Set(Object.values(s.kb2).flat() as string[]) : undefined
    const lists: PadState[][] = [[virt[0], fromKeys(down, s.kb1, skip)], [virt[1]], [virt[2]], [virt[3]]]
    if (twoKb) lists[1].push(fromKeys(down, s.kb2))
    const real = navigator.getGamepads?.() ?? []
    for (const p of s.pads) {
      const gp = real[p.index]
      if (!gp || !gp.connected) continue
      const st = fromGamepad(gp, r.deadzone, s.remap[p.id])
      if (capture) { const i = gp.buttons.findIndex((b) => b.pressed); if (i >= 0) { const c = capture; capture = null; c({ button: i }); hold.set('cap', i) } }
      if (s.last !== p.kind && (st.b.some((v) => v > 0.5) || st.a.some((v) => Math.abs(v) > 0.6))) useHub.setState({ last: p.kind })
      lists[p.slot]?.push(st)
    }
    const next = lists.map(mergePads)
    let changed = false
    for (let i = 0; i < 4 && !changed; i++) changed = next[i].b.some((v, k) => v !== out[i].b[k]) || next[i].a.some((v, k) => v !== out[i].a[k])
    prev = out; out = next
    if (changed) this.emit()
  },
  emit() {
    const joined = useHub.getState().joined
    for (let i = 0; i < 4; i++) for (const n of BTN_NAMES) {
      const a = dig(prev[i], n), b = dig(out[i], n)
      if (b && !a) { if (DIRS.includes(n)) hold.set(i + n, performance.now() + 380); this.nav?.(n, i) } else if (!b && a) hold.delete(i + n)
    }
    this.onPads?.(out.map((p, i) => (joined[i] ? p : null)))
  },
  /** 方向键长按连发 */
  tick() {
    const t = performance.now()
    for (const [k, at] of hold) { if (k === 'cap') continue; if (t >= at) { hold.set(k, t + 105); this.nav?.(k.slice(1) as BtnName, +k[0]) } }
  },
  rumble(slot: number, strong: number, weak: number, ms: number) {
    if (!room().vibration) return
    const p = useHub.getState().pads.find((x) => x.slot === slot), gp: any = p && navigator.getGamepads()[p.index]
    const va = gp?.vibrationActuator
    if (va?.playEffect) va.playEffect('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) }).catch(() => {})
    else gp?.hapticActuators?.[0]?.pulse?.(Math.max(strong, weak), ms)?.catch?.(() => {})
    this.shake = Math.max(this.shake, Math.max(strong, weak))
  },
  /** 手柄断开时的回调（游戏中自动暂停） */
  lost: null as (() => void) | null,
  /** 3D 手柄的震动动画强度（随时间衰减） */
  shake: 0,
  assign(index: number, slot: number) {
    const s = useHub.getState(), cur = s.pads.find((p) => p.index === index)
    if (!cur) return
    const other = s.pads.find((p) => p.slot === slot && p.index !== index)
    useHub.setState({ pads: s.pads.map((p) => (p.index === index ? { ...p, slot } : other && p.index === other.index ? { ...p, slot: cur.slot } : p)) })
    syncJoined()
  },
  join(slot: number, on: boolean) { const j = [...useHub.getState().joined]; j[slot] = on; useHub.setState({ joined: j }); sfx(on ? 'join' : 'back'); this.emit() },
}
function dig(p: PadState, n: BtnName) {
  if (n === 'up') return p.b[12] > 0.5 || p.a[1] < -0.55
  if (n === 'down') return p.b[13] > 0.5 || p.a[1] > 0.55
  if (n === 'left') return p.b[14] > 0.5 || p.a[0] < -0.55
  if (n === 'right') return p.b[15] > 0.5 || p.a[0] > 0.55
  return p.b[BTN[n]] > 0.5
}
/** P1 恒在；其余玩家有实体手柄或开启键盘双人时自动加入 */
export function syncJoined() {
  const s = useHub.getState(), j = [true, false, false, false]
  s.pads.forEach((p) => { j[p.slot] = true })
  if (room().kb2) j[1] = true
  useHub.setState({ joined: j })
  hub.emit()
}
function refresh(e?: GamepadEvent) {
  const s = useHub.getState(), list: RealPad[] = []
  for (const gp of navigator.getGamepads?.() ?? []) {
    if (!gp || !gp.connected) continue
    const old = s.pads.find((p) => p.index === gp.index && p.id === gp.id)
    const used = new Set([...list, ...s.pads.filter((p) => p.index !== gp.index)].map((p) => p.slot))
    const slot = old?.slot ?? [0, 1, 2, 3].find((i) => !used.has(i)) ?? 3
    list.push({ index: gp.index, id: gp.id, kind: padKind(gp.id), slot, standard: gp.mapping === 'standard', rumble: !!(gp as any).vibrationActuator, buttons: gp.buttons.length })
  }
  useHub.setState({ pads: list })
  syncJoined()
  if (e?.type === 'gamepadconnected') { sfx('join'); const p = list.find((x) => x.index === e.gamepad.index); toast(`手柄已连接：玩家 ${(p?.slot ?? 0) + 1}`, 'pad') }
  if (e?.type === 'gamepaddisconnected') { sfx('deny'); toast('手柄已断开连接', 'pad'); hub.lost?.() }
}
export function startHub() {
  const kd = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement
    if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !/range|checkbox|color/.test((t as HTMLInputElement).type)) return
    if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.code)) { if (e.type === 'keyup') hub.key(e.code, false); return }
    e.preventDefault()
    hub.key(e.code, e.type === 'keydown', { repeat: e.repeat })
  }
  addEventListener('keydown', kd); addEventListener('keyup', kd)
  addEventListener('blur', () => setTimeout(() => { if (!document.hasFocus()) hub.releaseAll() }, 0))
  addEventListener('gamepadconnected', refresh); addEventListener('gamepaddisconnected', refresh)
  useRoom.subscribe((s, p) => { if (s.kb2 !== p.kb2) syncJoined() })
  refresh()
  const loop = () => { raf = requestAnimationFrame(loop); if (useHub.getState().pads.length) hub.pump(); hub.tick(); hub.shake *= 0.9 }
  raf = requestAnimationFrame(loop)
  return () => { cancelAnimationFrame(raf); removeEventListener('keydown', kd); removeEventListener('keyup', kd) }
}
