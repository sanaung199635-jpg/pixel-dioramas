/* SAN GAME ROOM：Tower Game 页面外壳（替代原 index.html 中的 zepto 逻辑） */
(() => {
  const H = innerHeight, W = Math.ceil(H / 1.5)
  const T = window.__tower = { state: 'loading', score: 0, floors: 0, best: +(localStorage.getItem('tower.best') || 0), game: null }
  const $ = (i) => document.getElementById(i)
  document.getElementById('box').style.width = W + 'px'
  const option = {
    width: W, height: H, canvasId: 'canvas', soundOn: true,
    setGameScore(s) { T.score = s; $('sc').textContent = s },
    setGameSuccess(n) { T.floors = n; $('fl').textContent = n; Room.event('floor', { floors: n }) },
    setGameFailed(f) {
      Room.rumble(0.7, 0.4, 200)
      if (f < 3 || T.state === 'over') return
      T.state = 'over'
      T.best = Math.max(T.best, T.score); localStorage.setItem('tower.best', T.best)
      $('res').textContent = '得分 ' + T.score + '　层数 ' + T.floors + '　最佳 ' + T.best
      $('over').hidden = false
      Room.event('over', { score: T.score, floors: T.floors })
    },
  }
  const game = T.game = TowerGame(option)
  game.load(() => { game.init(); T.state = 'menu' }, () => {})
  T.start = () => { if (T.state !== 'menu') return; $('intro').hidden = true; T.state = 'playing'; setTimeout(game.start, 200) }
  T.drop = () => game.touchStartListener && game.touchStartListener()
})()
