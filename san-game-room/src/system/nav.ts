// 将虚拟手柄事件分发到系统界面；游戏在前台时按键直接进入游戏。
import { hub } from '../input/hub'
import { host } from '../games/host'
import { room, setRoom } from '../core/store'
import { navigate } from './focus'
import { pressPS } from './power'
import { takeShot } from '../core/shot'

export function startNav() {
  hub.nav = (b) => {
    const s = room()
    if (s.intro) { if (b === 'options' || b === 'b' || b === 'ps') setRoom({ introT: 1e9 }); else if (b === 'a') setRoom({ introPlaying: !s.introPlaying }); return }
    if (b === 'ps') { pressPS(); return }
    if (s.power !== 'on' || !s.tvOn || s.tvInput !== 'HDMI 1') return
    if (b === 'create') { void takeShot('tv'); return }
    if (s.front && s.session && !s.quick && !s.dialog && !s.session.error) return
    navigate(b)
  }
  // iframe 获得焦点后，键盘事件由游戏转发回来
  host.onKey = (m) => hub.key(m.code, m.down, { repeat: m.repeat, ctrl: m.ctrl, alt: m.alt, meta: m.meta })
}
