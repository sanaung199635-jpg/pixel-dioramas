// 实体光盘流程：拿起 → 打开 → 取出 → 放入光驱 → 自动吸入 → 读取 → 电视显示对应游戏。3D 场景只负责表现，时序在这里。
import { room, setRoom, toast, useRoom } from './store'
import { sfx, unlock } from './audio'
import { confirm, powerOn, quitGame } from '../system/power'
import { fire } from '../ach/trophies'
import { byId } from '../games/catalog'

export const READ_MS = 2600, SUCK_MS = 1500
let t1 = 0, t2 = 0, pending: string | null = null
export function pickBox(id: string) {
  const s = room()
  if (s.intro || s.discPhase === 'loading') return
  unlock(); sfx('box')
  if (s.disc === id) { toast('这张光盘在主机里，盒子是空的', 'disc'); return }
  setRoom({ held: id, discPhase: 'hand', boxFlip: false, panel: null, ...(s.view === 'sofa' || s.view === 'teardown' ? { view: 'free' as const } : {}) })
}
export const flipBox = () => { sfx('tick'); setRoom({ boxFlip: !room().boxFlip }) }
export function openBox() { const s = room(); if (!s.held || (s.discPhase !== 'hand' && s.discPhase !== 'open')) return; sfx('box'); setRoom({ discPhase: s.discPhase === 'open' ? 'hand' : 'open', boxFlip: false }) }
export function takeDisc() { if (room().held && (room().discPhase === 'open' || room().discPhase === 'hand')) { sfx('click'); setRoom({ discPhase: 'disc', boxFlip: false }) } }
export function putBack() { const s = room(); if (!s.held || s.discPhase === 'loading') return; sfx('box'); setRoom({ held: null, boxFlip: false, discPhase: s.disc ? 'inside' : 'shelf' }) }
export function insert(id = room().held) {
  const s = room()
  if (!id || s.discPhase === 'loading') return
  clearTimeout(t1); clearTimeout(t2); unlock()
  if (s.session?.via === 'disc') quitGame()
  sfx('insert'); setRoom({ held: id, discPhase: 'loading', disc: null, discReading: false, boxFlip: false })
  if (s.power === 'off' || s.power === 'sleep') powerOn()
  t1 = setTimeout(() => {
    setRoom({ held: null, disc: id, discPhase: 'inside', discReading: true }); sfx('seek'); setTimeout(() => sfx('seek'), 900)
    t2 = setTimeout(() => ready(id), READ_MS) as unknown as number
  }, SUCK_MS) as unknown as number
}
function ready(id: string) {
  if (room().disc !== id) return
  const s = room()
  if (s.power === 'booting' || s.power === 'restarting') { t2 = setTimeout(() => ready(id), 400) as unknown as number; return }
  setRoom({ discReading: false })
  fire('sys:disc')
  toast(`光盘已就绪：《${byId(id).zh}》`, 'disc')
  if (s.power !== 'on' || (s.front && s.session)) return
  if (s.user) show(id); else pending = id
}
const show = (id: string) => setRoom({ tvOn: true, tvInput: 'HDMI 1', screen: 'detail', detail: id, stack: ['home'], front: false, quick: false })
useRoom.subscribe((s, p) => { if (s.user && !p.user && pending) { const id = pending; pending = null; if (s.disc === id) setTimeout(() => show(id), 350) } })
/** 弹出键：游戏运行时先提示保存与退出 */
export function eject() {
  const s = room()
  if (!s.disc || s.discPhase === 'loading') { sfx('deny'); toast(s.disc ? '光驱正忙' : '光驱里没有光盘', 'eject'); return }
  const id = s.disc, go = () => {
    clearTimeout(t2); pending = null
    if (room().session?.via === 'disc') quitGame()
    sfx('eject'); setRoom({ disc: null, discReading: false, held: id, discPhase: 'disc' })
    if (room().view !== 'free') setTimeout(() => { if (room().held === id && room().discPhase === 'disc') putBack() }, 1800)
    toast(`已弹出《${byId(id).zh}》`, 'eject')
  }
  if (s.session?.via === 'disc') confirm('弹出光盘？', `《${byId(id).zh}》正在运行。存档会先保存到本机，然后退出游戏并弹出光盘。`, '保存并弹出', go)
  else go()
}
