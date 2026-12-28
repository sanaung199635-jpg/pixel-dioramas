// 一键启动：安装依赖 → 构建 → 启动本地服务并打开浏览器。
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
process.chdir(root)
const run = (cmd) => { const r = spawnSync(cmd, { stdio: 'inherit', shell: true }); if (r.status) { console.error(`\n命令失败：${cmd}\n请检查网络连接后重试。`); process.exit(1) } }
const newest = (p) => (statSync(p).isDirectory() ? Math.max(0, ...readdirSync(p).map((f) => newest(join(p, f)))) : statSync(p).mtimeMs)
console.log('\n  MacVerse — 电脑中的电脑\n')
if (!existsSync('node_modules/vite')) { console.log('首次运行：正在安装依赖…'); run('npm install --no-fund --no-audit') }
if (!existsSync('dist/index.html') || Math.max(newest('src'), newest('index.html'), newest('public')) > statSync('dist/index.html').mtimeMs) { console.log('正在构建…'); run('npm run build') }
const { preview } = await import('vite')
const s = await preview({ preview: { port: 5189, open: !process.env.MACVERSE_NO_OPEN } })
console.log('\n已启动：' + s.resolvedUrls.local[0] + '\n关闭此窗口即可停止。\n')
