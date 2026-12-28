import type { MacCtx } from '../machine/context'
import { chime } from '../core/sound'

const timers = new WeakMap<object, number[]>()
const later = (c: MacCtx, ms: number, f: () => void) => { const l = timers.get(c.machine) ?? []; l.push(window.setTimeout(f, ms)); timers.set(c.machine, l) }
const cancel = (c: MacCtx) => { timers.get(c.machine)?.forEach(clearTimeout); timers.set(c.machine, []) }

export const BOOT_MS = 3400
export function powerOn(c: MacCtx) {
  cancel(c)
  chime()
  c.machine.setState({ power: 'boot' })
  later(c, BOOT_MS, () => c.machine.setState({ power: 'login' }))
}
const clearUI = (c: MacCtx) => c.os.setState({ panel: null, menu: null, switcher: null, dialog: null })
export function login(c: MacCtx) {
  c.machine.setState({ power: 'desktop', resume: 'desktop' })
  const s = c.os.getState()
  if (!s.welcomed) {
    later(c, 900, () => { c.os.getState().notify('finder', `Welcome back, ${s.settings.userName}.`, s.t('打开 Safari 并输入 macverse.local，看看电脑里的电脑。', 'Open Safari and type macverse.local to find a computer within this computer.')) })
    c.os.setState({ welcomed: true })
  }
}
export function lock(c: MacCtx) { clearUI(c); c.machine.setState({ power: 'locked' }) }
export function sleep(c: MacCtx) {
  const m = c.machine.getState()
  if (m.power === 'off' || m.power === 'sleep') return
  cancel(c); clearUI(c)
  c.machine.setState({ resume: m.power === 'desktop' || m.power === 'locked' ? m.power : 'login', power: 'sleep' })
}
export function wake(c: MacCtx) { c.machine.setState((s) => ({ power: s.resume })) }
const closeAll = (c: MacCtx) => c.os.setState({ wins: [], focus: null, menus: {} })
export function restart(c: MacCtx) {
  cancel(c); clearUI(c)
  c.machine.setState({ power: 'restart' })
  later(c, 1500, () => { closeAll(c); powerOn(c) })
}
export function shutdown(c: MacCtx) {
  cancel(c); clearUI(c)
  c.machine.setState({ power: 'shutdown' })
  later(c, 1500, () => { closeAll(c); c.machine.setState({ power: 'off', mode: c.machine.getState().mode === 'operate' ? 'showcase' : c.machine.getState().mode }) })
}
/** 短按电源键 */
export function pressPower(c: MacCtx) {
  const p = c.machine.getState().power
  if (p === 'off') powerOn(c)
  else if (p === 'sleep') wake(c)
  else if (p === 'login' || p === 'locked') login(c)
  else if (p === 'desktop') lock(c)
}
