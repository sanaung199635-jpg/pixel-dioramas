/* Pixel Pitch：保留其原生多手柄控制，虚拟手柄直接作为标准手柄输入 */
;(() => {
  const K = 'pixel-pitch-settings'
  let s = {}
  try { s = JSON.parse(localStorage.getItem(K) || '{}') } catch (e) {}
  const two = Room.opts.players > 1
  // 双人：默认 P1 主队、P2 客队；单人：P1 对电脑。之后仍可在 WHO'S PLAYING 画面调整
  s.sides = { pad0: -1, pad1: two ? 1 : 0, pad2: 0, pad3: 0 }
  s.music = false
  if (!s.halfIdx && s.halfIdx !== 0) s.halfIdx = 0
  localStorage.setItem(K, JSON.stringify(Object.assign({ hints: true, subtitles: true, commentary: true, home: 0, away: 1, level: 0, controls: 'modern', seenVersion: '9' }, s)))
  const P = (window.__pitch = {
    app: null, match: null,
    onEvent(e, m, cfg) {
      const side = (d) => cfg.humans.filter((h) => h.side === d).length
      const idx = m.teams.indexOf(e.team)
      if (e.type === 'goal') {
        if (cfg.practice) return
        const mine = side(idx) > 0
        Room.event('goal', { mine, team: idx })
        if (mine) Room.rumble(0.8, 0.6, 350)
      } else if (e.type === 'fulltime' && !cfg.practice) {
        const h = side(0) ? 0 : 1
        const a = m.teams[h].score, b = m.teams[1 - h].score
        Room.event('over', { win: a > b, score: a, against: b, humans: cfg.humans.length })
      }
    },
  })
  Room.define({ nativePad: true, map: {}, state: () => (P.match ? 'playing' : P.app ? 'menu' : 'loading') })
})()
