// 零依赖静态服务器：npm run preview / 一键启动都用它。游戏在沙箱 iframe（不透明源）中加载模块与贴图，需要 CORS 头。
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json' }

export function serve({ dir, port = 5191, host = '127.0.0.1', strict = false }) {
  const base = resolve(dir)
  const srv = createServer((req, res) => {
    const head = { 'Access-Control-Allow-Origin': '*', 'X-Content-Type-Options': 'nosniff' }
    let p
    try { p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)) } catch { res.writeHead(400, head).end(); return }
    let f = join(base, p)
    if (f !== base && !f.startsWith(base + sep)) { res.writeHead(403, head).end(); return }
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html')
    if (!existsSync(f)) { res.writeHead(404, { ...head, 'Content-Type': 'text/plain; charset=utf-8' }).end('404'); return }
    const st = statSync(f), ext = extname(f).toLowerCase()
    head['Content-Type'] = MIME[ext] || (/LICENSE/i.test(f) ? MIME['.txt'] : 'application/octet-stream')
    head['Cache-Control'] = /[\\/]assets[\\/].*-[\w-]{8}\./.test(f) ? 'public, max-age=31536000, immutable' : 'no-cache'
    head['Last-Modified'] = st.mtime.toUTCString()
    if (req.headers['if-modified-since'] === head['Last-Modified']) { res.writeHead(304, head).end(); return }
    const r = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '')
    if (r) {
      const a = r[1] ? +r[1] : Math.max(0, st.size - +r[2]), b = r[1] && r[2] ? Math.min(+r[2], st.size - 1) : st.size - 1
      res.writeHead(206, { ...head, 'Content-Range': `bytes ${a}-${b}/${st.size}`, 'Accept-Ranges': 'bytes', 'Content-Length': b - a + 1 })
      createReadStream(f, { start: a, end: b }).pipe(res)
    } else {
      res.writeHead(200, { ...head, 'Content-Length': st.size, 'Accept-Ranges': 'bytes' })
      if (req.method === 'HEAD') res.end(); else createReadStream(f).pipe(res)
    }
  })
  return new Promise((ok, no) => {
    let tries = 0
    srv.on('error', (e) => { if (e.code === 'EADDRINUSE' && !strict && tries++ < 20) srv.listen(++port, host); else no(e) })
    srv.on('listening', () => ok({ port, url: `http://localhost:${port}/`, close: () => srv.close() }))
    srv.listen(port, host)
  })
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..')
  const dir = process.argv[2] || join(root, 'dist')
  if (!existsSync(join(dir, 'index.html'))) { console.error('没有找到构建产物，请先运行 npm run build'); process.exit(1) }
  const s = await serve({ dir, port: +(process.env.PORT || 5191) })
  console.log('SAN GAME ROOM 已启动：' + s.url)
}
