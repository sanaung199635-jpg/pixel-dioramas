// 3D 键帽 → 系统输入，以及全局快捷键。
import type { MacCtx } from '../machine/context'
import { KEYS } from '../three/keys'
import { clamp } from '../core/util'
import { allApps, runningApps, type Panel } from './store'
import { lock, pressPower } from './power'

const editable = (e: Element | null): e is HTMLElement => !!e && (e instanceof HTMLTextAreaElement || (e instanceof HTMLInputElement && !['range', 'checkbox', 'radio', 'color', 'button', 'file'].includes(e.type)) || (e as HTMLElement).isContentEditable)

export interface Mods { shift: boolean; caps: boolean; cmd: boolean; ctrl: boolean; alt: boolean }
const mods = new WeakMap<object, Mods>()
export const modsOf = (c: MacCtx) => { let m = mods.get(c.rig); if (!m) mods.set(c.rig, (m = { shift: false, caps: false, cmd: false, ctrl: false, alt: false })); return m }

let lastInput = new WeakMap<object, HTMLElement>()
export function trackFocus(c: MacCtx, el: HTMLElement) {
  const h = (e: FocusEvent) => { if (editable(e.target as Element)) lastInput.set(c.rig, e.target as HTMLElement) }
  el.addEventListener('focusin', h)
  return () => el.removeEventListener('focusin', h)
}
function target(c: MacCtx): HTMLElement {
  const root = c.rig.osEl!, s = c.os.getState(), a = document.activeElement as HTMLElement | null
  const scope = (s.dialog || s.panel ? root : (s.focus && root.querySelector<HTMLElement>(`[data-win="${s.focus}"]`))) || root
  if (a && a !== document.body && scope.contains(a)) return a
  const l = lastInput.get(c.rig)
  if (l && l.isConnected && scope.contains(l)) return l
  return scope.querySelector<HTMLElement>('textarea:not([disabled]),input[type=text],input:not([type]),[contenteditable=true]') ?? scope
}

export function systemKey(c: MacCtx, code: string): boolean {
  const s = c.os.getState(), v = s.settings
  const media = (a: string) => c.rig.osEl?.dispatchEvent(new CustomEvent('macverse-media', { detail: a }))
  switch (code) {
    case 'F1': s.conf({ brightness: clamp(v.brightness - 0.1, 0.15, 1) }); return true
    case 'F2': s.conf({ brightness: clamp(v.brightness + 0.1, 0.15, 1) }); return true
    case 'F3': s.set({ panel: s.panel === 'mission' ? null : 'mission' }); return true
    case 'F4': s.set({ panel: s.panel === 'spotlight' ? null : 'spotlight' }); return true
    case 'F5': s.conf({ kbLight: v.kbLight > 0.7 ? 0 : v.kbLight + 0.25 }); return true
    case 'F6': s.conf({ dnd: !v.dnd }); return true
    case 'F7': media('prev'); return true
    case 'F8': media('toggle'); return true
    case 'F9': media('next'); return true
    case 'F10': s.conf({ muted: !v.muted }); return true
    case 'F11': s.conf({ volume: clamp(v.volume - 0.08), muted: false }); return true
    case 'F12': s.conf({ volume: clamp(v.volume + 0.08), muted: false }); return true
  }
  return false
}

/** 点击 3D 键帽 */
export function typeKey(c: MacCtx, code: string) {
  if (code === 'Power') return pressPower(c)
  const m = modsOf(c)
  if (systemKey(c, code)) return
  if (code === 'CapsLock') { m.caps = !m.caps; return }
  if (code.startsWith('Shift')) { m.shift = !m.shift; return }
  if (code.startsWith('Meta')) { m.cmd = !m.cmd; return }
  if (code.startsWith('Control')) { m.ctrl = !m.ctrl; return }
  if (code.startsWith('Alt')) { m.alt = !m.alt; return }
  if (code === 'Fn') return
  const k = KEYS.find((x) => x.code === code)!
  const NAMED: Record<string, string> = { Escape: 'Escape', Backspace: 'Backspace', Tab: 'Tab', Enter: 'Enter', Space: ' ', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight', ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown' }
  const letter = /^Key/.test(code)
  const up = letter ? m.shift !== m.caps : m.shift
  const key = NAMED[code] ?? (letter ? (up ? k.label : k.label.toLowerCase()) : up ? k.shift! : k.label)
  const cmd = m.cmd || m.ctrl
  const t = target(c)
  if (document.activeElement !== t) t.focus?.({ preventScroll: true })
  const ev = new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true, shiftKey: m.shift, ctrlKey: cmd, altKey: m.alt })
  ;(ev as any).__virtual = true
  const go = t.dispatchEvent(ev)
  t.dispatchEvent(new KeyboardEvent('keyup', { key, code, bubbles: true }))
  const wasShift = m.shift
  m.shift = m.cmd = m.ctrl = m.alt = false
  if (!go) return
  if (cmd) { editCommand(c, { KeyC: 'copy', KeyX: 'cut', KeyV: 'paste', KeyA: 'selectAll', KeyZ: wasShift ? 'redo' : 'undo' }[code] as any); return }
  if (!editable(t)) return
  const input = t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement
  if (key.length === 1) document.execCommand('insertText', false, key)
  else if (key === 'Backspace') document.execCommand('delete')
  else if (key === 'Enter') {
    if (t instanceof HTMLInputElement) t.form?.requestSubmit()
    else document.execCommand(t instanceof HTMLTextAreaElement ? 'insertLineBreak' : 'insertParagraph')
  } else if (key === 'Tab' && t instanceof HTMLTextAreaElement) document.execCommand('insertText', false, '\t')
  else if (key.startsWith('Arrow')) {
    if (input) {
      const el = t as HTMLTextAreaElement, p = el.selectionStart ?? 0
      let n = p
      if (key === 'ArrowLeft') n = Math.max(0, p - 1)
      else if (key === 'ArrowRight') n = Math.min(el.value.length, p + 1)
      else {
        const ls = el.value.lastIndexOf('\n', p - 1) + 1, col = p - ls
        if (key === 'ArrowUp') n = ls === 0 ? 0 : Math.min(el.value.lastIndexOf('\n', ls - 2) + 1 + col, ls - 1)
        else { const e = el.value.indexOf('\n', p); if (e < 0) n = el.value.length; else { const e2 = el.value.indexOf('\n', e + 1); n = Math.min(e + 1 + col, e2 < 0 ? el.value.length : e2) } }
      }
      el.setSelectionRange(n, n)
    } else (getSelection() as any)?.modify('move', key === 'ArrowLeft' || key === 'ArrowUp' ? 'backward' : 'forward', key === 'ArrowUp' || key === 'ArrowDown' ? 'line' : 'character')
  }
}

export async function editCommand(c: MacCtx, cmd: 'copy' | 'cut' | 'paste' | 'selectAll' | 'undo' | 'redo' | 'delete') {
  if (!cmd) return
  const t = target(c)
  // 文件类软件自行处理复制粘贴
  if (!editable(t)) { c.rig.osEl?.dispatchEvent(new CustomEvent('macverse-edit', { detail: cmd })); return }
  if (document.activeElement !== t) t.focus({ preventScroll: true })
  if (cmd !== 'paste') { document.execCommand(cmd); return }
  try { const x = await navigator.clipboard.readText(); document.execCommand('insertText', false, x) } catch {
    const s = c.os.getState()
    s.ask({ title: s.t('无法读取剪贴板', 'Clipboard unavailable'), body: s.t('浏览器没有允许读取剪贴板，请直接按 Ctrl+V / ⌘V 粘贴。', 'The browser blocked clipboard access. Press Ctrl+V / ⌘V instead.'), cancel: null })
  }
}

/** 返回 true 表示已处理 */
export function shortcut(c: MacCtx, e: KeyboardEvent): boolean {
  const s = c.os.getState(), id = s.focus, w = s.wins.find((x) => x.id === id)
  const mod = e.ctrlKey || e.metaKey
  const togg = (p: Panel) => { s.set({ panel: s.panel === p ? null : p }); return true }
  if (s.switcher) {
    if (e.code === 'Backquote' || e.code === 'Tab' || e.code === 'ArrowRight') { s.set({ switcher: { ...s.switcher, i: (s.switcher.i + (e.shiftKey ? -1 : 1) + s.switcher.list.length) % s.switcher.list.length } }); return true }
    if (e.code === 'Escape') { s.set({ switcher: null }); return true }
  }
  if (mod && e.code === 'Space') return togg('spotlight')
  if (e.altKey && e.code === 'Backquote') {
    const list = runningApps(s).map((a) => ({ a, z: Math.max(...s.wins.filter((x) => x.app === a).map((x) => x.z)) })).sort((x, y) => y.z - x.z).map((x) => x.a)
    if (list.length) s.set({ switcher: { list, i: list.length > 1 ? 1 : 0 }, panel: null })
    return true
  }
  if (mod && e.altKey && w) {
    const m = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'max' } as const
    if (e.code in m) { s.snapWin(w.id, m[e.code as keyof typeof m]); return true }
    if (e.code === 'ArrowDown') { s.patch(w.id, { snap: null, full: false }); return true }
  }
  if (mod && !e.altKey && e.code === 'ArrowUp' && !editable(document.activeElement)) return togg('mission')
  if (mod && e.code === 'Comma') { s.open('settings'); return true }
  if (e.altKey && !mod) {
    if (e.code === 'KeyW' && w) { s.close(w.id); return true }
    if (e.code === 'KeyM' && w) { s.minimize(w.id); return true }
    if (e.code === 'KeyQ' && w) { s.quit(w.app); return true }
    if (e.code === 'KeyN' && w) { s.open(w.app, {}, true); return true }
    if (e.code === 'Enter' && w) { s.toggleFull(w.id); return true }
    if (e.code === 'KeyL') { lock(c); return true }
    if (e.code === 'KeyA') return togg('launchpad')
  }
  if (e.code === 'Escape') {
    if (s.menu) { s.set({ menu: null }); return true }
    if (s.dialog) { s.dialog.resolve(null); return true }
    if (s.panel) { s.set({ panel: null }); return true }
  }
  return false
}
export const keyup = (c: MacCtx, e: KeyboardEvent) => { const s = c.os.getState(); if (s.switcher && e.key === 'Alt') { const a = s.switcher.list[s.switcher.i]; s.set({ switcher: null }); s.activate(a) } }
export const appList = allApps
