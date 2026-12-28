/* Tower Game：单键玩法，任意主键放下楼层 */
;(() => {
  const T = () => window.__tower
  const drop = (d) => { if (d) T().drop() }
  const play = { a: drop, x: drop, r2: drop, down: drop }
  const menu = { a: (d) => d && T().start(), options: (d) => d && T().start() }
  const over = { a: (d) => d && Room.event('restart', {}), options: (d) => d && Room.event('restart', {}) }
  Room.define({
    fps: 60, dom: true,
    map: () => { const s = T()?.state; return !s ? {} : s === 'playing' ? play : s === 'over' ? over : menu },
    state: () => T()?.state || 'loading',
  })
})()
