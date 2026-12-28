// 单层操作系统的全部状态：设置、窗口、虚拟文件、通知、应用数据。每层电脑各持有一份。
import { createStore, type StoreApi } from 'zustand/vanilla'
import { blobDel, blobPut, kvGet, saveSoon } from '../core/db'
import { clamp, uid } from '../core/util'
import { ding, setSystemVolume } from '../core/sound'
import * as fs from './vfs'
import type { FNode, Nodes } from './vfs'
import { APPS, appOf, type AppId } from '../apps/registry'

export interface Settings {
  theme: 'light' | 'dark' | 'auto'
  accent: string
  wallpaper: string
  brightness: number
  kbLight: number
  volume: number
  muted: boolean
  dockSize: number
  dockMag: number
  dockHide: boolean
  uiScale: number
  nightShift: boolean
  lang: 'zh' | 'en'
  userName: string
  avatar: string
  wifi: string | null
  bluetooth: boolean
  btConnected: string[]
  airdrop: boolean
  dnd: boolean
  seconds: boolean
  h24: boolean
  playIntro: boolean
  keySound: boolean
}
export const DEFAULTS: Settings = {
  theme: 'auto', accent: '#0a84ff', wallpaper: 'verse', brightness: 0.95, kbLight: 0.75, volume: 0.6, muted: false,
  dockSize: 54, dockMag: 1.55, dockHide: false, uiScale: 1, nightShift: false, lang: 'zh', userName: 'San', avatar: 'g0',
  wifi: 'MacVerse-5G', bluetooth: true, btConnected: ['Magic Mouse'], airdrop: true, dnd: false, seconds: false, h24: true, playIntro: true, keySound: true,
}
export type Snap = null | 'left' | 'right' | 'max' | 'tl' | 'tr' | 'bl' | 'br'
export interface Win {
  id: string
  app: AppId
  title: string
  x: number; y: number; w: number; h: number
  z: number
  min: boolean
  full: boolean
  snap: Snap
  immersive: boolean
  props: Record<string, any>
  born: number
}
export interface Notice { id: string; app: AppId; title: string; body: string; time: number; read: boolean }
export interface MenuItem { label?: string; sep?: boolean; on?: () => void; disabled?: boolean; checked?: boolean; key?: string; danger?: boolean; sub?: MenuItem[] }
export interface DialogReq { title: string; body?: string; icon?: AppId | 'warn'; input?: string; placeholder?: string; ok?: string; cancel?: string | null; danger?: boolean; resolve: (v: string | boolean | null) => void }
export type Panel = null | 'spotlight' | 'launchpad' | 'control' | 'notif' | 'mission' | 'about'

export interface OSState {
  depth: number
  ready: boolean
  area: { w: number; h: number }
  settings: Settings
  wins: Win[]
  focus: string | null
  z: number
  launching: Record<string, number>
  nodes: Nodes
  clip: { op: 'copy' | 'cut'; ids: string[] } | null
  notices: Notice[]
  toasts: string[]
  panel: Panel
  switcher: { list: AppId[]; i: number } | null
  menu: { x: number; y: number; items: MenuItem[] } | null
  dialog: DialogReq | null
  snapHint: Snap
  installed: string[]
  dock: AppId[]
  icons: Record<string, { x: number; y: number }>
  data: Record<string, any>
  menus: Record<string, { label: string; items: () => MenuItem[] }[]>
  welcomed: boolean
  tint: string
  sysDark: boolean
  /* 动作 */
  set(p: Partial<OSState> | ((s: OSState) => Partial<OSState>)): void
  conf(p: Partial<Settings>): void
  open(app: AppId, props?: Record<string, any>, forceNew?: boolean): string
  close(id: string): void
  quit(app: AppId): void
  focusWin(id: string | null): void
  patch(id: string, p: Partial<Win>): void
  minimize(id: string): void
  toggleFull(id: string): void
  snapWin(id: string, s: Snap): void
  activate(app: AppId): void
  openNode(id: string): void
  fsDo<T>(f: (n: Nodes) => T): T | null
  put(name: string, parent: string, data: Partial<FNode>): FNode | null
  importFile(f: File, parent: string): Promise<FNode | null>
  eraseNodes(ids: string[]): void
  paste(target: string): void
  notify(app: AppId, title: string, body: string): void
  ask(d: Omit<DialogReq, 'resolve'>): Promise<string | boolean | null>
  setData(key: string, v: any): void
  t(zh: string, en: string): string
}

export const MENU_H = 30
export const isDark = (s: OSState) => (s.settings.theme === 'auto' ? s.sysDark : s.settings.theme === 'dark')
/** 桌面可用区域（排除菜单栏与 Dock） */
export const workArea = (s: OSState) => { const d = s.settings.dockHide ? 6 : s.settings.dockSize + 24; return { x: 0, y: MENU_H, w: s.area.w, h: Math.max(200, s.area.h - MENU_H - d) } }
export function winRect(s: OSState, w: Win) {
  const a = workArea(s)
  if (w.full || w.immersive) return { x: 0, y: 0, w: s.area.w, h: s.area.h }
  const g = 6, hw = a.w / 2, hh = a.h / 2
  switch (w.snap) {
    case 'max': return { x: g, y: a.y + g, w: a.w - g * 2, h: a.h - g }
    case 'left': return { x: g, y: a.y + g, w: hw - g * 1.5, h: a.h - g }
    case 'right': return { x: hw + g / 2, y: a.y + g, w: hw - g * 1.5, h: a.h - g }
    case 'tl': return { x: g, y: a.y + g, w: hw - g * 1.5, h: hh - g }
    case 'tr': return { x: hw + g / 2, y: a.y + g, w: hw - g * 1.5, h: hh - g }
    case 'bl': return { x: g, y: a.y + hh + g / 2, w: hw - g * 1.5, h: hh - g / 2 }
    case 'br': return { x: hw + g / 2, y: a.y + hh + g / 2, w: hw - g * 1.5, h: hh - g / 2 }
  }
  // 只在渲染时约束，切换视角后窗口可回到原位
  const ww = Math.min(w.w, a.w), hh2 = Math.min(w.h, s.area.h - MENU_H - 8)
  return { w: ww, h: hh2, x: clamp(w.x, 60 - ww, a.w - 60), y: clamp(w.y, MENU_H, Math.max(MENU_H, s.area.h - 46)) }
}

const KEEP = ['settings', 'nodes', 'notices', 'installed', 'dock', 'icons', 'data', 'welcomed'] as const
const BASE_DOCK: AppId[] = ['finder', 'safari', 'notes', 'photos', 'music', 'maps', 'calendar', 'clock', 'vscode', 'terminal', 'paint', 'appstore', 'settings']

export function createOSStore(depth: number): StoreApi<OSState> {
  const st = createStore<OSState>((set, get) => ({
    depth, ready: false,
    area: { w: 1440, h: 900 },
    settings: { ...DEFAULTS, wallpaper: ['verse', 'verse', 'ember', 'aurora', 'graphite'][depth] ?? 'verse' },
    wins: [], focus: null, z: 1, launching: {},
    nodes: fs.defaultNodes('San', depth),
    clip: null, notices: [], toasts: [], panel: null, switcher: null, menu: null, dialog: null, snapHint: null,
    installed: [], dock: BASE_DOCK, icons: {}, data: {}, menus: {}, welcomed: false, tint: '#8f9cff',
    sysDark: typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches,

    set: (p) => set(p as any),
    conf: (p) => set((s) => ({ settings: { ...s.settings, ...p } })),
    t: (zh, en) => (get().settings.lang === 'en' ? en : zh),

    open(app, props = {}, forceNew = false) {
      const s = get(), def = appOf(app)
      if (!def) return ''
      if (def.ext && !s.installed.includes(app)) { s.open('appstore', { focusApp: app }); return '' }
      const mine = s.wins.filter((w) => w.app === app)
      if (mine.length && !forceNew && (!def.multi || !Object.keys(props).length)) {
        const w = mine.reduce((a, b) => (a.z > b.z ? a : b))
        if (Object.keys(props).length) set((q) => ({ wins: q.wins.map((x) => (x.id === w.id ? { ...x, props: { ...x.props, ...props, nonce: uid() } } : x)) }))
        get().focusWin(w.id)
        return w.id
      }
      const a = workArea(s), id = uid()
      const w = Math.min(def.w, a.w - 24), h = Math.min(def.h, a.h - 16)
      const n = s.wins.length % 7
      const x = clamp((a.w - w) / 2 + (n - 2) * 26, 8, Math.max(8, a.w - w - 8)), y = clamp(a.y + (a.h - h) / 2.6 + (n - 2) * 22, a.y + 6, Math.max(a.y + 6, a.y + a.h - h))
      const z = s.z + 1
      set({
        wins: [...s.wins, { id, app, title: s.t(def.zh, def.en), x, y, w, h, z, min: false, full: false, snap: null, immersive: false, props, born: performance.now() }],
        focus: id, z, panel: null, menu: null, launching: { ...s.launching, [app]: Date.now() },
      })
      return id
    },
    close(id) {
      set((s) => {
        const wins = s.wins.filter((w) => w.id !== id)
        const top = wins.filter((w) => !w.min).sort((a, b) => b.z - a.z)[0]
        const menus = { ...s.menus }; delete menus[id]
        return { wins, menus, focus: s.focus === id ? top?.id ?? null : s.focus }
      })
    },
    quit(app) { get().wins.filter((w) => w.app === app).forEach((w) => get().close(w.id)) },
    focusWin(id) {
      const s = get()
      if (!id) { if (s.focus) set({ focus: null }); return }
      const w = s.wins.find((x) => x.id === id)
      if (!w || (s.focus === id && !w.min && w.z === s.z)) return
      set({ focus: id, z: s.z + 1, wins: s.wins.map((x) => (x.id === id ? { ...x, z: s.z + 1, min: false } : x)) })
    },
    patch: (id, p) => set((s) => ({ wins: s.wins.map((w) => (w.id === id ? { ...w, ...p } : w)) })),
    minimize(id) {
      set((s) => {
        const top = s.wins.filter((w) => !w.min && w.id !== id).sort((a, b) => b.z - a.z)[0]
        return { wins: s.wins.map((w) => (w.id === id ? { ...w, min: true, full: false } : w)), focus: s.focus === id ? top?.id ?? null : s.focus }
      })
    },
    toggleFull(id) { set((s) => ({ wins: s.wins.map((w) => (w.id === id ? { ...w, full: !w.full } : w)) })); get().focusWin(id) },
    snapWin(id, snap) { get().patch(id, { snap, full: false }); get().focusWin(id) },
    activate(app) {
      const s = get(), mine = s.wins.filter((w) => w.app === app).sort((a, b) => b.z - a.z)
      if (!mine.length) { s.open(app); return }
      const vis = mine.filter((w) => !w.min)
      s.focusWin((vis[0] ?? mine[0]).id)
    },
    openNode(id) {
      const s = get(), n = s.nodes[id]
      if (!n) return
      switch (fs.kindOf(n)) {
        case 'dir': id === 'trash' ? s.open('trash') : s.open('finder', { dir: id }); break
        case 'image': s.open('photos', { node: id }); break
        case 'audio': s.open('music', { node: id }); break
        case 'video': s.open('quicktime', { node: id }); break
        case 'code': s.open('vscode', { node: id }); break
        case 'text': s.open('textedit', { node: id }); break
        default: s.ask({ title: s.t(`无法打开“${n.name}”`, `Can't open “${n.name}”`), body: s.t('没有可以打开此类型文件的软件。你仍可以在访达中将它导出。', 'No app can open this file type. You can still export it from Finder.'), cancel: null })
      }
    },
    fsDo(f) {
      try { return f(get().nodes) } catch (e) {
        if (!(e instanceof fs.FsError)) throw e
        get().ask({ title: get().t('操作无法完成', 'The operation can’t be completed'), body: e.message, icon: 'warn', cancel: null })
        return null
      }
    },
    put(name, parent, data) {
      return get().fsDo((ns) => { const [n, f] = fs.create(ns, parent, name, data); set({ nodes: n }); return f })
    },
    async importFile(f, parent) {
      const isText = /^text\/|json|javascript|xml/.test(f.type) || /\.(txt|md|html?|css|js|ts|json|csv|log)$/i.test(f.name)
      try {
        if (isText && f.size < 2e6) return get().put(f.name, parent, { content: await f.text(), mime: f.type || 'text/plain' })
        const id = `L${depth}:${uid()}`
        await blobPut(id, f)
        return get().put(f.name, parent, { blob: id, mime: f.type, size: f.size })
      } catch (e) {
        get().ask({ title: get().t('导入失败', 'Import failed'), body: String((e as Error)?.message ?? e), icon: 'warn', cancel: null })
        return null
      }
    },
    eraseNodes(ids) {
      const [n, blobs] = fs.remove(get().nodes, ids)
      set({ nodes: n })
      blobs.forEach((b) => blobDel(b).catch(() => {}))
    },
    paste(target) {
      const c = get().clip
      if (!c) return
      get().fsDo((ns) => {
        if (c.op === 'copy') set({ nodes: fs.copy(ns, c.ids, target)[0] })
        else set({ nodes: fs.move(ns, c.ids.filter((i) => ns[i]), target), clip: null })
      })
    },
    notify(app, title, body) {
      const n: Notice = { id: uid(), app, title, body, time: Date.now(), read: false }
      set((s) => ({ notices: [n, ...s.notices].slice(0, 40), toasts: s.settings.dnd ? s.toasts : [...s.toasts, n.id] }))
      if (!get().settings.dnd) { ding(); setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x !== n.id) })), 5200) }
    },
    ask: (d) => new Promise((resolve) => { get().dialog?.resolve(null); set({ dialog: { ...d, resolve: (v) => { set({ dialog: null }); resolve(v) } }, menu: null }) }),
    setData: (k, v) => set((s) => ({ data: { ...s.data, [k]: v } })),
  }))
  if (typeof matchMedia !== 'undefined') matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => st.setState({ sysDark: e.matches }))
  return st
}

export async function hydrateOS(st: StoreApi<OSState>) {
  const { depth } = st.getState(), k = `L${depth}:os`
  const v = await kvGet<Partial<OSState>>(k)
  if (v) st.setState({ ...v, settings: { ...st.getState().settings, ...v.settings } })
  const s0 = st.getState().settings
  if (depth === 1) setSystemVolume(s0.volume, s0.muted)
  st.setState({ ready: true })
  st.subscribe((s, p) => {
    if (KEEP.some((f) => s[f] !== p[f])) saveSoon(k, () => { const c = st.getState(); return Object.fromEntries(KEEP.map((f) => [f, c[f]])) })
    if (s.settings.volume !== p.settings.volume || s.settings.muted !== p.settings.muted) setSystemVolume(s.settings.volume, s.settings.muted)
  })
}
export const runningApps = (s: OSState) => [...new Set(s.wins.map((w) => w.app))]
export const allApps = (s: OSState) => APPS.filter((a) => !a.ext || s.installed.includes(a.id))
