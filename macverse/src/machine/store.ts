// 每一层虚拟电脑的硬件状态（与操作系统状态分离）。
import { createStore, type StoreApi } from 'zustand/vanilla'
import type { BodyColor } from '../three/meta'
import type { MacModel } from '../three/model'
import { kvGet, saveSoon } from '../core/db'

export type Mode = 'showcase' | 'teardown' | 'operate'
export type EnvName = 'black' | 'white' | 'desk' | 'night'
export type Power = 'off' | 'boot' | 'login' | 'desktop' | 'locked' | 'sleep' | 'shutdown' | 'restart'

export interface MachineState {
  depth: number
  mode: Mode
  /** 操作模式已完全铺平（3D 场景暂停） */
  flat: boolean
  intro: boolean
  introPlaying: boolean
  introT: number
  introSeen: boolean
  introPower: Power | null
  power: Power
  /** 睡眠前的状态 */
  resume: Power
  lid: number
  explode: number
  color: BodyColor
  env: EnvName
  autoRotate: boolean
  freeCam: boolean
  selected: string | null
  hovered: string | null
  isolated: string | null
  hidden: string[]
  powerDialog: boolean
  hudHidden: boolean
  busy: string | null
  set(p: Partial<MachineState> | ((s: MachineState) => Partial<MachineState>)): void
}

export const LID_OPEN = 108

export function createMachineStore(depth: number): StoreApi<MachineState> {
  const st = createStore<MachineState>((set) => ({
    depth,
    mode: 'showcase', flat: false,
    intro: true, introPlaying: true, introT: 0, introSeen: false, introPower: 'off',
    power: 'login', resume: 'login',
    lid: LID_OPEN, explode: 0,
    color: 'black', env: 'black',
    autoRotate: false, freeCam: false,
    selected: null, hovered: null, isolated: null, hidden: [],
    powerDialog: false, hudHidden: false, busy: null,
    set: (p) => set(p as any),
  }))
  return st
}
const KEEP = ['color', 'env', 'introSeen'] as const
export async function hydrateMachine(st: StoreApi<MachineState>) {
  const k = `L${st.getState().depth}:machine`
  const v = await kvGet<Partial<MachineState>>(k)
  if (v) st.setState(v)
  st.subscribe((s, p) => {
    if (KEEP.some((f) => s[f] !== p[f])) saveSoon(k, () => { const c = st.getState(); return Object.fromEntries(KEEP.map((f) => [f, c[f]])) })
  })
}

/** 当前生效的电源状态：播放开场动画时由时间线覆盖，不破坏真实系统状态 */
export const effPower = (s: MachineState): Power => (s.intro && s.introPower ? s.introPower : s.power)
export const screenLit = (s: MachineState) => { const p = effPower(s); return p !== 'off' && p !== 'sleep' }

/** 逐帧可变数据，不进入 React 状态 */
export interface Rig {
  model: MacModel | null
  osEl: HTMLDivElement | null
  hostEl: HTMLDivElement | null
  lid: number
  explode: number
  opT: number
  brightness: number
  kbLight: number
  uiScale: number
  resetView: number
  pressed: Set<string>
  shot: null | ((o: ShotRequest) => Promise<Blob>)
  view: null | ((name: ViewName) => void)
  seek: null | ((t: number) => void)
  typeKey: null | ((code: string) => void)
  bootT: number
}
export type ViewName = 'hero' | 'front' | 'left' | 'right' | 'back' | 'top' | 'ports'
export interface ShotRequest { w: number; h: number; view?: ViewName; caption?: string }
export const createRig = (): Rig => ({
  model: null, osEl: null, hostEl: null, lid: LID_OPEN, explode: 0, opT: 0, brightness: 1, kbLight: 0.8, uiScale: 1, resetView: 0,
  pressed: new Set(), shot: null, view: null, seek: null, typeKey: null, bootT: 0,
})
