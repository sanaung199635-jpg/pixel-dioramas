// 把 wallshaders.ts 里的壁纸与专辑封面渲染成图片，存入 src/assets/walls（需要先启动开发服务器）。
// 用法：node tools/bake-walls.mjs [verse,aurora,cover-0,...]
import { launch, URL_ } from '../tests/lib.mjs'
import { writeFileSync } from 'node:fs'
const only = process.argv[2]?.split(',')
const { browser, page, errors } = await launch({ w: 800, h: 500 })
await page.route('**/blank', (r) => r.fulfill({ contentType: 'text/html', body: '<html></html>' })); await page.goto(URL_ + 'blank')
const names = await page.evaluate(async () => { const m = await import('/tools/wallshaders.ts'); return [...Object.keys(m.SHADERS), ...m.COVERS.map((_, i) => 'cover-' + i)] })
for (const id of names.filter((n) => !only || only.includes(n))) {
  const cover = id.startsWith('cover-')
  const jobs = cover ? [[id, 640, 640, 0.9]] : [[id, 2560, 1600, 0.88], [id + '-s', 560, 350, 0.86]]
  for (const [name, w, h, q] of jobs) {
    const d = await page.evaluate(async ([id, cover, w, h, q]) => {
      const { SHADERS, COVERS, renderShader } = await import('/tools/wallshaders.ts')
      const b = await renderShader(cover ? COVERS[+id.slice(6)] : SHADERS[id], w, h, q)
      return new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b) })
    }, [id, cover, w, h, q])
    const buf = Buffer.from(d.split(',')[1], 'base64'); writeFileSync(`src/assets/walls/${name}.jpg`, buf); console.log(name, Math.round(buf.length / 1024) + ' KB')
  }
}
if (errors.length) console.log(errors.join('\n').slice(0, 1500))
await browser.close()
