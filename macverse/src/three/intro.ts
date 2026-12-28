// 43 秒开场动画：GSAP 时间线只驱动一份纯数据，场景每帧读取，因此暂停、拖动、重播都是确定性的。
import gsap from 'gsap'
import { INTRO_LEN } from './meta'
import { PARTS, PART_BY_ID } from './partsInfo'
import { LID_OPEN } from '../machine/store'

export interface IntroState {
  beam: number; key: number; env: number; envRot: number; dust: number
  az: number; el: number; r: number; tx: number; ty: number; tz: number
  dof: number; tilt: number; spin: number; lid: number; kb: number; label: number
  a: Record<string, number>
  e: Record<string, number>
}
/** 芯片在分解状态下的世界高度 */
export const LIFT = 1.15
export const SOC_Y = 0.075 + LIFT + PART_BY_ID.get('soc')!.explode[1]
export const HERO = { az: 20, el: 13, r: 7.7, tx: 0, ty: 0.74, tz: -0.25 }

export function createIntro() {
  const S: IntroState = {
    beam: 0, key: 0, env: 0.0, envRot: 0.6, dust: 0,
    az: -34, el: 10, r: 2.5, tx: 0, ty: SOC_Y, tz: -0.55,
    dof: 1, tilt: 0, spin: 0, lid: 0, kb: 0, label: 0,
    a: Object.fromEntries(PARTS.map((p) => [p.id, p.id === 'soc' ? 1 : 0])),
    e: Object.fromEntries(PARTS.map((p) => [p.id, 1])),
  }
  const tl = gsap.timeline({ paused: true })
  const cam = (at: number, dur: number, v: Partial<Record<'az' | 'el' | 'r' | 'tx' | 'ty' | 'tz', number>>, ease = 'sine.inOut') => tl.to(S, { ...v, duration: dur, ease }, at)

  // 反光板相对镜头的偏移：缓慢扫过，让高光在金属上流动
  for (const [at, dur, v] of [[0, 5.6, 1.2], [5.6, 3.6, 0.3], [9.2, 6, -0.4], [15.2, 7, 0.3], [22.2, 5.4, -0.3], [27.6, 5.4, 0.3], [33, 9.9, (-20 * Math.PI) / 180]] as const) tl.to(S, { envRot: v, duration: dur, ease: 'sine.inOut' }, at)
  // 0–3 一束光照亮芯片
  tl.to(S, { beam: 1, duration: 2.2, ease: 'power2.out' }, 0.35)
  tl.to(S, { env: 0.42, key: 0.3, dust: 1, duration: 2.6, ease: 'power2.inOut' }, 0.4)
  cam(0, 3.2, { az: -12, el: 30, r: 1.35 })
  cam(3.0, 2.5, { az: 14, el: 56, r: 0.74 })
  // 3–8 零件从各个方向浮现
  const order = ['logic', 'ssd', 'wifi', 'fanL', 'fanR', 'battery', 'speakerL', 'speakerR', 'ioL', 'ioR', 'bottom', 'heatpipe', 'screws', 'feet', 'topcase', 'kbSheet', 'trackpad', 'keyboard', 'touchid', 'hinge', 'glass', 'camera', 'lcd', 'backlight', 'lidHousing']
  order.forEach((id, i) => tl.to(S.a, { [id]: 1, duration: 3.4, ease: 'expo.out' }, 3.1 + i * 0.12 + (i > 9 ? 0.75 : 0)))
  cam(5.5, 3.8, { az: 30, el: 30, r: 13, ty: 2.7, tz: 0 }, 'power2.inOut')
  tl.to(S, { tilt: 1, duration: 4.6, ease: 'sine.inOut' }, 5.7)
  tl.to(S, { env: 0.85, key: 0.8, duration: 4, ease: 'sine.inOut' }, 4.6)
  tl.to(S, { dof: 0.0, duration: 2.4, ease: 'sine.inOut' }, 6.2)
  // 8–15 爆炸分解视图
  cam(9.3, 6.2, { az: -14, el: 23, r: 13, ty: 2.45 })
  tl.to(S, { spin: 0.1, duration: 4, ease: 'sine.inOut' }, 8).to(S, { spin: 0, duration: 4, ease: 'sine.inOut' }, 12)
  tl.to(S, { beam: 0.35, duration: 4 }, 9)
  // 15–23 由内向外依次组装；机身与屏幕最后闭合
  const asm = ['battery', 'speakerL', 'speakerR', 'logic', 'ioL', 'ioR', 'ssd', 'wifi', 'soc', 'fanL', 'fanR', 'heatpipe', 'topcase', 'kbSheet', 'trackpad', 'keyboard', 'touchid', 'hinge', 'glass', 'camera', 'lcd', 'backlight']
  asm.forEach((id, i) => tl.to(S.e, { [id]: 0, duration: 2.1, ease: 'power3.inOut' }, 15 + i * 0.34))
  tl.to(S, { tilt: 0, duration: 5.4, ease: 'sine.inOut' }, 15.6)
  cam(15.6, 7.4, { az: 30, el: 24, r: 9.6, ty: 1.35 })
  // 23–28 金属机身闭合
  tl.to(S.e, { bottom: 0, duration: 1.7, ease: 'power3.inOut' }, 23.4)
  tl.to(S.e, { feet: 0, duration: 1.4, ease: 'power3.inOut' }, 24.3)
  tl.to(S.e, { screws: 0, duration: 1.5, ease: 'power2.inOut' }, 24.7)
  tl.to(S.e, { lidHousing: 0, duration: 2.4, ease: 'power3.inOut' }, 22.6)
  cam(23, 4.8, { az: 38, el: 24, r: 6.4, ty: 0.3, tz: 0 })
  // 28–33 环绕展示接口、标志与材质
  cam(27.8, 1.9, { az: 72, el: 11, r: 4.1, tx: 0.75, ty: 0.16, tz: -0.25 }, 'sine.inOut')
  cam(29.6, 1.9, { az: 166, el: 42, r: 5.6, tx: 0, ty: 0.1, tz: 0 }, 'sine.inOut')
  cam(31.5, 1.8, { az: 290, el: 13, r: 4.3, tx: -0.6, ty: 0.16, tz: -0.25 }, 'sine.inOut')
  // 33–38 翻盖、背光、点亮
  tl.to(S, { lid: LID_OPEN, duration: 3.1, ease: 'power2.inOut' }, 33.2)
  tl.to(S, { kb: 1, duration: 1.4, ease: 'power1.inOut' }, 35.4)
  cam(33.2, 3.2, { az: 360 - 30, el: 14, r: 7.9, tx: 0, ty: 0.95, tz: -0.25 }, 'sine.inOut')
  cam(36.4, 1.6, { az: 360 - 20, el: 13, r: 7.7, ty: 0.9 }, 'sine.inOut')
  tl.to(S, { env: 1, key: 1, beam: 0.25, duration: 4 }, 33)
  // 38–43 启动
  cam(38, 5, { az: 360 + HERO.az, el: HERO.el, r: HERO.r, ty: HERO.ty, tz: HERO.tz }, 'sine.inOut')
  tl.set(S, { label: 1 }, INTRO_LEN)
  return { S, tl }
}
export const introPowerAt = (t: number) => (t < 37.6 ? 'off' : t < INTRO_LEN - 0.02 ? 'boot' : 'login') as 'off' | 'boot' | 'login'
