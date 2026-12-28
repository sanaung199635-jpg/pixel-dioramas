/* Antigravity：原版用鼠标移动；左摇杆/右摇杆驱动目标点，✕/R2 护盾，鼠标仍可用 */
;(() => {
  const g = () => window.__ag && window.__ag.gameState
  const start = (d) => { if (d && window.__ag) window.__ag.startGame() }
  const play = { a: 'Space', r2: 'Space', r1: 'Space' }
  const menu = { a: start, options: start }
  let was = false, combo = 0, close = 0
  Room.define({
    dom: true,
    map: () => (g()?.running ? play : menu),
    state: () => { const s = g(); return !s ? 'loading' : s.running ? 'playing' : was ? 'over' : 'menu' },
    update(pads, dt) {
      const s = g()
      if (!s) return
      if (s.running) {
        const p = pads[0], B = window.__ag.PLAY_BOUNDS
        const ax = Math.abs(p.a[0]) > 0.1 ? p.a[0] : Math.abs(p.a[2]) > 0.1 ? p.a[2] : p.b[15] - p.b[14]
        const ay = Math.abs(p.a[1]) > 0.1 ? p.a[1] : Math.abs(p.a[3]) > 0.1 ? p.a[3] : p.b[13] - p.b[12]
        if (ax || ay) {
          s.mouseTarget.x = Math.min(B.maxX, Math.max(B.minX, s.mouseTarget.x + ax * 17 * dt))
          s.mouseTarget.z = Math.min(B.maxZ, Math.max(B.minZ, s.mouseTarget.z + ay * 13 * dt))
        }
        if (s.nearMisses > close) { close = s.nearMisses; Room.rumble(0.2, 0.5, 60) }
      }
      if (was && !s.running && s.score > 0) { if (combo !== s) { Room.rumble(1, 1, 400); Room.event('over', { score: Math.floor(s.score), distance: Math.floor(s.distance || 0) }) } combo = s }
      if (s.running) { was = true; combo = 0; if (s.distance < 1) close = 0 }
    },
  })
})()
