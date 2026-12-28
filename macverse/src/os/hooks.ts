import { useCallback, useEffect, useRef, useState } from 'react'
import { useCtx, useLayers, useOS } from '../machine/context'
import { blobGet } from '../core/db'
import type { FNode } from './vfs'
import type { MenuItem } from './store'
import { wallBlob } from './wallpapers'
import { trackBlob } from './tracks'

export function useT() {
  const en = useOS((s) => s.settings.lang === 'en')
  return useCallback((zh: string, e: string) => (en ? e : zh), [en])
}
/** 应用持久数据：自动保存到 IndexedDB */
export function useData<T>(key: string, init: T): [T, (v: T | ((p: T) => T)) => void] {
  const { os } = useCtx()
  const v = useOS((s) => (key in s.data ? (s.data[key] as T) : undefined))
  const i = useRef(init)
  const set = useCallback((n: T | ((p: T) => T)) => {
    const s = os.getState(), cur = key in s.data ? (s.data[key] as T) : i.current
    s.setData(key, typeof n === 'function' ? (n as (p: T) => T)(cur) : n)
  }, [key])
  return [v === undefined ? i.current : v, set]
}
/** 屏幕坐标与系统逻辑坐标的换算（系统可能被缩放或处于嵌套图层） */
export function useLocal() {
  const { rig } = useCtx()
  return useCallback((x: number, y: number) => {
    const el = rig.osEl!, r = el.getBoundingClientRect(), k = r.width / el.offsetWidth || 1
    return { x: (x - r.left) / k, y: (y - r.top) / k, k }
  }, [rig])
}
export async function nodeBlob(n: FNode): Promise<Blob> {
  if (n.blob) { const b = await blobGet(n.blob); if (b) return b; throw new Error('文件数据丢失') }
  if (n.gen?.startsWith('wall:')) return wallBlob(n.gen.slice(5))
  if (n.gen?.startsWith('track:')) return trackBlob(+n.gen.slice(6))
  return new Blob([n.content ?? ''], { type: n.mime || 'text/plain' })
}
/** strict：切换文件时立即清空旧地址（音视频用），否则保留旧图避免闪烁 */
export function useNodeURL(n?: FNode, strict = false) {
  const [u, set] = useState<string | null>(null)
  const key = n ? n.blob ?? n.gen ?? n.id + n.mtime : ''
  useEffect(() => {
    if (!n || strict) set(null)
    if (!n) return
    let dead = false, url = ''
    nodeBlob(n).then((b) => { if (!dead) { url = URL.createObjectURL(b); set(url) } }).catch(() => !dead && set(null))
    return () => { dead = true; if (url) URL.revokeObjectURL(url) }
  }, [key])
  return u
}
/** 注册窗口专属菜单，显示在顶部菜单栏 */
export function useMenus(winId: string, menus: { label: string; items: () => MenuItem[] }[]) {
  const { os } = useCtx()
  const ref = useRef(menus)
  ref.current = menus
  const sig = menus.map((m) => m.label).join('|')
  useEffect(() => {
    os.setState((s) => ({ menus: { ...s.menus, [winId]: ref.current.map((m, i) => ({ label: m.label, items: () => ref.current[i]?.items() ?? [] })) } }))
  }, [winId, sig])
}
export function useNow(ms = 1000) {
  const [n, set] = useState(() => new Date())
  useEffect(() => { const i = setInterval(() => set(new Date()), ms); return () => clearInterval(i) }, [ms])
  return n
}
/** 窗口获得焦点时的键盘监听（同时接收 3D 键盘派发的事件） */
export function useWinKeys(winId: string, f: (e: KeyboardEvent) => void) {
  const { os, rig } = useCtx()
  const ref = useRef(f)
  ref.current = f
  useEffect(() => {
    const el = rig.osEl!
    const h = (e: KeyboardEvent) => { if (useLayers.getState().focus === os.getState().depth && os.getState().focus === winId && !os.getState().dialog && os.getState().panel === null) ref.current(e) }
    // 获得焦点的元素被移除后，按键会落到 body 上，需要补接
    const g = (e: KeyboardEvent) => { if (e.target === document.body && useLayers.getState().focus === os.getState().depth) h(e) }
    el.addEventListener('keydown', h); window.addEventListener('keydown', g)
    return () => { el.removeEventListener('keydown', h); window.removeEventListener('keydown', g) }
  }, [winId])
}
/** 弹层打开时优先处理 ESC，避免直接退回 3D 视角 */
export function useEsc(active: boolean, f: () => void) {
  const { rig } = useCtx(), ref = useRef(f)
  ref.current = f
  useEffect(() => {
    if (!active) return
    const el = rig.osEl!, h = (e: Event) => { if (!e.defaultPrevented) { e.preventDefault(); ref.current() } }
    el.addEventListener('macverse-esc', h)
    return () => el.removeEventListener('macverse-esc', h)
  }, [active])
}
