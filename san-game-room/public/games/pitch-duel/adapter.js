/* Pitch Duel：双人各一只手柄；菜单用手柄高亮导航 */
;(() => {
  const K = 'pitchduel.settings'
  let s = {}
  try { s = JSON.parse(localStorage.getItem(K) || '{}') } catch (e) {}
  if (Room.opts.players) s.mode = Room.opts.players > 1 ? '2p' : 'bot'
  localStorage.setItem(K, JSON.stringify(Object.assign({ level: 'easy' }, s)))
  const P = () => window.__pitch
  const $ = (i) => document.getElementById(i)
  const fight = [
    { left: 'KeyA', right: 'KeyD', a: 'KeyW', du: 'KeyW', x: 'KeyS', b: 'KeyE', r2: 'KeyS', y: 'KeyQ', r1: 'KeyQ', options: 'KeyP' },
    { left: 'ArrowLeft', right: 'ArrowRight', a: 'ArrowUp', du: 'ArrowUp', x: 'ArrowDown', r2: 'ArrowDown', b: 'Slash', y: 'Period', r1: 'Period', options: 'KeyP' },
  ]
  const open = () => ['menu', 'pauseOv', 'overOv'].map($).find((e) => e && !e.hidden)
  const nav = Room.nav(open)
  const menu = { ...nav.map, options: (d) => { if (d) { const o = open(); if (o) o.querySelector('.play').click() } } }
  let cur = null
  Room.define({
    dom: true,
    map: () => (open() ? menu : fight),
    state: () => { const G = P()?.G; return !G ? 'loading' : !$('menu').hidden ? 'menu' : !$('overOv').hidden ? 'over' : G.demo ? 'menu' : 'playing' },
    update() { const o = open(); if (o !== cur) { cur = o; if (o) nav.focus(o.querySelector('.play')) } },
  })
  window.__duelEvent = (n, d) => {
    const two = P().settings.mode === '2p'
    if (n === 'goal') { Room.rumble(0.8, 0.8, 350); Room.event('goal', { mine: d.side === 0 || two }) } else Room.event('over', { win: d.w === 0, two, score: d.score[0], against: d.score[1] })
  }
})()
