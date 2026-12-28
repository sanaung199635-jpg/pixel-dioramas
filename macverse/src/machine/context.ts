import { createContext, useContext } from 'react'
import { useStore, type StoreApi } from 'zustand'
import { create } from 'zustand'
import type { MachineState, Rig } from './store'
import type { OSState } from '../os/store'

export interface MacCtx {
  depth: number
  machine: StoreApi<MachineState>
  os: StoreApi<OSState>
  rig: Rig
}
export const Ctx = createContext<MacCtx | null>(null)
export const useCtx = () => useContext(Ctx)!
export function useMachine<T>(f: (s: MachineState) => T): T { return useStore(useCtx().machine, f) }
export function useOS<T>(f: (s: OSState) => T): T { return useStore(useCtx().os, f) }

/** 全局图层：哪一层电脑正在接收键盘输入、哪些层已打开 */
interface Layers {
  focus: number
  open: number[]
  /** 某层被父层 Safari 以沉浸方式铺满 */
  set(p: Partial<Layers>): void
}
export const useLayers = create<Layers>((set) => ({ focus: 1, open: [1], set }))
export const MAX_DEPTH = 4
