/* Neon Rumble：原版只有键盘；为两名玩家各映射一套虚拟手柄。
   连招简化：L1=飞行道具（波动）、R1=升龙类突进、R2=超必杀、L2=投技 —— 通过自动搓招输出原版指令 */
;(() => {
  const nr = () => window.__neonRumble
  const K = [
    { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', light: 'KeyJ', heavy: 'KeyK', kick: 'KeyL', u: 'KeyU' },
    { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', light: 'Numpad1', heavy: 'Numpad2', kick: 'Numpad3', u: 'Numpad4' },
  ]
  const T = Room.native.setTimeout
  const step = (keys, on) => keys.forEach((k) => Room.key(k, on))
  const busy = [false, false]
  // 自动搓招：按原版 InputManager 识别的方向序列依次按键
  function motion(i, seq, atk) {
    if (busy[i]) return
    busy[i] = true
    const k = K[i], f = i === 0 ? k.right : k.left
    const M = { d: [k.down], df: [k.down, f], f: [f] }
    let t = 0
    for (const s of seq) { T(() => step(M[s], true), t); T(() => step(M[s], false), t + 30); t += 36 }
    T(() => { step(M[seq[seq.length - 1]], true); step(atk.map((a) => k[a]), true) }, t)
    T(() => { step(M[seq[seq.length - 1]], false); step(atk.map((a) => k[a]), false); busy[i] = false }, t + 60)
  }
  const fight = K.map((k, i) => ({
    up: k.up, down: k.down, left: k.left, right: k.right, a: k.kick, x: k.light, y: k.heavy, b: k.u,
    l1: (d) => d && motion(i, ['d', 'df', 'f'], ['light']),
    r1: (d) => d && motion(i, ['f', 'd', 'df'], ['heavy']),
    r2: (d) => d && motion(i, ['d', 'df', 'f', 'd', 'df', 'f'], ['heavy']),
    l2: [k.light, k.heavy], options: 'Escape',
  }))
  const sel = K.map((k) => ({ up: k.up, down: k.down, left: k.left, right: k.right, a: k.light, options: k.light, b: k.heavy, create: 'Escape' }))
  const title = { a: 'Enter', options: 'Enter', y: 'Digit2', x: 'Digit2' }
  const paused = { a: 'Escape', options: 'Escape', y: 'KeyR', x: 'KeyC', b: 'KeyQ' }
  const over = { a: 'Enter', options: 'Enter', x: 'KeyC', b: 'KeyQ' }
  const by = { fight, select: sel, vs: [{}, {}], title: [title], paused: [paused], over: [over] }
  let sent = null, auto = false
  Room.define({
    map: () => by[nr()?.state] || [{}],
    state: () => { const s = nr()?.state; return !s ? 'loading' : s === 'fight' || s === 'paused' ? 'playing' : s === 'over' ? 'over' : 'menu' },
    update() {
      const n = nr()
      if (!n) return
      // 从“双人”启动时直接进入双人选人
      if (!auto) { auto = true; if (Room.opts.players > 1) n.beginSelect('2p') }
      const e = n.engine
      if (n.state === 'over' && e && sent !== e) {
        sent = e
        Room.event('over', { win: e.matchWinner === e.p1, two: n.mode !== 'cpu', score: e.matchWinner === e.p1 ? 1 : 0 })
      }
    },
  })
  window.__nrEvent = (e) => { if (e.type === 'hit') Room.rumble(0.35, 0.5, 70); else if (e.type === 'ko') { Room.rumble(1, 1, 400); Room.event('ko', {}) } else if (e.type === 'super') Room.event('super', {}) }
})()
