/* SAN GAME ROOM 游戏运行时（在每款游戏自身脚本之前加载）
 * - 游戏运行在 sandbox="allow-scripts" 的 iframe（不透明源）里，本文件负责与宿主通信
 * - 统一冻结/恢复时间、音频；存档改由宿主保存；手柄、键盘、鼠标全部由宿主的虚拟手柄驱动
 * 宿主 → 游戏：{sgr,t:'pads'|'pause'|'resume'|'volume'|'shot'|'restart'|'opts'}
 * 游戏 → 宿主：{sgr,t:'boot'|'ready'|'status'|'event'|'save'|'colors'|'fps'|'rumble'|'key'|'shot'|'error'} */
(function () {
  'use strict'
  const host = window.parent
  const standalone = host === window
  let cfg = {}
  try { cfg = JSON.parse(window.name || '{}') || {} } catch (e) { cfg = {} }
  const post = (t, d) => { if (!standalone) host.postMessage(Object.assign({ sgr: 1, id: cfg.id, run: cfg.run, t }, d), '*') }

  /* ---------- 时间：暂停时整体冻结 ---------- */
  const nPerf = performance.now.bind(performance)
  const NDate = Date
  const nDate = NDate.now.bind(NDate)
  const nRaf = window.requestAnimationFrame.bind(window)
  const nSetT = window.setTimeout.bind(window), nClrT = window.clearTimeout.bind(window)
  const nSetI = window.setInterval.bind(window), nClrI = window.clearInterval.bind(window)
  let paused = false, pausedAt = 0, pausedSum = 0
  const vnow = () => (paused ? pausedAt : nPerf()) - pausedSum
  const vdate = () => Math.floor(nDate() - pausedSum - (paused ? nPerf() - pausedAt : 0))
  performance.now = vnow
  window.Date = new Proxy(NDate, {
    construct: (T, a) => (a.length ? new T(...a) : new T(vdate())),
    apply: () => new NDate(vdate()).toString(),
    get: (T, k) => (k === 'now' ? vdate : Reflect.get(T, k)),
  })

  const timers = new Map()
  let tid = 1e6
  const arm = (t) => { t.start = nPerf(); t.n = nSetT(() => { timers.delete(t.id); t.fn.apply(window, t.a) }, t.left) }
  window.setTimeout = (fn, ms, ...a) => {
    if (typeof fn !== 'function') return 0
    const t = { id: ++tid, fn, a, left: Math.max(0, +ms || 0) }
    timers.set(t.id, t)
    if (!paused) arm(t)
    return t.id
  }
  window.setInterval = (fn, ms, ...a) => {
    if (typeof fn !== 'function') return 0
    const id = ++tid
    timers.set(id, { id, iv: nSetI(() => { if (!paused) fn.apply(window, a) }, ms) })
    return id
  }
  window.clearTimeout = window.clearInterval = (id) => {
    const t = timers.get(id)
    if (!t) return
    if (t.iv !== undefined) nClrI(t.iv); else nClrT(t.n)
    timers.delete(id)
  }

  /* ---------- 帧循环 ---------- */
  let queue = new Map(), rid = 0, lastPump = 0, frames = 0, fpsAt = 0, worst = 0, prevTs = 0, lastT = -1
  const post_ = [] // 渲染后任务
  window.requestAnimationFrame = (fn) => { queue.set(++rid, fn); return rid }
  window.cancelAnimationFrame = (id) => { queue.delete(id) }
  // 启动瞬间画面可能还没有尺寸（0×0）：尺寸到位后补发几次 resize，防止游戏在初始化前错过通知而一直黑屏
  let seenW = innerWidth, seenH = innerHeight, again = seenW && seenH ? 0 : 3
  function fit() {
    if (innerWidth !== seenW || innerHeight !== seenH) { seenW = innerWidth; seenH = innerHeight; again = 3 }
    if (again && seenW && seenH && frames % 12 === 6) { again--; window.dispatchEvent(new Event('resize')) }
  }
  function pump(ts) {
    nRaf(pump)
    if (paused) { prevTs = 0; return }
    const cap = adapter.fps
    if (cap) {
      const step = 1000 / cap
      if (ts - lastPump < step - 1.2) return
      lastPump = ts - lastPump > step * 3 ? ts : lastPump + step
    }
    if (prevTs) worst = Math.max(worst, ts - prevTs)
    prevTs = ts
    const t = vnow()
    if (t <= lastT) return // 时间没有前进（刚恢复的那一帧）：跳过，避免游戏里出现除以 0
    lastT = t
    try { fit() } catch (e) { fail(e) }
    try { tick(t) } catch (e) { fail(e) }
    const q = queue
    queue = new Map()
    for (const fn of q.values()) { try { fn(t) } catch (e) { fail(e) } }
    try { afterFrame(ts) } catch (e) { fail(e) }
    frames++
    if (ts - fpsAt >= 1000) {
      post('fps', { fps: Math.round((frames * 1000) / (ts - fpsAt)), worst: Math.round(worst) })
      fpsAt = ts; frames = 0; worst = 0
    }
  }
  nRaf(pump)

  /** 暂停时以冻结的时间戳重绘一帧（WebGL 画布在合成后会被清空，截图前需要重画） */
  function step() { // 重画时固定随机数：灯光闪烁等随机效果不应让暂停画面发生变化
    if (adapter.redraw) { try { adapter.redraw() } catch (e) { fail(e) } return } // 按帧推进的游戏：只重画，不多走一步
    const t = vnow(), q = queue, rnd = Math.random; queue = new Map(); Math.random = () => 0.5
    try { for (const fn of q.values()) { try { fn(t) } catch (e) { fail(e) } } } finally { Math.random = rnd }
  }

  let errs = 0
  function fail(e) {
    if (errs++ < 12) post('error', { message: String((e && e.message) || e), stack: String((e && e.stack) || '').slice(0, 700) })
    console.error(e)
  }
  window.addEventListener('error', (e) => { if (e.message) { if (errs++ < 12) post('error', { message: e.message, stack: (e.filename || '') + ':' + e.lineno }) } })
  window.addEventListener('unhandledrejection', (e) => fail(e.reason))

  /* ---------- 存储：不透明源没有 localStorage，用内存 + 宿主持久化 ---------- */
  function store(init, persist) {
    const m = new Map(Object.entries(init || {}))
    let dirty = false
    const flush = () => { if (dirty) return; dirty = true; nSetT(() => { dirty = false; post('save', { data: Object.fromEntries(m) }) }, 120) }
    // 继承 Storage.prototype：兼容给 Storage 扩展方法的老游戏
    const api = Object.create(Storage.prototype)
    Object.assign(api, {
      getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null),
      setItem: (k, v) => { m.set(String(k), String(v)); persist && flush() },
      removeItem: (k) => { m.delete(String(k)); persist && flush() },
      clear: () => { m.clear(); persist && flush() },
      key: (i) => [...m.keys()][i] ?? null,
    })
    return new Proxy(api, {
      get: (t, k) => (k === 'length' ? m.size : k in t ? t[k] : typeof k === 'string' && m.has(k) ? m.get(k) : undefined),
      set: (t, k, v) => { api.setItem(k, v); return true },
      deleteProperty: (t, k) => { api.removeItem(k); return true },
      has: (t, k) => k in t || m.has(k),
      ownKeys: () => [...m.keys()],
      getOwnPropertyDescriptor: (t, k) => (m.has(k) ? { value: m.get(k), enumerable: true, configurable: true, writable: true } : undefined),
    })
  }
  const ls = store(cfg.save, true)
  Object.defineProperty(window, 'localStorage', { configurable: true, get: () => ls })
  const ss = store({}, false)
  Object.defineProperty(window, 'sessionStorage', { configurable: true, get: () => ss })
  try { Object.defineProperty(document, 'cookie', { configurable: true, get: () => '', set: () => {} }) } catch (e) {}

  /* ---------- 图片：带 CORS 加载，避免污染画布 ---------- */
  const srcDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    configurable: true, enumerable: true, get: srcDesc.get,
    set(v) { if (!/^(data|blob):/.test(v) && !this.crossOrigin) this.crossOrigin = 'anonymous'; srcDesc.set.call(this, v) },
  })

  /* ---------- 音频：统一主音量与暂停 ---------- */
  let volume = cfg.volume ?? 1
  const ctxs = new Set(), medias = new Set()
  const NAC = window.AudioContext
  if (NAC) {
    class RoomAudioContext extends NAC {
      constructor(o) {
        super(o)
        const g = this.createGain()
        g.gain.value = volume
        g.connect(super.destination)
        this._room = g
        ctxs.add(this)
        if (paused) super.suspend()
        else if (this.state === 'suspended') super.resume().catch(() => {})
      }
      get destination() { return this._room || super.destination }
      resume() { return paused ? Promise.resolve() : super.resume() }
      close() { ctxs.delete(this); return super.close() }
    }
    window.AudioContext = window.webkitAudioContext = RoomAudioContext
  }
  const volDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'volume')
  Object.defineProperty(HTMLMediaElement.prototype, 'volume', {
    configurable: true,
    get() { return this._v ?? 1 },
    set(v) { this._v = v; medias.add(this); volDesc.set.call(this, Math.min(1, Math.max(0, v * volume))) },
  })
  const nPlay = HTMLMediaElement.prototype.play
  HTMLMediaElement.prototype.play = function () { medias.add(this); this.volume = this._v ?? 1; return paused ? Promise.resolve() : nPlay.call(this).catch(() => {}) }
  if (window.speechSynthesis) {
    const speak = speechSynthesis.speak.bind(speechSynthesis)
    // 只允许本机离线语音，避免把文本送到在线语音服务
    speechSynthesis.speak = (u) => {
      const local = speechSynthesis.getVoices().filter((v) => v.localService)
      if (!u.voice || !u.voice.localService) u.voice = local.find((v) => v.lang.slice(0, 2) === (u.lang || 'en').slice(0, 2)) || null
      if (u.voice) { u.volume = (u.volume ?? 1) * volume; speak(u) }
    }
  }
  navigator.vibrate = () => true

  function setPaused(p) {
    if (p === paused) return
    if (p) {
      releaseAll()
      pausedAt = nPerf(); paused = true
      for (const t of timers.values()) if (t.iv === undefined) { nClrT(t.n); t.left = Math.max(0, t.left - (pausedAt - t.start)) }
      ctxs.forEach((c) => { c._was = c.state !== 'suspended'; c.suspend().catch(() => {}) })
      medias.forEach((m) => { m._was = !m.paused; m.pause() })
      try { document.getAnimations().forEach((a) => { if (a.playState === 'running') { a.pause(); a._sgr = 1 } }) } catch (e) {}
      try { speechSynthesis.pause() } catch (e) {}
    } else {
      pausedSum += nPerf() - pausedAt; paused = false
      for (const t of timers.values()) if (t.iv === undefined) arm(t)
      ctxs.forEach((c) => c.resume().catch(() => {}))
      medias.forEach((m) => { if (m._was) nPlay.call(m).catch(() => {}) })
      try { document.getAnimations().forEach((a) => { if (a._sgr) { a.play(); a._sgr = 0 } }) } catch (e) {}
      try { speechSynthesis.resume() } catch (e) {}
    }
    post('paused', { paused })
  }

  /* ---------- 虚拟手柄 ---------- */
  const N = 18
  const mk = (i) => ({ index: i, on: false, b: new Array(N).fill(0), a: [0, 0, 0, 0], prev: new Array(N).fill(0) })
  const pads = [mk(0), mk(1), mk(2), mk(3)]
  const ID = { a: 0, b: 1, x: 2, y: 3, l1: 4, r1: 5, l2: 6, r2: 7, create: 8, options: 9, l3: 10, r3: 11, du: 12, dd: 13, dl: 14, dr: 15, touch: 17 }
  const DIR = { up: [12, 1, -1], down: [13, 1, 1], left: [14, 0, -1], right: [15, 0, 1], ru: [-1, 3, -1], rd: [-1, 3, 1], rl: [-1, 2, -1], rr: [-1, 2, 1] }
  const held = new Set()
  function on(p, act, was) {
    if (!p || !p.on) return false
    const d = DIR[act]
    if (d) return (d[0] >= 0 && p.b[d[0]] > 0.5) || p.a[d[1]] * d[2] > (was ? 0.35 : 0.5)
    return p.b[ID[act]] > (act === 'l2' || act === 'r2' ? 0.35 : 0.5)
  }
  navigator.getGamepads = () => {
    if (!adapter.nativePad) return []
    return pads.map((p) => (p.on ? {
      id: 'SAN Room Virtual Pad ' + (p.index + 1) + ' (STANDARD GAMEPAD)', index: p.index, connected: true, mapping: 'standard', timestamp: vnow(),
      axes: p.a.slice(), buttons: p.b.slice(0, 17).map((v) => ({ pressed: v > 0.3, touched: v > 0, value: v })),
      vibrationActuator: { type: 'dual-rumble', effects: ['dual-rumble'], playEffect: (k, o) => { rumble(o.strongMagnitude, o.weakMagnitude, o.duration, p.index); return Promise.resolve('complete') }, reset: () => Promise.resolve('complete') },
      hapticActuators: [],
    } : null))
  }
  const rumble = (s, w, ms, pad) => post('rumble', { s: +s || 0, w: +w || 0, ms: Math.min(3000, +ms || 100), pad: pad || 0 })

  /* ---------- 合成键盘 ---------- */
  const KC = { Enter: 13, Escape: 27, Space: 32, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, ShiftLeft: 16, ShiftRight: 16, ControlLeft: 17, ControlRight: 17, AltLeft: 18, Tab: 9, Backspace: 8, Minus: 189, Equal: 187, Comma: 188, Period: 190, Slash: 191, NumpadEnter: 13 }
  function keyInfo(code) {
    let m
    if ((m = /^Key([A-Z])$/.exec(code))) return [m[1].toLowerCase(), m[1].charCodeAt(0)]
    if ((m = /^Digit(\d)$/.exec(code))) return [m[1], 48 + +m[1]]
    if ((m = /^Numpad(\d)$/.exec(code))) return [m[1], 96 + +m[1]]
    if ((m = /^F(\d+)$/.exec(code))) return [code, 111 + +m[1]]
    if (code === 'Space') return [' ', 32]
    if (/^(Shift|Control|Alt)/.test(code)) return [code.replace(/Left|Right/, ''), KC[code]]
    return [code, KC[code] || 0]
  }
  function key(code, down) {
    const [k, kc] = keyInfo(code)
    const e = new KeyboardEvent(down ? 'keydown' : 'keyup', { key: k, code, keyCode: kc, which: kc, bubbles: true, cancelable: true, composed: true, view: window })
    if (e.keyCode !== kc) { Object.defineProperty(e, 'keyCode', { get: () => kc }); Object.defineProperty(e, 'which', { get: () => kc }) }
    const ae = document.activeElement
    ;(adapter.keyTarget ? adapter.keyTarget() : ae && ae !== document.documentElement ? ae : document.body || document.documentElement).dispatchEvent(e)
  }
  const tap = (code, ms) => { key(code, true); nSetT(() => key(code, false), ms || 70) }
  function releaseAll() { held.forEach((c) => key(c, false)); held.clear(); fnOn.forEach((f) => f(false)); fnOn.clear(); prevOn.clear() }

  /* ---------- 映射：动作 → 键码 / 函数；状态切换后按住的按钮需松开才生效 ---------- */
  let prevOn = new Map(), lastMaps = [], latched = new Set()
  const fnOn = new Map()
  function applyMap() {
    if (paused) return
    let maps = typeof adapter.map === 'function' ? adapter.map() : adapter.map
    if (!maps) maps = []
    if (!Array.isArray(maps)) maps = [maps]
    const want = new Set(), now = new Map()
    maps.forEach((m, i) => {
      if (!m) return
      const src = m === maps[0] && adapter.anyPad && adapter.anyPad() ? pads : [pads[i]]
      for (const act in m) {
        const id = i + act
        const is = src.some((p) => on(p, act, prevOn.get(id)))
        const tgt = m[act]
        if (!is) { latched.delete(id); if (fnOn.has(id)) { const f = fnOn.get(id); fnOn.delete(id); f(false) } continue }
        now.set(id, true)
        if (lastMaps[i] && lastMaps[i] !== m && prevOn.get(id) && String(lastMaps[i][act]) !== String(tgt) && !DIR[act]) latched.add(id)
        if (latched.has(id)) continue
        if (typeof tgt === 'function') { if (!fnOn.has(id)) { fnOn.set(id, tgt); tgt(true) } }
        else for (const c of [].concat(tgt)) want.add(c)
      }
    })
    for (const c of [...held]) if (!want.has(c)) { held.delete(c); key(c, false) }
    for (const c of want) if (!held.has(c)) { held.add(c); key(c, true) }
    prevOn = now
    lastMaps = maps.slice()
  }

  /* ---------- 虚拟指针 ---------- */
  const cursor = {
    x: 0, y: 0, down: false, el: null, shown: false,
    show(v) {
      if (!this.el) {
        this.el = document.createElement('div')
        this.el.style.cssText = 'position:fixed;left:0;top:0;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 2px rgba(0,0,0,.45),0 0 18px rgba(90,170,255,.9),inset 0 0 8px rgba(90,170,255,.6);pointer-events:none;z-index:2147483647;will-change:transform'
        ;(document.body || document.documentElement).appendChild(this.el)
        if (!this.x && !this.y) { this.x = innerWidth / 2; this.y = innerHeight / 2 }
      }
      this.shown = v
      this.el.style.display = v ? '' : 'none'
      this.place()
    },
    place() { if (this.el) this.el.style.transform = 'translate(' + this.x + 'px,' + this.y + 'px) scale(' + (this.down ? 0.8 : 1) + ')' },
    fire(type) {
      const tgt = (this.cap && this.down && type !== 'down') || type === 'up' ? this.cap || document.elementFromPoint(this.x, this.y) : document.elementFromPoint(this.x, this.y)
      const t = tgt || document.body
      const o = { clientX: this.x, clientY: this.y, screenX: this.x, screenY: this.y, movementX: this.dx || 0, movementY: this.dy || 0, bubbles: true, cancelable: true, view: window, button: type === 'move' ? -1 : 0, buttons: this.down ? 1 : 0, pointerId: 1, pointerType: 'mouse', isPrimary: true }
      t.dispatchEvent(new PointerEvent('pointer' + type, o))
      o.button = 0
      t.dispatchEvent(new MouseEvent('mouse' + type, o))
      return t
    },
    move(dx, dy) { this.dx = dx; this.dy = dy; this.to(this.x + dx, this.y + dy) },
    to(x, y) { this.x = Math.min(innerWidth - 1, Math.max(0, x)); this.y = Math.min(innerHeight - 1, Math.max(0, y)); this.place(); this.fire('move') },
    press(d) {
      if (d === this.down) return
      this.down = d
      if (d) this.cap = this.fire('down')
      else { const t = this.fire('up'); if (t === this.cap || (t && this.cap && t.contains(this.cap))) t.dispatchEvent(new MouseEvent('click', { clientX: this.x, clientY: this.y, bubbles: true, cancelable: true, view: window })); this.cap = null }
      this.place()
    },
    /** 用摇杆移动：带加速曲线 */
    stick(ax, ay, dt, speed) { const m = Math.hypot(ax, ay); if (m > 0.08) { const k = m * m * (speed || 1500) * dt / m; this.move(ax * k, ay * k); if (!this.shown) this.show(true) } },
  }
  // 指针捕获对合成 pointerId 会抛错，静默处理
  const spc = Element.prototype.setPointerCapture
  Element.prototype.setPointerCapture = function (id) { try { spc.call(this, id) } catch (e) {} }
  const rpc = Element.prototype.releasePointerCapture
  Element.prototype.releasePointerCapture = function (id) { try { rpc.call(this, id) } catch (e) {} }

  // 跨源 iframe 未经用户操作时不允许抢焦点（浏览器会报策略警告），直接忽略
  const nFocus = HTMLElement.prototype.focus
  HTMLElement.prototype.focus = function (o) { if (standalone || (navigator.userActivation && navigator.userActivation.isActive)) nFocus.call(this, o) }

  /* ---------- 真实键盘 / 焦点：全部转交宿主 ---------- */
  if (!standalone) {
    for (const t of ['keydown', 'keyup', 'keypress']) window.addEventListener(t, (e) => {
      if (!e.isTrusted) return
      e.stopImmediatePropagation()
      if (!(e.ctrlKey && /^(KeyR|KeyC|KeyV|KeyW|KeyT)$/.test(e.code)) && !/^F(5|11|12)$/.test(e.code)) e.preventDefault()
      if (t !== 'keypress') post('key', { down: t === 'keydown', code: e.code, key: e.key, repeat: e.repeat, ctrl: e.ctrlKey, alt: e.altKey, meta: e.metaKey, shift: e.shiftKey })
    }, true)
    for (const t of ['blur', 'focus', 'visibilitychange', 'pagehide', 'webkitvisibilitychange', 'gamepadconnected', 'gamepaddisconnected']) {
      const stop = (e) => { if (e.isTrusted && (e.target === window || e.target === document)) e.stopImmediatePropagation() }
      window.addEventListener(t, stop, true); document.addEventListener(t, stop, true)
    }
    try { Object.defineProperty(document, 'hidden', { get: () => false }); Object.defineProperty(document, 'visibilityState', { get: () => 'visible' }); document.hasFocus = () => true } catch (e) {}
  }
  // 布局变化时浏览器会补发“没有移动”的鼠标事件，只在真的移动后才让位给实体鼠标
  let realX = null, realY = null
  window.addEventListener('pointermove', (e) => {
    if (!e.isTrusted) return
    const moved = realX !== null && (Math.abs(e.screenX - realX) > 2 || Math.abs(e.screenY - realY) > 2)
    realX = e.screenX; realY = e.screenY
    if (moved) { cursor.x = e.clientX; cursor.y = e.clientY; if (cursor.shown && !adapter.keepCursor) cursor.show(false) }
  }, true)
  window.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[href]'); if (a && /^(https?:)?\/\//.test(a.getAttribute('href'))) e.preventDefault() }, true)
  window.addEventListener('contextmenu', (e) => e.preventDefault())
  window.open = () => null

  /* ---------- 渲染后：颜色采样（供房间环境光）与截图 ---------- */
  const GW = 16, GH = 9
  let small, tiny, sampleAt = 0, sampling = cfg.sample !== false
  const canvases = () => (adapter.canvases ? adapter.canvases() : [...document.querySelectorAll('canvas')]).filter((c) => c.width && c.height && c.isConnected && c.offsetWidth)
  function compose(ctx, w, h) {
    ctx.fillStyle = bg(); ctx.fillRect(0, 0, w, h)
    const kx = w / innerWidth, ky = h / innerHeight
    for (const c of canvases()) { const r = c.getBoundingClientRect(); ctx.drawImage(c, r.left * kx, r.top * ky, r.width * kx, r.height * ky) }
  }
  let bgCache = '#000', bgAt = -1e9
  function bg() {
    if (nPerf() - bgAt > 2000 && document.body) {
      bgAt = nPerf()
      const c = getComputedStyle(document.body).backgroundColor
      bgCache = /rgba\(0, 0, 0, 0\)/.test(c) ? getComputedStyle(document.documentElement).backgroundColor : c
      if (/rgba\(0, 0, 0, 0\)/.test(bgCache)) bgCache = '#000'
    }
    return bgCache
  }
  /* 取色走独立的小型 WebGL2：画面在显卡内缩到 16×9，再用像素缓冲 + fence 异步取回，
     避免 getImageData 同步等待显卡造成每 100ms 一次的卡顿。没有 WebGL2 时退回 2D 路径。 */
  let gs
  function initGpu() {
    const c = document.createElement('canvas'); c.width = GW; c.height = GH
    const g = c.getContext('webgl2', { antialias: false, alpha: false, depth: false })
    if (!g) return null
    const sh = (t, src) => { const x = g.createShader(t); g.shaderSource(x, src); g.compileShader(x); return x }, p = g.createProgram()
    g.attachShader(p, sh(g.VERTEX_SHADER, '#version 300 es\nuniform vec4 r; out vec2 u; void main(){ u=vec2(gl_VertexID&1,gl_VertexID>>1); gl_Position=vec4((r.xy+u*r.zw)*2.0-1.0,0.0,1.0); }'))
    g.attachShader(p, sh(g.FRAGMENT_SHADER, '#version 300 es\nprecision mediump float; uniform sampler2D t; uniform float l; in vec2 u; out vec4 o; void main(){ vec4 c=textureLod(t,u,l); o=c; }'))
    g.linkProgram(p); g.useProgram(p)
    const tex = g.createTexture(); g.bindTexture(g.TEXTURE_2D, tex)
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE)
    const out = g.createTexture(); g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, out); g.texStorage2D(g.TEXTURE_2D, 1, g.RGBA8, GW, GH); g.activeTexture(g.TEXTURE0)
    const fb = g.createFramebuffer(); g.bindFramebuffer(g.FRAMEBUFFER, fb); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, out, 0)
    const pb = g.createBuffer(); g.bindBuffer(g.PIXEL_PACK_BUFFER, pb); g.bufferData(g.PIXEL_PACK_BUFFER, GW * GH * 4, g.STREAM_READ)
    g.viewport(0, 0, GW, GH); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    return { g, r: g.getUniformLocation(p, 'r'), l: g.getUniformLocation(p, 'l'), sync: null, buf: new Uint8Array(GW * GH * 4) }
  }
  function sendColors(d) { const out = new Uint8Array(GW * GH * 3); for (let i = 0, j = 0; i < d.length; i += 4) { out[j++] = d[i]; out[j++] = d[i + 1]; out[j++] = d[i + 2] } post('colors', { w: GW, h: GH, data: out }) }
  function pollGpu() {
    const { g, sync, buf } = gs, r = g.clientWaitSync(sync, 0, 0)
    if (r === g.TIMEOUT_EXPIRED) return
    g.deleteSync(sync); gs.sync = null
    if (r === g.WAIT_FAILED) return
    g.getBufferSubData(g.PIXEL_PACK_BUFFER, 0, buf); sendColors(buf)
  }
  function sampleGpu() {
    const { g, r, l } = gs, c = (bg().match(/[\d.]+/g) || [0, 0, 0]).map((v) => v / 255)
    g.clearColor(c[0] || 0, c[1] || 0, c[2] || 0, 1); g.clear(g.COLOR_BUFFER_BIT)
    const draw = (src, x, y, w, h) => { g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, src); g.generateMipmap(g.TEXTURE_2D); g.uniform4f(r, x, y, w, h); g.uniform1f(l, Math.max(0, Math.log2(src.height / (h * GH)) - 0.5)); g.drawArrays(g.TRIANGLE_STRIP, 0, 4) }
    if (adapter.colors) { small = small || Object.assign(document.createElement('canvas'), { width: 64, height: 36 }).getContext('2d'); adapter.colors(small, 64, 36); draw(small.canvas, 0, 0, 1, 1) }
    else for (const c of canvases()) { const b = c.getBoundingClientRect(); draw(c, b.left / innerWidth, b.top / innerHeight, b.width / innerWidth, b.height / innerHeight) }
    g.readPixels(0, 0, GW, GH, g.RGBA, g.UNSIGNED_BYTE, 0); gs.sync = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0); g.flush()
  }
  function afterFrame(ts) {
    if (gs && gs.sync) pollGpu()
    if (sampling && ts - sampleAt > 100) {
      if (gs === undefined) { try { gs = initGpu() } catch (e) { gs = null } }
      if (gs && !gs.g.isContextLost()) { if (!gs.sync) { sampleAt = ts; try { sampleGpu() } catch (e) { gs = null } } }
      else {
        sampleAt = ts
        if (!tiny) { small = small || Object.assign(document.createElement('canvas'), { width: 64, height: 36 }).getContext('2d'); tiny = Object.assign(document.createElement('canvas'), { width: GW, height: GH }).getContext('2d', { willReadFrequently: true }) }
        if (adapter.colors) adapter.colors(small, 64, 36); else compose(small, 64, 36)
        tiny.drawImage(small.canvas, 0, 0, GW, GH); sendColors(tiny.getImageData(0, 0, GW, GH).data)
      }
    }
    while (post_.length) post_.shift()()
  }
  async function shot(id, w) {
    const c = document.createElement('canvas')
    c.width = w || innerWidth; c.height = Math.round((c.width * innerHeight) / innerWidth)
    const x = c.getContext('2d')
    compose(x, c.width, c.height)
    if (adapter.dom) {
      try {
        if (!window.domShot) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('../_runtime/dom-shot.js', location.href).href; s.onload = ok; s.onerror = no; document.head.appendChild(s) })
        const el = typeof adapter.dom === 'function' ? adapter.dom() : document.body
        const o = await window.domShot.domToCanvas(el, { width: innerWidth, height: innerHeight, scale: c.width / innerWidth, transparent: canvases().length > 0, filter: (n) => n.tagName !== 'CANVAS' && n !== cursor.el })
        x.drawImage(o, 0, 0, c.width, c.height)
      } catch (e) { console.warn('dom shot', e) }
    }
    post('shot', { sid: id, url: c.toDataURL('image/png') })
  }

  /* ---------- 适配器接口 ---------- */
  let adapter = {}
  let status = '', tPrev = 0
  let shown = false, drawn = 0
  function tick(t) {
    const dt = Math.min(0.05, Math.max(0, (t - tPrev) / 1000)); tPrev = t
    applyMap()
    if (adapter.update) adapter.update(pads, dt, t)
    if (adapter.state) { const s = adapter.state(); if (s && s !== status && (s === 'loading' || shown || ++drawn > 4)) { shown = s !== 'loading'; setStatus(s) } } // 首次就绪前先渲染几帧，等着色器编译完再揭开载入画面
    for (const p of pads) for (let i = 0; i < N; i++) p.prev[i] = p.b[i]
  }
  function setStatus(s) { if (s === status) return; status = s; post('status', { status: s }) }
  const Room = window.Room = {
    cfg, opts: cfg.opts || {}, pads, cursor, key, tap, rumble, on, ID,
    just: (p, act) => { const i = ID[act]; return p.b[i] > 0.5 && p.prev[i] <= 0.5 },
    define(a) { adapter = a; post('ready', {}) },
    event: (name, data) => post('event', { name, data: data || {} }),
    audio: () => ({ volume, gains: [...ctxs].map((c) => c._room.gain.value), states: [...ctxs].map((c) => c.state) }),
    status: setStatus, get state() { return status }, get paused() { return paused },
    native: { setTimeout: nSetT, now: nPerf },
    /** 将固定尺寸元素等比放大并居中到 16:9 电视 */
    fit(el, w, h, opt) {
      const o = opt || {}
      const go = () => {
        const W = innerWidth, H = innerHeight
        let s = Math.min((W - (o.padX || 0) * 2) / w, (H - (o.padY || 0) * 2) / h)
        if (o.integer) s = Math.max(1, Math.floor(s))
        Object.assign(el.style, { position: 'absolute', left: '0', top: '0', margin: '0', transformOrigin: '0 0', transform: 'translate(' + (W - w * s) / 2 + 'px,' + (H - h * s) / 2 + 'px) scale(' + s + ')' })
      }
      go(); window.addEventListener('resize', go)
      return go
    },
    /** DOM 菜单的手柄导航：方向键按几何位置移动高亮，✕ 点击；下拉框 ✕ 切换到下一项 */
    nav(root) {
      let cur = null
      const css = document.createElement('style')
      css.textContent = '.sgr-focus{outline:4px solid #6db8ff!important;outline-offset:4px;box-shadow:0 0 26px rgba(80,160,255,.8)!important}'
      document.documentElement.appendChild(css)
      const items = () => { const r = root(); return r ? [...r.querySelectorAll('button,select')].filter((e) => e.offsetParent !== null && !e.disabled) : [] }
      const set = (e) => { if (cur) cur.classList.remove('sgr-focus'); cur = e; if (e) e.classList.add('sgr-focus') }
      const go = (dx, dy) => (d) => {
        if (!d) return
        const l = items()
        if (!l.includes(cur)) return set(l.find((e) => e.dataset.main) || l[0])
        const c = cur.getBoundingClientRect(), cx = c.left + c.width / 2, cy = c.top + c.height / 2
        let best = null, bs = 1e9
        for (const e of l) {
          if (e === cur) continue
          const r = e.getBoundingClientRect(), x = r.left + r.width / 2 - cx, y = r.top + r.height / 2 - cy
          const f = x * dx + y * dy
          if (f < 8) continue
          const s = f + Math.abs(x * dy + y * dx) * 2.4
          if (s < bs) { bs = s; best = e }
        }
        if (best) set(best)
      }
      return {
        focus: (sel) => { const e = typeof sel === 'string' ? document.querySelector(sel) : sel; set(e && e.offsetParent !== null ? e : null) },
        ensure: () => { const l = items(); if (l.length && !l.includes(cur)) set(l.find((e) => e.dataset.main) || l[0]) },
        map: {
          up: go(0, -1), down: go(0, 1), left: go(-1, 0), right: go(1, 0),
          a: (d) => { if (!d || !cur || !items().includes(cur)) return; if (cur.tagName === 'SELECT') { cur.selectedIndex = (cur.selectedIndex + 1) % cur.options.length; cur.dispatchEvent(new Event('change', { bubbles: true })) } else cur.click() },
        },
      }
    },
    when(test, fn, every) { const go = () => { let v; try { v = test() } catch (e) {} if (v) fn(v); else nSetT(go, every || 30) }; go() },
  }

  window.addEventListener('message', (e) => {
    const m = e.data
    if (e.source !== host || !m || m.sgr !== 1) return
    e.stopImmediatePropagation()
    if (m.t === 'pads') {
      m.pads.forEach((p, i) => { const q = pads[i]; q.on = !!p; if (p) { q.b = p.b; q.a = p.a } else { q.b.fill(0); q.a.fill(0) } })
      try { applyMap() } catch (x) { fail(x) }
    } else if (m.t === 'pause') setPaused(true)
    else if (m.t === 'resume') setPaused(false)
    else if (m.t === 'volume') { volume = m.v; ctxs.forEach((c) => { c._room.gain.value = volume }); medias.forEach((x) => { x.volume = x._v ?? 1 }) }
    else if (m.t === 'sample') sampling = m.on
    else if (m.t === 'opts') { Object.assign(Room.opts, m.opts); adapter.onOpts && adapter.onOpts(Room.opts) }
    else if (m.t === 'shot') { if (paused) { step(); shot(m.sid, m.w) } else post_.push(() => shot(m.sid, m.w)) }
    else if (m.t === 'eval' && cfg.test) { let r; try { r = (0, eval)(m.code) } catch (x) { r = 'ERR ' + x.message } Promise.resolve(r).then((v) => post('eval', { sid: m.sid, value: v === undefined ? null : JSON.parse(JSON.stringify(v)) })) }
  }, true)
  post('boot', {})
})()
