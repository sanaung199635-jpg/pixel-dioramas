// 全局状态：视角、主机电源、电视、房间、外观。持久化的偏好写入 localStorage，档案类数据见 db.ts。
import { create } from 'zustand'
import type { StudioId } from '../three/studio'

export type View = 'free' | 'sofa' | 'full' | 'teardown'
export type Power = 'off' | 'booting' | 'on' | 'sleep' | 'shutting' | 'restarting'
export type Screen = 'users' | 'home' | 'library' | 'detail' | 'profile' | 'board' | 'gallery' | 'pads' | 'padtest' | 'storage' | 'settings' | 'credits'
export type EnvId = 'bangkok' | 'white' | 'cyber' | 'wood'
export type DayTime = 'day' | 'dusk' | 'night'
export type ConsoleColor = 'white' | 'black' | 'red' | 'blue' | 'clear'
/** 第一人称：纯净（只有电视与客厅）/ 沉浸双手 / 仅手柄 */
export type Fpv = 'clean' | 'hands' | 'pad'
export const FPV: [Fpv, string][] = [['clean', '纯净'], ['hands', '沉浸双手'], ['pad', '仅手柄']]
export type TvInput = 'HDMI 1' | 'HDMI 2' | 'HDMI 3' | '电视'
export type TvMode = 'standard' | 'cinema' | 'game' | 'vivid'
/** 电视柜 / 房间中可移动的设备 */
export type Movable = 'console' | 'soundbar' | 'dock' | 'shelf' | 'plant'

export interface Prefs {
  env: EnvId; time: DayTime; rgb: string; rgbLevel: number; lampLevel: number; rgbFlow: boolean
  color: ConsoleColor; pose: 'vertical' | 'horizontal'
  tvSize: 55 | 65 | 85; tvMount: 'stand' | 'wall'; tvBright: number; tvMode: TvMode
  volume: number; uiSound: boolean; ambience: boolean; vibration: boolean; deadzone: number; stickSpeed: number
  kb2: boolean; gameRes: 720 | 1080 | 1440 | 2160; autoPause: boolean; skipIntro: boolean; reduceMotion: boolean; hints: boolean
  offsets: Partial<Record<Movable, [number, number]>>
  /** 产品展示环境 */
  studio: StudioId
  fpv: Fpv
  /** 呼吸起伏与手腕微动（“减少动态效果”打开时一并关闭） */
  sway: boolean
}
export const DEFAULTS: Prefs = {
  env: 'bangkok', time: 'night', rgb: '#4d7dff', rgbLevel: 0.8, lampLevel: 0.7, rgbFlow: false,
  color: 'white', pose: 'vertical', tvSize: 65, tvMount: 'stand', tvBright: 0.85, tvMode: 'standard',
  volume: 0.7, uiSound: true, ambience: true, vibration: true, deadzone: 0.12, stickSpeed: 1,
  kb2: false, gameRes: 1080, autoPause: true, skipIntro: false, reduceMotion: false, hints: true, offsets: {}, studio: 'gray', fpv: 'hands', sway: true,
}
export interface Session { id: string; run: string; players: number; phase: 'loading' | 'running' | 'paused'; status: string; via: 'digital' | 'disc'; fps: number; error?: string; since: number }

export type DiscPhase = 'shelf' | 'hand' | 'open' | 'disc' | 'loading' | 'inside'
export interface Room extends Prefs {
  view: View; lastRoomView: 'free' | 'sofa'
  intro: boolean; introT: number; introPlaying: boolean; introRate: number
  power: Power; bootT: number
  tvOn: boolean; tvInput: TvInput; osd: boolean
  screen: Screen; stack: Screen[]; detail: string; user: string | null
  /** PS 键快捷菜单 */
  quick: boolean
  dialog: null | { title: string; text: string; ok: string; cancel?: string; danger?: boolean; onOk(): void }
  session: Session | null
  /** 游戏画面是否在前台（false = 停留在系统界面，游戏在后台暂停） */
  front: boolean
  /** 光盘系统 */
  held: string | null; discPhase: DiscPhase; disc: string | null; discReading: boolean; boxFlip: boolean
  /** 拆解 */
  explode: number; part: string | null; isolated: string | null; hoverPart: string | null; teardownOf: 'console' | 'pad' | 'tv'; autoRotate: boolean
  /** 自由视角中把手柄拿在手里 */
  padView: boolean
  /** 其他 */
  /** 纯净展示：隐藏全部界面 */
  clean: boolean; demo: boolean; arrange: boolean; panel: null | 'room' | 'tv' | 'console' | 'help'; toast: { id: number; text: string; icon?: string } | null
  set(p: Partial<Room>): void
}
const KEY = 'sgr:prefs'
const load = (): Prefs => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') } } catch { return DEFAULTS } }
const prefs = load()

export const useRoom = create<Room>((set) => ({
  ...prefs,
  view: 'free', lastRoomView: 'free', intro: false, introT: 0, introPlaying: true, introRate: 1,
  power: 'off', bootT: 0, tvOn: false, tvInput: 'HDMI 1', osd: false,
  screen: 'users', stack: [], detail: 'racing', user: null, quick: false, dialog: null, session: null, front: false,
  held: null, discPhase: 'shelf', disc: null, discReading: false, boxFlip: false,
  explode: 0, part: null, isolated: null, hoverPart: null, teardownOf: 'console', autoRotate: false, padView: false,
  clean: false, demo: false, arrange: false, panel: null, toast: null,
  set: (p) => set(p),
}))
export const room = useRoom.getState
export const setRoom = (p: Partial<Room>) => useRoom.setState(p)

const keys = Object.keys(DEFAULTS) as (keyof Prefs)[]
let saveT = 0
useRoom.subscribe((s, p) => {
  if (!keys.some((k) => s[k] !== p[k])) return
  clearTimeout(saveT)
  saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(keys.map((k) => [k, room()[k]])))) } catch {} }, 200) as unknown as number
})

let tid = 0
export const toast = (text: string, icon?: string) => {
  const id = ++tid
  setRoom({ toast: { id, text, icon } })
  setTimeout(() => room().toast?.id === id && setRoom({ toast: null }), 2600)
}
/** 电视画面是否有主机信号 */
export const hasSignal = (s: Room) => s.tvInput === 'HDMI 1' && (s.power === 'on' || s.power === 'booting' || s.power === 'shutting' || s.power === 'restarting')
/** 系统导航 */
export const go = (screen: Screen, p: Partial<Room> = {}) => { const s = room(); if (s.screen !== screen) setRoom({ ...p, screen, stack: [...s.stack, s.screen].slice(-12) }); else setRoom(p) }
export const back = () => { const s = room(), st = [...s.stack], to = st.pop(); if (to && to !== 'users') setRoom({ screen: to, stack: st }); else if (s.screen !== 'home' && s.screen !== 'users') setRoom({ screen: 'home', stack: [] }) }
