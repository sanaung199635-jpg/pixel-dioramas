/* Pixel Hop Twins：手柄 → 键盘 */
;(() => {
  const g = () => window.__twins
  const play = { left: 'ArrowLeft', right: 'ArrowRight', a: 'Space', du: 'Space', options: 'KeyP' }
  const other = { a: 'Enter', options: 'Enter', x: 'Enter' }
  const pause = { a: 'KeyP', options: 'KeyP' }
  let last = ''
  Room.define({
    map: () => { const s = g()?._state; return s === 'playing' ? play : s === 'paused' ? pause : other },
    state: () => { const s = g()?._state; return !s ? 'loading' : s === 'playing' || s === 'paused' || s === 'dead' ? 'playing' : s === 'gameOver' ? 'over' : 'menu' },
    update() {
      const x = g(), s = x && x._state
      if (!s || s === last) return
      if (s === 'levelComplete') Room.event('level', { level: x._levelIndex + 1, score: x._score })
      if (s === 'dead') Room.rumble(0.7, 0.5, 200)
      if (s === 'gameOver') { if (x._victory) Room.event('level', { level: x._levelIndex + 1 }); Room.event('over', { score: x._score, win: !!x._victory }) }
      last = s
    },
  })
})()
