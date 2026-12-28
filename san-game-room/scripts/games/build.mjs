// 编译 vendor/ 中的游戏源码 → public/games/<id>/（产物已随项目附带，仅修改游戏源码后才需要重跑）
import { build } from 'esbuild'
import { clean, copy, existsSync, injectHead, join, read, root, write } from './lib.mjs'
const V = (id, ...p) => join(root, 'vendor', id, ...p)
const G = (id, ...p) => join(root, 'public/games', id, ...p)
const nm = (...p) => join(root, 'node_modules', ...p)
const adapter = (id) => copy(join(root, 'scripts/games/adapters', id + '.js'), G(id, 'adapter.js'))
const raw = { name: 'raw', setup(b) { b.onResolve({ filter: /\?raw$/ }, (a) => ({ path: join(a.resolveDir, a.path.slice(0, -4)), namespace: 'raw' })); b.onLoad({ filter: /.*/, namespace: 'raw' }, (a) => ({ contents: read(a.path), loader: 'text' })) } }
const bundle = (entry, out, o = {}) => build({ entryPoints: [entry], outfile: out, bundle: true, format: 'esm', minify: true, target: 'es2022', legalComments: 'none', logLevel: 'warning', plugins: [raw], ...o })
const threeLicense = (ver, out) => copy(nm(ver, 'LICENSE'), out)

const page = (title, css, body, js = 'game.js') => injectHead(`<!doctype html>
<html lang="zh-CN">
<head>
<title>${title}</title>
<style>${css}</style>
</head>
<body>
${body}
<script type="module" src="${js}"></script>
</body>
</html>
`)

const jobs = {
  async racing() {
    clean(G('racing'))
    await bundle(V('racing/js/main.js'), G('racing/game.js'), {
      alias: { 'three/addons': nm('three-r185/examples/jsm'), three: nm('three-r185/build/three.module.js') },
    })
    copy(V('racing/js/EngineWorklet.js'), G('racing/EngineWorklet.js'))
    for (const d of ['models', 'audio', 'sprites', 'LICENSE']) copy(V('racing', d), G('racing', d))
    threeLicense('three-r185', G('racing/LICENSE.three.txt'))
    if (existsSync(nm('crashcat/LICENSE'))) copy(nm('crashcat/LICENSE'), G('racing/LICENSE.crashcat.txt'))
    write(G('racing/index.html'), page('Starter Kit Racing', 'body{margin:0;overflow:hidden;background:#adb2ba}canvas{display:block}#lap-timer{zoom:2;font-family:"Microsoft YaHei",sans-serif}', ''))
    adapter('racing')
  },
  async 'pixel-pitch'() {
    const id = 'pixel-pitch'
    clean(G(id))
    await bundle(V(id, 'src/main.ts'), G(id, 'game.js'), { define: { __BUILD_INFO__: '"SAN GAME ROOM"', 'import.meta.env.DEV': 'false' } })
    copy(V(id, 'LICENSE'), G(id, 'LICENSE'))
    write(G(id, 'index.html'), page('Pixel Pitch', 'html,body{margin:0;height:100%;background:repeating-linear-gradient(90deg,#1d4a1d 0 120px,#215321 120px 240px);overflow:hidden}body{display:flex;align-items:center;justify-content:center}body::before{content:"";position:fixed;inset:0;background:radial-gradient(ellipse at center,transparent 30%,rgba(4,8,20,.88))}canvas{image-rendering:pixelated;display:block;position:relative;box-shadow:0 0 90px #000}', '<canvas id="game"></canvas>'))
    adapter(id)
  },
  async avalanche() {
    const id = 'avalanche'
    clean(G(id))
    await bundle(V(id, 'src/main.ts'), G(id, 'game.js'), { define: { 'import.meta.env.DEV': 'false' } })
    copy(V(id, 'LICENSE'), G(id, 'LICENSE'))
    write(G(id, 'index.html'), page('Avalanche Run', 'html,body{margin:0;height:100%;background:#f2f7ff;overflow:hidden}canvas{display:block;width:100vw;height:100vh;outline:none}', '<canvas id="game" tabindex="0"></canvas>'))
    adapter(id)
  },
  async minigolf() {
    const id = 'minigolf'
    clean(G(id))
    copy(join(root, 'scripts/games/golf-play.ts'), V(id, 'src/play.ts'))
    await bundle(V(id, 'src/play.ts'), G(id, 'game.js'), {
      alias: { $lib: V(id, 'src/lib'), 'three/examples/jsm': nm('three-r155/examples/jsm'), 'three/addons': nm('three-r155/examples/jsm'), three: nm('three-r155/build/three.module.js') },
      tsconfigRaw: { compilerOptions: { useDefineForClassFields: false } },
    })
    for (const d of ['models', 'textures', 'sounds']) copy(V(id, 'static', d), G(id, d))
    copy(V(id, 'LICENSE'), G(id, 'LICENSE'))
    threeLicense('three-r155', G(id, 'LICENSE.three.txt'))
    write(G(id, 'index.html'), page('Mini Golf Mania', read(join(root, 'scripts/games/golf.css')), read(join(root, 'scripts/games/golf.html'))))
    write(G(id, 'adapter.js'), '/* 适配器内置于 game.js（源码：scripts/games/golf-play.ts） */\n')
  },
}
const only = process.argv.slice(2)
for (const id of only.length ? only : Object.keys(jobs)) {
  if (!jobs[id]) { console.error('没有构建任务：' + id); process.exit(1) }
  const t = Date.now(); await jobs[id](); console.log('✓ 编译', id, Date.now() - t + 'ms')
}
