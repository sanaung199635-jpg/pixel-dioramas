// 把预处理后的原始像素压缩成 KTX2（UASTC + Zstd，运行时转为 BC7，显存约为原来的四分之一）。
// 用法：node scripts/assets/encode.mjs <缓存目录> [名称前缀…]
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
const OUT = join(fileURLToPath(import.meta.url), '../../../public/tex')
if (isMainThread) {
  const [dir, ...pick] = process.argv.slice(2), src = join(dir, 'out'), all = readdirSync(src).filter((f) => f.endsWith('.raw') && (!pick.length || pick.some((p) => f.startsWith(p)))); mkdirSync(OUT, { recursive: true }); let i = 0, tot = 0
  await Promise.all(Array.from({ length: Math.min(10, cpus().length - 4) }, () => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: src }); const next = () => (i < all.length ? w.postMessage(all[i++]) : (w.terminate(), ok())); w.on('message', (m) => { if (m.err) { console.log('✗', m.f, m.err); process.exitCode = 1 } else { tot += m.n; console.log('✓', m.f, (m.n / 1e6).toFixed(2) + 'MB', m.ms + 'ms') } next() }); w.on('error', no); next() })))
  console.log(all.length, '张，共', (tot / 1e6).toFixed(1) + 'MB')
} else {
  const { encodeToKTX2 } = await import('ktx2-encoder')
  parentPort.on('message', async (f) => { const t = Date.now(); try {
    const raw = new Uint8Array(readFileSync(join(workerData, f))), s = Math.round(Math.sqrt(raw.length / 4)), kind = f.slice(-5, -4), srgb = kind === 'c' || kind === 'e'
    const out = await encodeToKTX2(raw, { isUASTC: true, uastcLDRQualityLevel: 1, generateMipmap: true, needSupercompression: true, isPerceptual: srgb, isSetKTX2SRGBTransferFunc: srgb, isNormalMap: kind === 'n', enableRDO: true, rdoQualityLevel: kind === 'n' ? 0.6 : 1.2, isKTX2File: true, isYFlip: false, imageDecoder: async () => ({ data: raw, width: s, height: s }) })
    writeFileSync(join(OUT, f.replace('.raw', '.ktx2')), out); parentPort.postMessage({ f, n: out.length, ms: Date.now() - t })
  } catch (e) { parentPort.postMessage({ f, err: String(e?.message ?? e) }) } })
}
