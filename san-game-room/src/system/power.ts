// 主机电源时序与系统级动作。
import { room, setRoom, toast } from '../core/store'
import { host } from '../games/host'
import { sfx, unlock } from '../core/audio'
import { fire } from '../ach/trophies'
import { bump, flush } from '../core/db'
import { byId } from '../games/catalog'

let timers: number[] = []
const later = (ms: number, f: () => void) => { timers.push(setTimeout(f, ms) as unknown as number) }
const cancel = () => { timers.forEach(clearTimeout); timers = [] }
export const BOOT_MS = 4600

/** 主机启动会通过 HDMI-CEC 唤醒电视并切换输入源 */
export function powerOn(fast = false) {
  const s = room()
  if (s.power === 'on' || s.power === 'booting' || s.power === 'restarting') return
  cancel(); unlock(); sfx('power')
  if (s.power === 'sleep') {
    setRoom({ power: 'on', tvOn: true, tvInput: 'HDMI 1', screen: s.user ? 'home' : 'users', stack: [] })
    if (s.session) setRoom({ front: false })
    return
  }
  setRoom({ power: 'booting', bootT: performance.now(), tvOn: true, tvInput: 'HDMI 1', screen: 'users', stack: [], front: false, quick: false })
  later(fast ? 60 : BOOT_MS, () => { setRoom({ power: 'on' }); bump('boots'); fire('sys:boot') })
}
export function sleep() {
  if (room().power !== 'on') return
  cancel(); host.pause(); sfx('off'); void flush()
  setRoom({ power: 'sleep', quick: false, dialog: null, front: false })
  later(700, () => { if (room().tvInput === 'HDMI 1') setRoom({ tvOn: false }) })
}
export function shutdown(ask = true) {
  const s = room()
  if (s.power === 'off' || s.power === 'shutting') return
  const go = () => {
    cancel(); host.quit(); sfx('off'); void flush()
    setRoom({ power: 'shutting', quick: false, dialog: null, front: false, user: null })
    later(2200, () => setRoom({ power: 'off', screen: 'users', stack: [] })) // 电视保持开启，显示“无信号”
  }
  if (ask && s.session) confirm('关闭主机？', `《${byId(s.session.id).zh}》仍在运行。存档已自动保存在本机，但当前这一局的进度会结束。`, '关机', go)
  else go()
}
export function restart() {
  const go = () => {
    cancel(); host.quit(); sfx('off'); void flush()
    setRoom({ power: 'restarting', quick: false, dialog: null, front: false, user: null })
    later(2000, () => { setRoom({ power: 'booting', bootT: performance.now(), screen: 'users', stack: [] }); sfx('power'); later(BOOT_MS, () => { setRoom({ power: 'on' }); bump('boots') }) })
  }
  if (room().session) confirm('重新启动主机？', '正在运行的游戏会先保存并关闭。', '重新启动', go)
  else go()
}
/** 主机机身电源键 */
export function pressPower() { const p = room().power; if (p === 'on') sleep(); else if (p === 'off' || p === 'sleep') powerOn() }

export function confirm(title: string, text: string, ok: string, onOk: () => void, danger = false) {
  setRoom({ dialog: { title, text, ok, cancel: '取消', danger, onOk: () => { setRoom({ dialog: null }); onOk() } } })
}
/** 启动一款游戏（数字版或光盘版） */
export function play(id: string, players = 1, via: 'digital' | 'disc' = room().disc === id ? 'disc' : 'digital') {
  const s = room(), g = byId(id)
  if (s.power !== 'on') { toast('请先开启主机', 'power'); return }
  const go = () => { sfx('open'); setRoom({ front: true, quick: false, tvOn: true, tvInput: 'HDMI 1' }); host.launch(id, { players, via }) }
  if (s.session?.id === id && s.session.players === players && !s.session.error) { back2game(); return }
  if (s.session) confirm(`关闭《${byId(s.session.id).zh}》？`, `要启动《${g.zh}》，需要先关闭正在运行的游戏。存档会自动保留。`, '关闭并启动', go)
  else go()
}
export function back2game() { if (!room().session) return; sfx('ok'); setRoom({ front: true, quick: false }); host.resume() }
export function openQuick() { host.pause(); sfx('open'); setRoom({ quick: true }) }
export function closeQuick() { setRoom({ quick: false }); if (room().front) host.resume() }
export function goHome() { host.pause(); setRoom({ quick: false, front: false, screen: 'home', stack: [] }) }
export function quitGame() { sfx('back'); host.quit(); setRoom({ front: false, quick: false, screen: 'home', stack: [] }); void flush() }
export function pressPS() {
  const s = room()
  if (s.intro) return
  if (s.power === 'off' || s.power === 'sleep') { powerOn(); return }
  if (s.power !== 'on') return
  if (!s.tvOn || s.tvInput !== 'HDMI 1') { setRoom({ tvOn: true, tvInput: 'HDMI 1' }); return }
  if (!s.user) return
  if (s.dialog) return
  if (s.front && s.session) { if (s.quick) closeQuick(); else openQuick() }
  else if (s.quick) setRoom({ quick: false })
  else if (s.screen !== 'home') { sfx('back'); setRoom({ screen: 'home', stack: [] }) }
  else setRoom({ quick: true })
}
