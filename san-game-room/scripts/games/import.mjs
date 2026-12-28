// 从上游仓库的本地克隆导入游戏源码，并记录全部修改（补丁即文档）。
// 用法：node scripts/games/import.mjs <克隆目录> [游戏 id...]
// 免构建的游戏直接写入 public/games/<id>；需要编译的写入 vendor/<id>，再由 build.mjs 编译。
import { clean, copy, existsSync, HEAD, injectHead, join, patch, patchFile, read, readdirSync, root, write } from './lib.mjs'

const [, , SRC, ...only] = process.argv
if (!SRC || !existsSync(SRC)) { console.error('用法：node scripts/games/import.mjs <克隆目录> [id...]'); process.exit(1) }
const V = (id, ...p) => join(root, 'vendor', id, ...p)
const G = (id, ...p) => join(root, 'public/games', id, ...p)
const adapters = join(root, 'scripts/games/adapters')

const jobs = {
  // ① Starter Kit Racing — MIT © Kenney, mrdoob
  racing(s) {
    clean(V('racing'))
    for (const d of ['js', 'models', 'audio', 'sprites', 'LICENSE', 'README.md']) copy(s(d), V('racing', d))
    patchFile(s('js/LapTimer.js'), V('racing/js/LapTimer.js'), [
      ['\tcompleteLap() {\n', "\tcompleteLap() {\n\n\t\twindow.Room.event( 'lap', { time: this.currentLapTime, lap: this.lap } );\n"],
      ["'<div class=\"row\"><span class=\"label\">LAP</span>", "'<div class=\"row\"><span class=\"label\">圈数</span>"],
      ['>LAST<', '>上一圈<'], ['>BEST<', '>最佳<'],
    ])
    // 编译成单文件后 worklet 需要独立地址；默认竞速缩放与 HUD 放大适配电视
    patchFile(s('js/Audio.js'), V('racing/js/Audio.js'), [["new URL( './EngineWorklet.js', import.meta.url )", "new URL( 'EngineWorklet.js', location.href )"]])
    patchFile(s('js/main.js'), V('racing/js/main.js'), [
      ['\tconst timer = new THREE.Timer();', "\twindow.__racing = { vehicle, lapTimer };\n\n\tconst timer = new THREE.Timer();"],
    ])
  },

  // ② Pixel Pitch — MIT © Pixel Pitch contributors
  'pixel-pitch'(s) {
    const id = 'pixel-pitch'
    clean(V(id))
    for (const d of ['src', 'LICENSE', 'README.md', 'CHANGELOG.md', 'tsconfig.json']) copy(s(d), V(id, d))
    // 移除配乐：乐谱与音序器整体替换为空实现
    clean(V(id, 'src/engine/sequencer.ts'))
    write(V(id, 'src/game/audio/tunes.ts'), "/** SAN GAME ROOM：按集成要求移除了配乐，仅保留同名空接口。 */\nexport const music = { play(_id: string | null): void {}, setEnabled(_on: boolean): void {} };\n")
    patchFile(s('src/app/scenes/match.ts'), V(id, 'src/app/scenes/match.ts'), [
      ['    this.sounds = new MatchSounds(this.match);\n', "    this.sounds = new MatchSounds(this.match);\n    (window as any).__pitch.match = this;\n    this.match.on((e) => (window as any).__pitch.onEvent(e, this.match, this.cfg));\n"],
      ['  private leave(next: Scene): void {\n', "  private leave(next: Scene): void {\n    (window as any).__pitch.match = null;\n"],
    ])
    patchFile(s('src/main.ts'), V(id, 'src/main.ts'), [
      ["const app = new App(g, input);\n", "const app = new App(g, input);\n(window as any).__pitch.app = app;\n"],
      [/\/\/ Handy for poking[\s\S]*?\n}\n/, ''],
    ])
    // 键盘由宿主统一转成虚拟手柄，游戏内不再单列键盘设备
    patchFile(s('src/app/app.ts'), V(id, 'src/app/app.ts'), [['    this.input.keyboardSets = this.scheme.keyboard;', '    this.input.keyboardSets = [];']])
    patchFile(s('src/app/scenes/title.ts'), V(id, 'src/app/scenes/title.ts'), [
      ['if (app.settings.seenVersion !== LATEST &&', 'if (LATEST === "" &&'],
      ["'M = MUTE    F11 = FULL SCREEN'", "'STICK = MOVE    A = PASS    X = SHOOT'"],
    ])
    patchFile(s('src/app/scenes/options.ts'), V(id, 'src/app/scenes/options.ts'), [[/\n      \{ label: 'MUSIC'[^\n]*\n/, '\n']])
  },

  // ⑤ Avalanche Run — MIT
  avalanche(s) {
    const id = 'avalanche'
    clean(V(id))
    for (const d of ['src', 'LICENSE', 'README.md', 'tsconfig.json']) copy(s(d), V(id, d))
    patchFile(s('src/main.ts'), V(id, 'src/main.ts'), [
      ['  if (import.meta.env.DEV) (window as unknown as { avalanche: Game }).avalanche = next;', '  (window as unknown as { avalanche: Game }).avalanche = next;'],
      [/\/\/ Dev aid: `avalancheAdvance[\s\S]*?\n}\n/, ''],
    ])
    patchFile(s('src/game.ts'), V(id, 'src/game.ts'), [
      ['    const multiplier = this.multiplier;\n    const gained', "    (window as any).Room.event('trick', { trick });\n    const multiplier = this.multiplier;\n    const gained"],
    ])
    // 移除自动生成的配乐，音效与雪崩轰鸣保留
    patchFile(s('src/sound.ts'), V(id, 'src/sound.ts'), [
      ["import { effects, music, rumble,", 'import { effects, rumble,'],
      ['music: music(), ', 'music: new Float32Array(2), '],
      ["['Music + sound', 'Sound effects only', 'Muted']", "['Sound effects', 'Sound effects', 'Muted']"],
      ['  startMusic() {\n    this.wantMusic = true;', '  startMusic() {\n    return; // SAN GAME ROOM：无配乐\n    this.wantMusic = true;'],
    ])
  },
}

const repo = {
  racing: 'Starter-Kit-Racing', 'pixel-pitch': 'retro-football', avalanche: 'avalanche-run-web',
}
const extra = await import('./import-static.mjs').catch((e) => { if (e.code === 'ERR_MODULE_NOT_FOUND') return null; throw e })
if (extra) { Object.assign(jobs, extra.jobs); Object.assign(repo, extra.repo) }
const ctx = { V, G, SRC }
for (const id of only.length ? only : Object.keys(jobs)) {
  jobs[id]((...p) => join(SRC, repo[id], ...p), ctx)
  console.log('✓ 导入', id)
}
void adapters; void HEAD; void injectHead; void patch; void read; void readdirSync
