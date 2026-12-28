/* Q1K3：双摇杆 FPS。右摇杆 = 鼠标增量，R2 射击，✕/L2 跳，L1/R1 换枪；鼠标在全屏时仍可直接转向 */
;(() => {
  let on = false, hp = 100
  const start = (d) => { if (d && !on) { const e = document.getElementById('g'); if (e && e.onclick) { on = true; e.onclick() } } }
  const btn = (i) => (d) => { keys[i] = d ? 1 : 0 }
  const play = { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', a: btn(9), l2: btn(9), r2: btn(7), x: btn(7), l1: (d) => d && (keys[5] = 1), r1: (d) => d && (keys[6] = 1), y: (d) => d && (keys[6] = 1) }
  const menu = { a: start, options: start }
  const curve = (v) => Math.sign(v) * Math.pow(Math.max(0, Math.abs(v) - 0.1) / 0.9, 1.8)
  Room.define({
    fps: 0, dom: true,
    map: () => (on ? play : menu),
    state: () => (typeof game_load === 'undefined' ? 'loading' : on ? (typeof game_entity_player !== 'undefined' && game_entity_player && game_entity_player._health <= 0 ? 'over' : 'playing') : 'menu'),
    update(pads, dt) {
      if (!on || typeof game_entity_player === 'undefined' || !game_entity_player) return
      const p = pads[0]
      const k = (3.4 * dt) / (0.00015 * (+document.getElementById('m').value || 10))
      mouse_x += curve(p.a[2]) * k
      mouse_y += curve(p.a[3]) * k * 0.62
      const h = game_entity_player._health
      if (h < hp) Room.rumble(0.7, 0.7, 140)
      hp = h
    },
  })
})()
