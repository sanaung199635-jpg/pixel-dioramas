/* Avalanche Run：手柄 → 键盘；左摇杆转向、下=俯冲/抓板、上=刹车、✕ 跳跃 */
;(() => {
  const g = () => window.avalanche
  const steer = { left: 'ArrowLeft', right: 'ArrowRight' }
  const play = { ...steer, down: 'ArrowDown', r2: 'ArrowDown', up: 'ArrowUp', l2: 'ArrowUp', a: 'Space', options: 'KeyP' }
  const menu = { a: 'Space', options: 'Space', y: 'KeyH', b: 'KeyH', x: 'KeyG' }
  const pause = { a: 'KeyP', options: 'KeyP', x: 'KeyG' }
  const over = { a: 'Enter', options: 'Enter' }
  let sent = null, named = null
  Room.define({
    map: () => { const s = g()?.state; return s === 'playing' ? play : s === 'paused' ? pause : s === 'over' || s === 'naming' ? over : menu },
    state: () => { const s = g()?.state; return !s ? 'loading' : s === 'playing' || s === 'paused' ? 'playing' : s === 'buried' ? 'playing' : s === 'over' || s === 'naming' ? 'over' : 'menu' },
    update() {
      const a = g()
      if (!a) return
      // 上榜时自动填入用户名，按 ✕ 直接再来一局
      if (a.state === 'naming' && named !== a) { named = a; a.playerName = 'SAN'; a.commitName() }
      if (a.state === 'over' && sent !== a) { sent = a; Room.event('over', { score: a.score, meters: a.meters }) }
    },
  })
})()
