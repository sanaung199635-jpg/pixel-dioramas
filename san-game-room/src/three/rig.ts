// 3D 引擎与网页界面之间的共享句柄（不触发 React 渲染）
import type { Movable } from '../core/store'
import type * as THREE from 'three'
export const rig = {
  host: null as HTMLElement | null, tv: null as HTMLElement | null, tip: null as HTMLElement | null, ready: false,
  /** 0..1：电视全屏的推进与铺平进度；flat 为 true 时 3D 完全停止渲染 */
  flat: false,
  resetView: null as null | (() => void), insertDisc: null as null | (() => void), eject: null as null | (() => void),
  shot: null as null | ((w: number, h: number) => Promise<HTMLCanvasElement>),
  look: null as null | ((id: Movable | 'tv' | 'room') => void),
  shotView: null as null | ((id: string) => void),
  /** 引线标注的界面元素 */
  leader: null as null | { root: HTMLElement; box: HTMLElement; zh: HTMLElement; en: HTMLElement; path: SVGPathElement; halo: SVGPathElement; dot: SVGGElement; id: string; w: number },
  scene: null as THREE.Scene | null, stats: { calls: 0, tris: 0 },
}
export const INTRO_LEN = 60
export const CHAPTERS: [number, string][] = [[0, '芯片'], [5, '内部零件'], [15, '逐层组装'], [23, '主机环绕'], [30, '手柄组装'], [38, 'OLED 组装'], [48, '房间形成'], [55, '启动']]
