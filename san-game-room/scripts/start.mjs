// 一键启动：需要时安装依赖并构建 → 启动本地服务 → 打开浏览器。已构建过则无需联网。
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { serve } from './serve.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), PORT = +(process.env.PORT || 5191)
process.chdir(root)
const openUrl = (u) => { if (process.env.SGR_NO_OPEN) return; const [c, a] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', u]] : process.platform === 'darwin' ? ['open', [u]] : ['xdg-open', [u]]; spawn(c, a, { detached: true, stdio: 'ignore', windowsVerbatimArguments: true }).unref() }
const run = (cmd) => { const r = spawnSync(cmd, { stdio: 'inherit', shell: true }); if (r.status) { console.error(`\n命令失败：${cmd}\n请检查网络连接后重试。`); process.exit(1) } }
const newest = (p) => (statSync(p).isDirectory() ? Math.max(0, ...readdirSync(p).map((f) => newest(join(p, f)))) : statSync(p).mtimeMs)

console.log('\n  SAN GAME ROOM — 三维虚拟主机游戏房\n')
const [maj, min] = process.versions.node.split('.').map(Number)
if (maj < 20 || (maj === 20 && min < 19)) { console.error(`当前 Node.js ${process.versions.node} 版本过低，需要 20.19 或更高。`); process.exit(1) }

// 存档与网址（含端口）绑定：若已在运行，直接打开同一个地址，避免换端口后看不到存档
const url = `http://localhost:${PORT}/`
const running = await fetch(url, { signal: AbortSignal.timeout(1500) }).then((r) => r.text()).then((t) => t.includes('SAN GAME ROOM')).catch(() => false)
if (running) { console.log('已经在运行：' + url); openUrl(url); process.exit(0) }

const built = existsSync('dist/index.html') ? statSync('dist/index.html').mtimeMs : 0
if (Math.max(newest('src'), newest('index.html'), newest('public')) > built) {
  if (!existsSync('node_modules/vite')) { console.log('首次运行：正在安装依赖（需要联网）…'); run('npm install --ignore-scripts --no-fund --no-audit') }
  console.log('正在构建…'); run('npm run build')
}
const s = await serve({ dir: join(root, 'dist'), port: PORT })
if (s.port !== PORT) console.log(`注意：端口 ${PORT} 被其他程序占用，已改用 ${s.port}。存档按地址保存，请在“设置 → 数据与备份”中导出 / 导入。`)
console.log('已启动：' + s.url + '\n关闭此窗口即可停止。\n')
openUrl(s.url)
