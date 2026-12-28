/* Rusted Cannon：手柄 → 键盘 */
;(() => {
  const S = () => window.RUSTED_CANNON?.room.State
  const dir = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }
  const play = { ...dir, x: 'KeyZ', r2: 'KeyZ', a: 'KeyX', b: 'KeyC', r1: 'KeyC', options: 'Escape' }
  const menu = { ...dir, a: 'Enter', options: 'Enter', b: 'Escape' }
  const brief = { a: 'Enter', options: 'Enter', x: 'Enter' }
  const pause = { a: 'Escape', options: 'Escape', b: 'Escape', y: 'KeyO' }
  let hp = null, last = ''
  Room.define({
    map: () => { const m = S()?.mode; return m === 'PLAY' ? play : m === 'BRIEF' || m === 'CLEAR' || m === 'ENDING' ? brief : m === 'PAUSE' ? pause : menu },
    state: () => { const m = S()?.mode; return !m ? 'loading' : m === 'PLAY' || m === 'PAUSE' ? 'playing' : m === 'GAMEOVER' || m === 'ENDING' ? 'over' : 'menu' },
    update() {
      const s = S()
      if (!s) return
      const h = s.player && s.player.hp
      if (hp != null && h != null && h < hp) Room.rumble(0.8, 0.5, 160)
      hp = h
      if (s.mode !== last) {
        if (s.mode === 'CLEAR') Room.event('level', { level: s.mission + 1, score: s.score })
        if (s.mode === 'GAMEOVER') Room.event('over', { score: s.score })
        if (s.mode === 'ENDING') Room.event('over', { score: s.score, win: true })
        last = s.mode
      }
    },
  })
})()
