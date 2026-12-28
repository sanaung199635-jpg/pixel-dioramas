/* Radius Raid：左摇杆移动，右摇杆瞄准并自动开火；菜单用虚拟指针 */
;(() => {
  const S = () => window.$ && $.state
  const move = { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' }
  const fire = (d) => { $.mouse.down = d ? 1 : 0 }
  const play = { ...move, r2: fire, a: fire, options: 'KeyP' }
  const press = (d) => Room.cursor.press(d)
  const menu = { a: press, r2: press, options: press }
  const rect = () => $.cfg.getBoundingClientRect()
  let ang = 0, sent = false, menuState = ''
  const BUTTONS = { up: -1, down: 1 }
  function hop(dir) {
    // 方向键在按钮之间跳转指针
    const l = $.buttons.map((b) => ({ x: b.cx ?? (b.sx + b.ex) / 2, y: b.cy ?? (b.sy + b.ey) / 2 })).sort((a, b) => a.y - b.y)
    if (!l.length) return
    const r = rect(), k = r.width / $.cw
    const cy = (Room.cursor.y - r.top) / k
    const c = dir > 0 ? l.find((b) => b.y > cy + 4) || l[0] : [...l].reverse().find((b) => b.y < cy - 4) || l[l.length - 1]
    Room.cursor.show(true); Room.cursor.to(r.left + c.x * k, r.top + c.y * k)
  }
  menu.up = (d) => d && hop(BUTTONS.up); menu.down = (d) => d && hop(BUTTONS.down)
  Room.define({
    dom: false, keepCursor: false,
    map: () => (S() === 'play' ? play : menu),
    state: () => { const s = S(); return !s ? 'loading' : s === 'play' || s === 'pause' ? 'playing' : s === 'gameover' ? 'over' : 'menu' },
    update(pads, dt) {
      const s = S(); if (!s) return
      const p = pads[0]
      if (s === 'play') {
        if (Room.cursor.shown) Room.cursor.show(false)
        const m = Math.hypot(p.a[2], p.a[3])
        if (m > 0.3) {
          ang = Math.atan2(p.a[3], p.a[2])
          // 准星绕主角放置，推杆即开火
          $.mouse.sx = $.hero.x + $.screen.x + Math.cos(ang) * 150; $.mouse.sy = $.hero.y + $.screen.y + Math.sin(ang) * 150
          $.mouse.ax = $.mouse.sx + $.cOffset.left; $.mouse.ay = $.mouse.sy + $.cOffset.top
          $.mouse.down = 1; this.auto = true
        } else if (this.auto) { this.auto = false; $.mouse.down = p.b[7] > 0.35 || p.b[0] > 0.5 ? 1 : 0 }
        sent = false
      } else {
        Room.cursor.stick(p.a[0], p.a[1], dt, 1300)
        if (s !== menuState && p.on) { Room.cursor.y = 0; hop(1); menuState = s }
      }
      if (s === "play") menuState = s
      if (s === 'gameover' && !sent) { sent = true; Room.rumble(1, 1, 400); Room.event('over', { score: $.score, level: $.level.current + 1, kills: $.level.kills }) }
    },
  })
  Room.when(() => window.$ && $.cw, () => Room.fit(document.getElementById('wrap'), $.cw, $.ch))
})()
