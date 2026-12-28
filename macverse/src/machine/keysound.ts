import type { MacCtx } from './context'
import { useLayers } from './context'
import { keyClick } from '../core/sound'
/** 3D 展示模式下，真实键盘敲击时播放键帽声 */
export function bindKeySound(c: MacCtx) {
  const h = (e: KeyboardEvent) => { const m = c.machine.getState(); if (!e.repeat && !(e as any).__virtual && useLayers.getState().focus === c.depth && m.mode === 'showcase' && !m.intro && c.os.getState().settings.keySound) keyClick() }
  window.addEventListener('keydown', h)
  return () => window.removeEventListener('keydown', h)
}
