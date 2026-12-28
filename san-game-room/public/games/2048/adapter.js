/* 2048：方向 → 滑动；□ 撤下重开；胜利后 ✕ 继续 */
;(() => {
  const g = () => window.__2048
  const click = (sel) => (d) => { if (d) { const e = document.querySelector(sel); e && e.click() } }
  const dir = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }
  const play = { ...dir, y: 'KeyR' }
  const over = { a: click('.retry-button'), options: click('.retry-button') }
  const won = { a: click('.keep-playing-button'), y: click('.retry-button') }
  let sent = false, win = false
  const cols = { 2: '#eee4da', 4: '#ede0c8', 8: '#f2b179', 16: '#f59563', 32: '#f67c5f', 64: '#f65e3b', 128: '#edcf72', 256: '#edcc61', 512: '#edc850', 1024: '#edc53f', 2048: '#edc22e' }
  Room.define({
    dom: true,
    map: () => { const x = g(); return !x ? {} : x.over ? over : x.won && x.keepPlaying !== true ? won : play },
    state: () => { const x = g(); return !x ? 'loading' : x.over ? 'over' : 'playing' },
    colors(ctx, w, h) {
      // 纯 DOM 游戏：按棋盘数据画出缩略色块供环境光使用
      ctx.fillStyle = '#efe4d4'; ctx.fillRect(0, 0, w, h)
      const x = g(); if (!x) return
      x.grid.eachCell((i, j, t) => { ctx.fillStyle = t ? cols[Math.min(2048, t.value)] : '#cdc1b4'; ctx.fillRect(w / 2 - 12 + i * 6, 9 + j * 6, 6, 6) })
    },
    update() {
      const x = g(); if (!x) return
      if (x.over && !sent) { sent = true; Room.event('over', { score: x.score }) }
      if (!x.over) sent = false
      if (x.won && !win) { win = true; Room.event('tile2048', { score: x.score }) }
    },
  })
  addEventListener('DOMContentLoaded', () => Room.fit(document.querySelector('.container'), 500, 700, { padY: 30 }))
})()
