// 其余游戏的导入补丁（由 import.mjs 调用）
import { clean, copy, injectHead, join, patch, patchFile, read, readdirSync, root, write, writeFileSync } from './lib.mjs'
import { packAll } from './q1k3-pack.mjs'
const V = (id, ...p) => join(root, 'vendor', id, ...p)
const G = (id, ...p) => join(root, 'public/games', id, ...p)

export const repo = {
  minigolf: 'minigolf', 'neon-rumble': 'neon-rumble', 'rusted-cannon': 'rusted-cannon', 'hop-twins': 'retro-platformer',
  antigravity: 'antigravity-game', 'pitch-duel': 'game-football-duel', 2048: '2048', q1k3: 'q1k3', trex: 't-rex-runner',
  tower: 'tower_game', 'radius-raid': 'radius-raid-js13k', astray: 'Astray',
}
const adapter = (id) => copy(join(root, 'scripts/games/adapters', id + '.js'), G(id, 'adapter.js'))
const font = (pkg, file, out) => copy(join(root, 'node_modules/@fontsource', pkg, 'files', file), out)
const CJK = '"Microsoft YaHei","PingFang SC",sans-serif'
export const jobs = {
  // ⑥ Mini Golf Mania — MIT；只取引擎与球场，不用其 Svelte/Firebase/Analytics 外壳
  minigolf(s) {
    const id = 'minigolf'
    const keep = read(join(root, 'scripts/games/golf-play.ts'))
    clean(V(id))
    const walk = (d) => {
      for (const e of readdirSync(s(d), { withFileTypes: true })) {
        const p = `${d}/${e.name}`
        if (e.isDirectory()) { if (e.name !== 'editor') walk(p) } else if (p.endsWith('.ts') && !p.endsWith('.test.ts')) copy(s(p), V(id, p))
      }
    }
    walk('src/lib/engine'); walk('src/lib/courses')
    for (const f of ['LICENSE', 'README.md']) copy(s(f), V(id, f))
    copy(s('static/models/kit'), V(id, 'static/models/kit'))
    copy(s('static/textures'), V(id, 'static/textures'))
    for (const f of readdirSync(s('static/sounds'))) if (!/_theme\.mp3$/.test(f)) copy(s('static/sounds/' + f), V(id, 'static/sounds', f))
    patchFile(s('src/lib/engine/kitbash/AssetLoader.ts'), V(id, 'src/lib/engine/kitbash/AssetLoader.ts'), [
      ['"/models/kit/manifest.json"', '"models/kit/manifest.json"'], ['loadAsync("/" + ', 'loadAsync("" + ', true],
    ])
    patchFile(s('src/lib/engine/audio/SoundBank.ts'), V(id, 'src/lib/engine/audio/SoundBank.ts'), [['"/sounds/', '"sounds/', true]])
    write(V(id, 'src/play.ts'), keep)
  },

  // ③ Neon Rumble — MIT
  'neon-rumble'(s) {
    const id = 'neon-rumble'
    clean(G(id))
    copy(s('src'), G(id, 'src')); copy(s('LICENSE'), G(id, 'LICENSE'))
    clean(G(id, 'src/audio-tracks.js'))
    // 移除程序生成的配乐：只保留音效所需的 AudioContext 管理
    write(G(id, 'src/audio.js'), `/** SAN GAME ROOM：移除了配乐（原 audio-tracks.js / 音序器），仅保留音效共用的 AudioContext。 */
export class AudioEngine {
  constructor() { this.ctx = null; }
  ensure() { if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)(); return this.ctx; }
  playTrack() {}
  stopTrack() {}
  setMuted() {}
}
`)
    patchFile(s('src/main.js'), G(id, 'src/main.js'), [
      ["  for (const event of engine.drainEvents()) sfx.play(event.type);", "  for (const event of engine.drainEvents()) { sfx.play(event.type); window.__nrEvent?.(event); }"],
      ['window.__neonRumble = {', 'window.__neonRumble = {\n  beginSelect, toTitle, startMatch,\n  get mode() { return mode; },\n  get setup() { return matchSetup; },'],
    ])
    write(G(id, 'index.html'), injectHead(`<!doctype html><html lang="zh-CN"><head><title>Neon Rumble</title>
<style>html,body{margin:0;height:100%;overflow:hidden;background:#070417}#game{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;display:block}</style></head>
<body><canvas id="game" width="960" height="540"></canvas><script type="module" src="./src/main.js"></script></body></html>`))
    adapter(id)
  },

  // ④ Rusted Cannon — MIT
  'rusted-cannon'(s) {
    const id = 'rusted-cannon'
    clean(G(id))
    copy(s('assets/atlas.js'), G(id, 'assets/atlas.js')); copy(s('LICENSE'), G(id, 'LICENSE'))
    let h = read(s('index.html'))
    h = patch(h, [
      [/<link rel="canonical"[^>]*>\n|<link rel="manifest"[^>]*>\n|<meta (property|name)="(og|twitter):[^>]*>\n/g, ''],
      // 配乐模块整体替换为空实现（三首 ogg 不随包分发）
      [/const Music = \(\(\) => \{[\s\S]*?\n\}\)\(\);\n/, "const Music = (() => { const n=()=>{}; return { play:n,pause:n,resume:n,setMuted:n,setLevel:n,duck:n,update:n,getLevel:()=>0,isMuted:()=>true,isDesired:()=>false,currentMission:()=>0,mixState:()=>({}),trackPaths:[] }; })();\n"],
      ["playerName: 'Elon \"Rook\" Kane'", "playerName: '\"Rook\" Kane'"],
      ['Elon Rook Kane', 'Rook Kane', true],
      ['  integerScale: true,', '  integerScale: false,'],
      ['const margin = viewportW < 900 ? 4 : 24;', 'const margin = 0;'],
      ['const helpReserve = helpVisible ? Math.max(36, help.offsetHeight + 24) : 8;', 'const helpReserve = 0;'],
      [/if \(typeof navigator!=='undefined' && 'serviceWorker' in navigator[\s\S]*?\n\}\n/, ''],
      ['#touch-controls, #rotate-device { display: none; }', '#touch-controls, #rotate-device, #help { display: none !important; }'],
      ['const RUSTED_CANNON_API = {', 'const RUSTED_CANNON_API = {\n  room: { State, startBrief, startMission, reset(){ hardResetCampaign(); } },'],
    ], id)
    write(G(id, 'index.html'), injectHead(h))
    adapter(id)
  },

  // ⑦ Pixel Hop Twins — MIT
  'hop-twins'(s) {
    const id = 'hop-twins'
    clean(G(id))
    for (const f of ['src', 'levels', 'LICENSE']) copy(s(f), G(id, f))
    patchFile(s('src/main.js'), G(id, 'src/main.js'), [['const game = new Game(ctx);', 'const game = new Game(ctx);\nwindow.__twins = game;']])
    write(G(id, 'index.html'), injectHead(`<!doctype html><html lang="zh-CN"><head><title>Pixel Hop Twins</title>
<style>html,body{margin:0;height:100%;overflow:hidden;background:#07080f}canvas{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;image-rendering:pixelated}</style></head>
<body><div id="container"><canvas id="gameCanvas"></canvas></div><script type="module" src="src/main.js"></script></body></html>`))
    adapter(id)
  },

  // ⑧ Antigravity — MIT
  antigravity(s) {
    const id = 'antigravity'
    clean(G(id))
    copy(s('LICENSE'), G(id, 'LICENSE'))
    copy(join(root, 'node_modules/three-r128/build/three.min.js'), G(id, 'three.min.js'))
    copy(join(root, 'node_modules/three-r128/LICENSE'), G(id, 'LICENSE.three.txt'))
    font('orbitron', 'orbitron-latin-900-normal.woff2', G(id, 'orbitron-900.woff2')); font('orbitron', 'orbitron-latin-600-normal.woff2', G(id, 'orbitron-600.woff2')); font('rajdhani', 'rajdhani-latin-600-normal.woff2', G(id, 'rajdhani-600.woff2'))
    copy(join(root, 'node_modules/@fontsource/orbitron/LICENSE'), G(id, 'LICENSE.orbitron.txt')); copy(join(root, 'node_modules/@fontsource/rajdhani/LICENSE'), G(id, 'LICENSE.rajdhani.txt'))
    let h = patch(read(s('antigravity_game.html')), [
      ['const dt = Math.min(clock.getDelta(), 0.1);', 'const dt = Math.min(Math.max(clock.getDelta(), 0.001), 0.1);'], // 原版在 dt=0 时速度为 NaN，飞船会消失
      ['https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', 'three.min.js'],
      [/@import url\('https:\/\/fonts\.googleapis[^']*'\);/, "@font-face{font-family:Orbitron;font-weight:400 699;src:url(orbitron-600.woff2)}@font-face{font-family:Orbitron;font-weight:700 900;src:url(orbitron-900.woff2)}@font-face{font-family:Rajdhani;src:url(rajdhani-600.woff2)}"],
      ['          this.initMusicPulse();\n', ''], // 移除自动生成的合成器低音配乐
      ["    document.getElementById('btn-start').addEventListener('click', startGame);", "    window.__ag = { gameState, startGame, PLAY_BOUNDS };\n    document.getElementById('btn-start').addEventListener('click', startGame);"],
    ], id)
    write(G(id, 'index.html'), injectHead(h))
    adapter(id)
  },

  // ⑨ Pitch Duel — MIT © Matdata
  'pitch-duel'(s) {
    const id = 'pitch-duel'
    clean(G(id))
    copy(s('LICENSE'), G(id, 'LICENSE'))
    font('bungee', 'bungee-latin-400-normal.woff2', G(id, 'bungee.woff2'))
    for (const w of [500, 600, 700]) font('barlow-condensed', `barlow-condensed-latin-${w}-normal.woff2`, G(id, `barlow-${w}.woff2`))
    copy(join(root, 'node_modules/@fontsource/bungee/LICENSE'), G(id, 'LICENSE.bungee.txt')); copy(join(root, 'node_modules/@fontsource/barlow-condensed/LICENSE'), G(id, 'LICENSE.barlow.txt'))
    let h = patch(read(s('index.html')), [
      [/<link rel="(manifest|preconnect|icon|apple-touch-icon|shortcut icon)"[^>]*>\n?/g, ''],
      [/<link rel="stylesheet" href="https:\/\/fonts[^>]*>/, '<style>@font-face{font-family:Bungee;src:url(bungee.woff2)}' + [500, 600, 700].map((w) => `@font-face{font-family:"Barlow Condensed";font-weight:${w};src:url(barlow-${w}.woff2)}`).join('') + '</style>'],
      [/if \("serviceWorker" in navigator[\s\S]*?\n\}\n/, ''],
      ['function endMatch(w, why) {\n', 'function endMatch(w, why) {\n  if (!G.demo) window.__duelEvent("over", { w, why, score: G.score.slice() });\n'],
      ['  const w = cv.clientWidth || innerWidth, h = cv.clientHeight || innerHeight;\n', '  const w = cv.clientWidth || innerWidth, h = cv.clientHeight || innerHeight;\n  if (!w || !h) return;   // 窗口还没有尺寸：保留上次的有效值，否则宽度变成 NaN，绘制报错后主循环停止\n'],
      ['window.__pitch = {', 'window.__pitch = { get paused() { return paused; }, resume: () => resume(),'],
    ], id)
    h = patch(h, [[/function goal\((\w+)([^)]*)\) \{/, 'function goal($1$2) {\n  if (!G.demo) window.__duelEvent("goal", { side: $1 });']], id)
    write(G(id, 'index.html'), injectHead(h))
    adapter(id)
  },

  // 2048 — MIT © Gabriele Cirulli
  2048(s) {
    const id = '2048'
    clean(G(id))
    copy(s('js'), G(id, 'js')); copy(s('LICENSE.txt'), G(id, 'LICENSE'))
    copy(s('style/main.css'), G(id, 'style/main.css'))
    for (const f of readdirSync(s('style/fonts'))) if (/\.woff$|\.css$/.test(f)) copy(s('style/fonts', f), G(id, 'style/fonts', f))
    patchFile(s('js/application.js'), G(id, 'js/application.js'), [['  new GameManager(', '  window.__2048 = new GameManager(']])
    patchFile(s('js/html_actuator.js'), G(id, 'js/html_actuator.js'), [['"You win!"', '"达成 2048！"'], ['"Game over!"', '"没有可走的步了"']])
    let h = patch(read(s('index.html')), [
      [/  <link rel="(apple|shortcut)[\s\S]*?(?=  <meta name="apple-mobile-web-app-capable)/, ''],
      [/<p class="game-explanation">[\s\S]*?(?=  <\/div>\n\n  <script)/, ''],
      ['Join the numbers and get to the <strong>2048 tile!</strong>', '合并相同数字，拼出 <strong>2048</strong>'],
      ['>New Game<', '>新游戏<'], ['>Keep going<', '>继续挑战<'], ['>Try again<', '>再来一局<'],
      ['</head>', `<style>html,body{height:100%;margin:0;overflow:hidden;background:radial-gradient(ellipse at 50% 40%,#fffaf0,#e9ddcb)}.container{margin:0!important;width:500px}.title{font-weight:700}.game-intro,.restart-button,.keep-playing-button,.retry-button,.game-message p{font-family:"Clear Sans",${CJK}}.score-container:after{content:"分数"!important}.best-container:after{content:"最佳"!important}</style>\n</head>`],
    ], id)
    write(G(id, 'index.html'), injectHead(h))
    adapter(id)
  },

  // Q1K3 — MIT © Dominic Szablewski
  q1k3(s) {
    const id = 'q1k3'
    clean(G(id))
    copy(s('LICENSE.md'), G(id, 'LICENSE'))
    const order = [...read(s('index.html')).matchAll(/src="source\/([\w]+\.js)"/g)].map((m) => m[1])
    const files = Object.fromEntries(order.map((f) => [f, read(s('source', f))]))
    delete files['music.js'] // 配乐（Andy Lösch）不随包分发
    files['main.js'] = patch(files['main.js'], [
      ['\t\tg.onclick = () => c.requestPointerLock();\n\t\tg.onclick();\n', '\t\tg.onclick = null;\n'],
      ['\t\taudio_play(audio_create_song(...music_data), 1, 1);\n', ''],
      ['\tf.onclick = () => g.requestFullscreen();\n', ''],
    ], 'main.js')
    files['document.js'] = patch(files['document.js'], [
      ['CLICK TO START', '按 ✕ 开始'], ["'<p>MOUSE SPEED:", "'<p hidden>MOUSE SPEED:"], ["'<p><input id=\"f\"", "'<p hidden><input id=\"f\""],
      [/\t'<p>'\+[\s\S]*?'<\/p>';/, "\t'<div id=\"hud2\"></div>';"],
      ["'#g{position:relative;margin:0 0 32px 0;font-weight:bold;}'", "'#g{position:absolute;inset:0;margin:0;font-weight:bold;overflow:hidden}body{overflow:hidden}'"],
    ], 'document.js')
    files['entity_door.js'] = patch(files['entity_door.js'], [["'YOU NEED THE KEY...'", "'需要钥匙才能打开'"]])
    files['entity_pickup_key.js'] = patch(files['entity_pickup_key.js'], [["'YOU GOT THE KEY!'", "'拿到钥匙了！'"]])
    files['entity_player.js'] = patch(files['entity_player.js'], [["\t\ttitle_show_message('YOU DIED');", "\t\ttitle_show_message('YOU DIED');\n\t\tRoom.event('death', { map: game_map_index });"]])
    files['entity_enemy.js'] = patch(files['entity_enemy.js'], [['\t_kill() {\n\t\tsuper._kill();', "\t_kill() {\n\t\tif (!this._dead) Room.event('kill', {});\n\t\tsuper._kill();"]])
    files['game.js'] = patch(files['game.js'], [
      ["title_show_message('THE END', 'THANKS FOR PLAYING ❤');", "title_show_message('THE END', '感谢游玩 ❤');\n\t\t\tRoom.event('over', { win: true });"],
      ['\t\tgame_map_index++;\n', "\t\tgame_map_index++;\n\t\tRoom.event('level', { level: game_map_index });\n"],
    ])
    write(G(id, 'game.js'), order.filter((f) => files[f]).map((f) => `// ---- ${f}\n${files[f]}`).join('\n'))
    const k = packAll(s())
    write(G(id, 'build/.keep'), ''); writeFileSync(G(id, 'build/l'), k.l); writeFileSync(G(id, 'build/m'), k.m)
    clean(G(id, 'build/.keep'))
    console.log('  地图', JSON.stringify(k.info))
    write(G(id, 'index.html'), injectHead('<!doctype html><html lang="zh-CN"><head><title>Q1K3</title></head><body><script src="game.js"></script></body></html>'))
    adapter(id)
  },

  // T-Rex Runner — BSD-3-Clause © The Chromium Authors
  trex(s) {
    const id = 'trex'
    clean(G(id))
    copy(s('LICENSE'), G(id, 'LICENSE'))
    // 关闭其自带的窗口缩放（arcade mode），由运行时统一等比放大
    patchFile(s('index.js'), G(id, 'index.js'), [['        setArcadeMode() {', '        setArcadeMode() {\n            return;'], ['        setArcadeModeContainerScale() {', '        setArcadeModeContainerScale() {\n            return;']])
    for (const p of ['assets/default_100_percent/100-offline-sprite.png', 'assets/default_200_percent/200-offline-sprite.png']) copy(s(p), G(id, p))
    copy(s('index.css'), G(id, 'index.css'))
    let h = patch(read(s('index.html')), [
      [/<link href="https:\/\/fonts[^>]*>/, ''], [/<div id="messageBox"[\s\S]*?<\/div>\s*<\/div>/, ''], [/<script>\s*document\.onkeydown[\s\S]*?<\/script>/, ''],
      ['</head>', `<style>html,body{height:100%;margin:0;overflow:hidden;background:#f7f7f7}#main-content{display:none!important}.interstitial-wrapper{padding:0!important;margin:0!important;max-width:none!important;width:600px!important;height:150px;position:absolute}.runner-container{top:0!important;left:0!important;width:600px!important}#tip{position:absolute;left:0;right:0;bottom:17%;text-align:center;font:600 34px ${CJK};color:#777}#sky{position:absolute;inset:0;background:linear-gradient(#eef3f7,#f7f7f7 60%)}</style>\n</head>`],
      ['<img id=', '<img crossorigin="anonymous" id=', true],
      ['<div id="main-frame-error"', '<div id="sky"></div><div id="tip">按 ✕ 起跑</div><div id="main-frame-error"'],
    ], id)
    write(G(id, 'index.html'), injectHead(h))
    adapter(id)
  },

  // Tower Game — MIT © iamkun；页面外壳重写，不拷贝第三方品牌图与来源不明的字体
  tower(s) {
    const id = 'tower'
    clean(G(id))
    copy(s('LICENSE'), G(id, 'LICENSE'))
    for (const f of readdirSync(s('assets'))) if (/^(background|block|c\d|f\d|heart|hook|rope|score|tutorial)[\w-]*\.png$|^(drop|drop-perfect|game-over|rotate)\.mp3$/.test(f)) copy(s('assets', f), G(id, 'assets', f))
    const js = patch(read(s('dist/main.js')), [[/\w+\.addAudio\("bgm",\w+\("bgm\.mp3"\)\)[,;]/, '']], id)
    write(G(id, 'main.js'), js)
    write(G(id, 'index.html'), injectHead(`<!doctype html><html lang="zh-CN"><head><title>Tower Game</title>
<style>html,body{margin:0;height:100%;overflow:hidden;background:#5d6687;font-family:${CJK}}#bg{position:absolute;inset:0;background:linear-gradient(#cfeaf7 0,#bfe5f6 45%,#5d6687 100%)}#bg:before,#bg:after{content:"";position:absolute;bottom:0;width:100%;height:42%;opacity:.35;background:repeating-linear-gradient(90deg,#7fa9bf 0 90px,transparent 90px 120px,#6d95ad 120px 230px,transparent 230px 250px)}#bg:after{height:30%;opacity:.5}#box{position:absolute;top:0;height:100%;left:50%;transform:translateX(-50%);box-shadow:0 0 80px rgba(20,30,60,.6)}canvas{display:block}
.side{position:absolute;top:50%;transform:translateY(-50%);width:340px;text-align:center;color:#fff;text-shadow:0 3px 14px rgba(20,30,60,.7)}.side b{display:block;font-size:92px}.side small{font-size:30px}
.o{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;background:rgba(30,40,80,.45);text-shadow:0 5px 20px rgba(0,0,0,.5)}.o h1{font-size:104px;margin:0}.o p{font-size:38px}[hidden]{display:none!important}</style></head>
<body><div id="bg"></div><div id="box"><canvas id="canvas"></canvas></div>
<div class="side" style="left:60px"><small>得分</small><b id="sc">0</b></div><div class="side" style="right:60px"><small>层数</small><b id="fl">0</b></div>
<div class="o" id="intro"><h1>盖楼高手</h1><p>看准时机放下楼层，叠得越准分越高</p><p>按 <b>✕</b> 开始</p></div>
<div class="o" id="over" hidden><h1>大楼完工</h1><p id="res"></p><p>按 <b>✕</b> 再来一局</p></div>
<script src="main.js"></script><script src="boot.js"></script></body></html>`))
    write(G(id, 'boot.js'), `/* SAN GAME ROOM：Tower Game 页面外壳（替代原 index.html 中的 zepto 逻辑） */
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
`)
    adapter(id)
  },

  // Radius Raid — MIT © Jack Rugile
  'radius-raid'(s) {
    const id = 'radius-raid'
    clean(G(id))
    copy(s('js'), G(id, 'js')); copy(s('LICENSE.md'), G(id, 'LICENSE'))
    patchFile(s('js/game.js'), G(id, 'js/game.js'), [
      // 操作提示改为手柄说法
      ["text: 'WASD/ARROWS\\nMOUSE\\nF\\nP\\nM',", "text: 'LEFT STICK\\nRIGHT STICK\\nOPTIONS',"],
      ["text: 'MOVE\\nAIM/FIRE\\nAUTOFIRE\\nPAUSE\\nMUTE',", "text: 'MOVE\\nAIM/FIRE\\nPAUSE',"],
      // 画布整体缩放后，鼠标坐标按实际显示尺寸换算
      ['\t$.mouse.ax = e.pageX;\n\t$.mouse.ay = e.pageY;', '\tvar r = $.cfg.getBoundingClientRect();\n\t$.mouse.ax = $.cOffset.left + ( e.clientX - r.left ) * $.cw / r.width;\n\t$.mouse.ay = $.cOffset.top + ( e.clientY - r.top ) * $.ch / r.height;'],
    ])
    write(G(id, 'index.html'), injectHead(patch(read(s('index.html')), [['</head>', '<style>html,body{height:100%;margin:0;overflow:hidden;background:radial-gradient(ellipse at center,#181818,#050505)}#wrap{left:0!important;top:0!important;margin:0!important;padding:0!important;transition:none}canvas{cursor:none}</style></head>'], [/<link rel="shortcut icon"[^>]*>/, '<link id="favicon">']])))
    adapter(id)
  },

  // Astray — Unlicense（公有领域）© Rye Terrell
  astray(s) {
    const id = 'astray'
    clean(G(id))
    for (const f of ['Box2dWeb.min.js', 'Three.js', 'keyboard.js', 'jquery.js', 'maze.js', 'ball.png', 'brick.png', 'concrete.png']) copy(s(f), G(id, f))
    copy(s('License.md'), G(id, 'LICENSE'))
    write(G(id, 'index.html'), injectHead(patch(read(s('index.html')), [
      ["loadTexture('/", "loadTexture('", true],
      ["$('#level').html('Level ' + level);", "$('#level').html('第 ' + level + ' 关');"],
      ['function onResize() {', 'function onResize() {\n                if (!camera) return;'],
      ['mazeDimension += 2;', "mazeDimension += 2;\n                            window.__astrayWin && window.__astrayWin();"],
      ["Hold down the 'I' key for instructions.", '滚动小球，找到迷宫出口'],
      ['        Level 1\n', '        第 1 关\n'],
      ['</style>', '#level,#help{font:600 34px "Microsoft YaHei",sans-serif;padding:28px 40px;text-shadow:0 2px 10px #000}#instructions{display:none}canvas{display:block}</style>'],
    ], id)))
    adapter(id)
  },
}
