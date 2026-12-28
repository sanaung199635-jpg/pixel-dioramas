/* Astray：模拟摇杆直接驱动小球（保留摇杆幅度） */
;(() => {
  let load = +(localStorage.getItem('astray.dim') || 11)
  window.__astrayWin = () => { localStorage.setItem('astray.dim', mazeDimension); Room.rumble(0.4, 0.6, 250); Room.event('level', { level: (mazeDimension - 1) / 2 - 5, score: (mazeDimension - 1) / 2 - 5 }) }
  Room.define({
    fps: 60, dom: true, map: {},
    redraw() { if (typeof camera !== 'undefined' && camera) renderer.render(scene, camera) },
    state: () => (typeof gameState === 'undefined' || !gameState ? 'loading' : 'playing'),
    update(pads) {
      if (load && typeof gameState !== 'undefined' && gameState === 'initialize') { mazeDimension = load; load = 0 }
      const p = pads[0]
      let x = Math.abs(p.a[0]) > 0.12 ? p.a[0] : p.b[15] - p.b[14], y = Math.abs(p.a[1]) > 0.12 ? -p.a[1] : p.b[12] - p.b[13]
      if (x || y) keyAxis = [x, y]
    },
  })
})()
