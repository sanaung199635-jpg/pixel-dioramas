// 60 秒开场：一条 GSAP 时间轴驱动所有参数，因此可以暂停、快进、跳转与重播。
import gsap from 'gsap'
import { CONSOLE_PARTS } from './console'
import { PAD_PARTS } from './pad'
import { TV_PARTS } from './tv'
import { INTRO_LEN } from './rig'

type Cam = { az: number; el: number; r: number; tx: number; ty: number; tz: number; fov: number }
/** 主机、手柄、电视在开场中的基准位置 */
export const CP = { x: -9.8, y: 4.5, z: -21.2 }, PP = { x: 0, y: 8, z: -8 }, TP = { x: 0, y: 4.5, z: -22 }
export interface IntroState extends Cam { e: Record<string, number>; a: Record<string, number>; pe: Record<string, number>; pa: Record<string, number>; te: Record<string, number>; ta: Record<string, number>; key: number; rim: number; env: number; dust: number; dof: number; led: number; pad: number; padDock: number; cable: number; room: number; beam: number; expo: number; stage: number }
export function createIntro() {
  const zero = (l: { id: string }[], v: number) => Object.fromEntries(l.map((p) => [p.id, v]))
  const S: IntroState = { az: -98, el: 10, r: 0.62, tx: CP.x - 0.06, ty: CP.y + 2.42, tz: CP.z - 0.12, fov: 32, e: zero(CONSOLE_PARTS, 1), a: zero(CONSOLE_PARTS, 0), pe: zero(PAD_PARTS, 1), pa: zero(PAD_PARTS, 0), te: zero(TV_PARTS, 1), ta: zero(TV_PARTS, 0), key: 0, rim: 0.2, env: 0.05, dust: 0, dof: 1, led: 0, pad: 0, padDock: 0, cable: 0, room: 0, beam: 0, expo: 0, stage: 0 }
  S.a.apu = 1; S.e.apu = 0
  const tl = gsap.timeline({ paused: true }), to = (o: object, p: object, t: number, d: number, ease = 'power2.inOut') => tl.to(o, { ...p, duration: d, ease }, t)
  /* 0–5 芯片特写 */
  to(S, { expo: 1 }, 0, 1.2, 'power1.out'); to(S, { key: 0.55, env: 0.55, rim: 1, dust: 1, beam: 1 }, 0.2, 2.8, 'power1.out')
  to(S, { az: -72, el: 24, r: 1.05 }, 0, 4.6, 'sine.inOut'); to(S, { r: 2.3, el: 14, az: -66 }, 4.4, 1.8, 'power2.in')
  /* 5–15 零件依次出现，形成爆炸图 */
  to(S, { r: 17.5, az: -34, el: 13, tx: CP.x + 0.6, ty: CP.y + 1.9, tz: CP.z, dof: 0.35 }, 6, 6.2, 'power2.inOut'); to(S, { az: -22 }, 12.2, 2.8, 'sine.inOut'); to(S, { key: 1, env: 1 }, 5.5, 3)
  to(S.e, { apu: 1 }, 6, 1.6)
  const order = ['board', 'ram', 'shieldL', 'shieldR', 'ssd', 'heatsink', 'fan', 'psu', 'drive', 'usb', 'hdmi', 'core', 'led', 'stand', 'shellLU', 'shellLL', 'shellRU', 'shellRL']
  order.forEach((id, i) => to(S.a, { [id]: 1 }, 5 + i * 0.46, 1.5, 'power3.out'))
  /* 15–23 逐层组装 */
  const asm: [string, number][] = [['ram', 15], ['apu', 15.2], ['ssd', 15.4], ['shieldL', 16], ['shieldR', 16.2], ['heatsink', 16.9], ['fan', 17.4], ['psu', 17.5], ['drive', 18], ['usb', 18.4], ['hdmi', 18.5], ['core', 19], ['led', 19.3], ['stand', 19.8], ['shellLU', 20.3], ['shellLL', 20.75], ['shellRU', 21.2], ['shellRL', 21.65]]
  asm.forEach(([id, t]) => to(S.e, { [id]: 0 }, t, 1.45, 'power3.inOut'))
  to(S, { r: 11, az: -40, tx: CP.x, ty: CP.y + 1.8, dof: 0.2 }, 16, 7, 'sine.inOut')
  /* 23–30 环绕 360° */
  to(S, { az: 330 }, 23, 7, 'sine.inOut'); to(S, { r: 8.2, el: 7 }, 23, 3.2, 'sine.inOut'); to(S, { r: 9.4, el: 14 }, 26.4, 3.4, 'sine.inOut'); to(S, { led: 1 }, 23.2, 1.6); to(S, { led: 0 }, 29.2, 0.7); to(S, { expo: 0 }, 29.55, 0.45, 'power1.in')
  /* 30–38 手柄 */
  tl.set(S, { az: -30, el: 34, r: 9.6, tx: PP.x, ty: PP.y + 0.35, tz: PP.z, stage: 1, dof: 0.25 }, 30)
  to(S, { expo: 1 }, 30.02, 0.6, 'power1.out')
  ;['pcb', 'battery', 'sticks', 'haptic', 'trig', 'usbc', 'back', 'deck', 'front', 'light', 'touch', 'dpad', 'face', 'menu'].forEach((id, i) => to(S.pa, { [id]: 1 }, 30.05 + i * 0.13, 0.9, 'power3.out'))
  ;[['sticks', 32.6], ['battery', 32.9], ['haptic', 33.1], ['trig', 33.4], ['usbc', 33.5], ['back', 33.8], ['deck', 34.2], ['front', 34.5], ['light', 34.9], ['touch', 35.1], ['dpad', 35.4], ['face', 35.6], ['menu', 35.8]].forEach(([id, t]) => to(S.pe, { [id]: 0 }, t as number, 1.2, 'power3.inOut'))
  to(S, { az: 28, el: 40, r: 4.7, ty: PP.y + 0.05 }, 31, 6, 'sine.inOut'); to(S, { pad: 1 }, 36.6, 0.9); to(S, { az: 38, r: 4.4 }, 37, 1, 'sine.out'); to(S, { expo: 0 }, 37.6, 0.4, 'power1.in')
  /* 38–48 电视 */
  tl.set(S, { az: -52, el: 9, r: 33, tx: TP.x, ty: TP.y + 4.4, tz: TP.z, stage: 2, dof: 0, pad: 0 }, 38)
  to(S, { expo: 1 }, 38.02, 0.6, 'power1.out'); tl.set(S, { key: 1.7, env: 1.9, rim: 2.4 }, 38) // 电视多为黑色面，需要更强的轮廓光才看得清层次
  ;['panel', 'glass', 'plate', 'tcon', 'speaker', 'back', 'frame', 'stand'].forEach((id, i) => to(S.ta, { [id]: 1 }, 38.1 + i * 0.28, 1.2, 'power3.out'))
  ;[['plate', 41.4], ['tcon', 41.8], ['speaker', 42.1], ['back', 42.6], ['panel', 43.2], ['frame', 43.8], ['glass', 44.4], ['stand', 45]].forEach(([id, t]) => to(S.te, { [id]: 0 }, t as number, 1.4, 'power3.inOut'))
  to(S, { az: -28, r: 30 }, 38, 6, 'sine.inOut'); to(S, { az: 22, el: 5, r: 26 }, 44, 4, 'sine.inOut')
  /* 48–55 房间形成 */
  tl.set(S, { stage: 3 }, 48); to(S, { room: 6 }, 48, 5.8, 'none'); to(S, { az: 34, el: 20, r: 58, tx: 0, ty: 7, tz: -8 }, 47.6, 4.2, 'power2.inOut'); to(S, { cable: 1 }, 50.4, 2.4, 'power1.inOut'); to(S, { padDock: 1 }, 49.6, 1.8)
  to(S, { az: -20, el: 11, r: 44, ty: 7.5, tz: -12 }, 51.8, 3.4, 'sine.inOut'); to(S, { key: 1, env: 1, beam: 0, rim: 0 }, 48, 3)
  /* 55–60 启动，镜头落到沙发 */
  to(S, { az: -24, el: 6, r: 15, tx: CP.x + 1.5, ty: CP.y + 2, tz: CP.z, fov: 32 }, 54.6, 1.7, 'power2.inOut'); to(S, { led: 1 }, 55.2, 0.8); to(S, { pad: 1 }, 56, 0.6)
  to(S, { az: 0, el: 3.2, r: 35.6, tx: 0, ty: 9.25, tz: -21.9, fov: 25 }, 56.5, 3.3, 'power2.inOut')
  tl.to({}, { duration: 0.01 }, INTRO_LEN - 0.01)
  return { S, tl }
}
