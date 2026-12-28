/* T-Rex Runner：✕/上 跳跃，下 蹲下 */
;(() => {
  const r = () => window.Runner && Runner.instance_
  const m = { a: 'Space', du: 'Space', options: 'Space', down: 'ArrowDown', b: 'ArrowDown' }
  let crashed = false
  Room.define({
    fps: 60, map: m, keyTarget: () => document,
    state: () => { const x = r(); return !x ? 'loading' : x.crashed ? 'over' : x.playing || x.activated ? 'playing' : 'menu' },
    update() {
      const x = r(); if (!x) return
      const tip = document.getElementById('tip')
      if (tip) { tip.textContent = x.crashed ? '按 ✕ 再跑一次' : '按 ✕ 起跑'; tip.style.visibility = x.playing || (x.activated && !x.crashed) ? 'hidden' : 'visible' }
      if (x.crashed && !crashed) { Room.rumble(0.8, 0.6, 200); const best = Math.max(+(localStorage.getItem('trex.best') || 0), Math.round(x.distanceMeter.getActualDistance(Math.ceil(x.distanceRan)))); localStorage.setItem('trex.best', best); Room.event('over', { score: Math.round(x.distanceMeter.getActualDistance(Math.ceil(x.distanceRan))) }) }
      crashed = x.crashed
    },
  })
  Room.when(() => document.querySelector('.interstitial-wrapper') && r(), () => {
    Room.fit(document.querySelector('.interstitial-wrapper'), 600, 150, { padX: 60 })
    const b = +(localStorage.getItem('trex.best') || 0)
    if (b) { const x = r(); x.highestScore = b / 0.025; x.distanceMeter.setHighScore(x.highestScore) }
  })
})()
