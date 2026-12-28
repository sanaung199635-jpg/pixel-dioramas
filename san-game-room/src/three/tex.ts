// 全部贴图均在运行时用 Canvas 绘制（程序化原创），同名贴图只生成一次。
import * as THREE from 'three'
import { rng, clamp } from '../core/util'

const cache = new Map<string, any>()
export function once<T>(key: string, make: () => T): T {
  if (!cache.has(key)) cache.set(key, make())
  return cache.get(key)
}
export function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const g = c.getContext('2d', { willReadFrequently: false })!
  return [c, g] as const
}
export function tex(c: HTMLCanvasElement | HTMLImageElement, srgb = true, repeat = false) {
  const t = new THREE.CanvasTexture(c as HTMLCanvasElement)
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.anisotropy = 8
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

/** 逐像素求法线；邻点下标直接推算，不走函数调用与 Math.hypot，比直白写法快数倍 */
export function normalPixels(s: Uint8ClampedArray, d: Uint8ClampedArray, w: number, h: number, strength: number, wrap: boolean) {
  const n = w * h, H = new Uint8Array(n), k = strength / 255
  for (let i = 0, j = 0; i < n; i++, j += 4) H[i] = s[j]
  for (let y = 0; y < h; y++) {
    const row = y * w, up = y > 0 ? row - w : wrap ? (h - 1) * w : row, dn = y < h - 1 ? row + w : wrap ? 0 : row
    for (let x = 0; x < w; x++) {
      const lf = x > 0 ? x - 1 : wrap ? w - 1 : 0, rt = x < w - 1 ? x + 1 : wrap ? 0 : x, dx = (H[row + lf] - H[row + rt]) * k, dy = (H[dn + x] - H[up + x]) * k, l = 127.5 / Math.sqrt(dx * dx + dy * dy + 1), i = (row + x) * 4
      d[i] = dx * l + 127.5; d[i + 1] = dy * l + 127.5; d[i + 2] = l + 127.5; d[i + 3] = 255
    }
  }
}
/** 灰度高度图 → 切线空间法线贴图 */
export function normalFrom(src: HTMLCanvasElement, strength = 1, wrap = true) {
  const { width: w, height: h } = src
  const s = src.getContext('2d')!.getImageData(0, 0, w, h).data
  const [c, g] = canvas(w, h)
  const out = g.createImageData(w, h)
  normalPixels(s, out.data, w, h, strength, wrap)
  g.putImageData(out, 0, 0)
  return c
}

export const noiseCanvas = (size: number, seed: number, octaves: number[]) => {
  const r = rng(seed)
  const [c, g] = canvas(size, size)
  g.fillStyle = '#808080'
  g.fillRect(0, 0, size, size)
  octaves.forEach((cell, i) => {
    const n = Math.ceil(size / cell)
    const [t, tg] = canvas(n, n)
    const im = tg.createImageData(n, n)
    for (let k = 0; k < n * n; k++) { const v = r() * 255; const q = k * 4; im.data[q] = im.data[q + 1] = im.data[q + 2] = v; im.data[q + 3] = 255 }
    tg.putImageData(im, 0, 0)
    g.globalAlpha = 1 / (i + 1.4)
    g.imageSmoothingEnabled = cell > 1
    g.drawImage(t, 0, 0, size, size)
  })
  g.globalAlpha = 1
  return c
}

/** 磨砂塑料外壳的细微颗粒 */
const detail = (t: THREE.Texture, k: number) => { t.repeat.set(k, k); t.anisotropy = 16; return t }
/** 高光面板的橘皮纹：约 1.5 毫米的极浅起伏，让反射不至于像镜子 */
export const peelNormal = () => once('peel', () => detail(tex(normalFrom(blurred(noiseCanvas(512, 41, [9, 15]), 3), 3), false, true), 1.4))
/** 磨砂面板：细微颗粒 + 稍粗的蚀纹 */
export const satinNormal = () => once('satin', () => detail(tex(normalFrom(noiseCanvas(1024, 43, [1, 2, 4]), 1), false, true), 6))
/** 粗糙度起伏（绿色通道 0.9–1）：手感留下的不均匀 */
export const smudge = () => once('smudge', () => { const N = 512, [c, g] = canvas(N, N); g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, N, N); g.globalAlpha = 0.16; g.drawImage(blurred(noiseCanvas(N, 47, [70, 34, 12]), 4), 0, 0); g.globalAlpha = 0.05; g.drawImage(noiseCanvas(N, 48, [1, 2]), 0, 0); return detail(tex(c, false, true), 0.9) })
/** 环形拉丝：沿圆周方向连续、沿半径方向变化 */
export const brushedNormal = () => once('brushed', () => { const N = 512, r = rng(51), [c, g] = canvas(N, N); for (let y = 0; y < N; y++) { const v = 110 + r() * 60; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, y, N, 1) } g.globalAlpha = 0.25; for (let i = 0; i < 2600; i++) { const v = r() * 255; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(r() * N, r() * N, 60 + r() * 260, 1) } return detail(tex(normalFrom(c, 1.2), false, true), 1) })
export function blurred(src: HTMLCanvasElement, px: number) { const { width: w } = src, [c, g] = canvas(w, w); g.filter = `blur(${px}px)`; for (const x of [-w, 0, w]) for (const y of [-w, 0, w]) g.drawImage(src, x, y); return c }
/** 织物：经纬交织 */
export const fabricMaps = () => once('fabric', () => {
  const N = 512, r = rng(9), [c, g] = canvas(N, N), [hC, h] = canvas(N, N)
  g.fillStyle = '#c8c8c8'; g.fillRect(0, 0, N, N); h.fillStyle = '#404040'; h.fillRect(0, 0, N, N)
  for (let y = 0; y < N; y += 8) for (let x = 0; x < N; x += 8) {
    const o = ((x + y) / 8) % 2, v = 170 + r() * 70
    g.fillStyle = `rgb(${v},${v},${v})`; h.fillStyle = o ? '#b0b0b0' : '#7a7a7a'
    if (o) { g.fillRect(x, y + 1, 8, 6); h.fillRect(x, y + 1, 8, 6) } else { g.fillRect(x + 1, y, 6, 8); h.fillRect(x + 1, y, 6, 8) }
  }
  return { map: tex(c, true, true), normal: tex(normalFrom(hC, 1.6), false, true) }
})
/** 主板：走线、过孔、焊盘与丝印 */
export const pcbMaps = () => once('pcb', () => {
  const W = 2048, H = 1024, r = rng(88)
  const [c, g] = canvas(W, H), [hC, h] = canvas(W, H), [mC, m] = canvas(W, H)
  g.fillStyle = '#0c1213'; g.fillRect(0, 0, W, H)
  h.fillStyle = '#606060'; h.fillRect(0, 0, W, H)
  m.fillStyle = 'rgb(0,120,20)'; m.fillRect(0, 0, W, H) // G 粗糙度 B 金属度
  g.lineJoin = h.lineJoin = 'round'
  for (let i = 0; i < 330; i++) {
    let x = r() * W, y = r() * H
    const bundle = 1 + ((r() * 7) | 0), gap = 6
    const pts: [number, number][] = [[x, y]]
    let dir = ((r() * 8) | 0) * (Math.PI / 4)
    for (let s = 0; s < 3 + r() * 4; s++) { const l = 30 + r() * 190; x += Math.cos(dir) * l; y += Math.sin(dir) * l; pts.push([x, y]); dir += (r() < 0.5 ? -1 : 1) * (Math.PI / 4) }
    for (let b = 0; b < bundle; b++) {
      const path = new Path2D()
      pts.forEach(([px, py], k) => (k ? path.lineTo(px + b * gap, py + b * gap * 0.4) : path.moveTo(px + b * gap, py + b * gap * 0.4)))
      g.strokeStyle = r() < 0.12 ? '#3a4a3c' : '#1b2a2b'; g.lineWidth = 2.2; g.stroke(path)
      h.strokeStyle = '#8c8c8c'; h.lineWidth = 2.6; h.stroke(path)
    }
  }
  const pad = (x: number, y: number, w: number, hh: number, col = '#c79a52') => {
    g.fillStyle = col; g.fillRect(x, y, w, hh); h.fillStyle = '#b8b8b8'; h.fillRect(x, y, w, hh); m.fillStyle = 'rgb(0,70,255)'; m.fillRect(x, y, w, hh)
  }
  for (let i = 0; i < 1500; i++) {
    const x = r() * W, y = r() * H, s = 2 + r() * 2
    g.fillStyle = '#b48a48'; g.beginPath(); g.arc(x, y, s, 0, 7); g.fill()
    m.fillStyle = 'rgb(0,80,255)'; m.beginPath(); m.arc(x, y, s, 0, 7); m.fill()
    g.fillStyle = '#050707'; g.beginPath(); g.arc(x, y, s * 0.45, 0, 7); g.fill()
  }
  for (let i = 0; i < 90; i++) {
    const x = r() * W, y = r() * H, n = 4 + ((r() * 12) | 0), v = r() < 0.5
    for (let k = 0; k < n; k++) for (const o of [0, 34]) v ? pad(x + k * 9, y + o, 5, 13) : pad(x + o, y + k * 9, 13, 5)
  }
  g.fillStyle = 'rgba(225,232,235,.72)'
  g.font = '15px "Consolas",monospace'
  for (let i = 0; i < 260; i++) g.fillText(`${'RCULQ'[(r() * 5) | 0]}${1000 + ((r() * 8999) | 0)}`, r() * W, r() * H)
  g.font = '600 26px "Consolas",monospace'
  g.fillText('SAN-GR  MAIN BOARD  REV.S1', 880, 990)
  const o = [tex(c, true, true), tex(normalFrom(hC, 1.6), false, true), tex(mC, false, true)] as const
  o.forEach((t) => t.repeat.set(1 / 2.4, 1 / 1.2))
  return { map: o[0], normal: o[1], orm: o[2] }
})
/** 裸片显微图案 */
export const dieMaps = () => once('die', () => {
  const N = 2048
  const r = rng(2026)
  const [c, g] = canvas(N, N)
  const [hC, h] = canvas(N, N)
  g.fillStyle = '#0b0a12'; g.fillRect(0, 0, N, N)
  h.fillStyle = '#404040'; h.fillRect(0, 0, N, N)
  const pal = ['#2c3f63', '#3d2f5f', '#5b3a4a', '#6a4f2c', '#1f4c55', '#2a5a48', '#47506e', '#6b3f5d', '#7a6038', '#35456f']
  const fill = (x: number, y: number, w: number, hh: number) => {
    const col = pal[(r() * pal.length) | 0]
    g.fillStyle = col; g.globalAlpha = 0.75 + r() * 0.25; g.fillRect(x, y, w, hh); g.globalAlpha = 1
    const lv = 70 + r() * 70
    h.fillStyle = `rgb(${lv},${lv},${lv})`; h.fillRect(x, y, w, hh)
    const kind = r()
    const line = (alpha: number, lx: number, ly: number, lw: number, lh: number) => {
      g.fillStyle = `rgba(255,236,200,${alpha})`; g.fillRect(lx, ly, lw, lh)
      h.fillStyle = `rgba(255,255,255,${alpha * 2})`; h.fillRect(lx, ly, lw, lh)
    }
    if (kind < 0.36) { // SRAM 阵列
      const s = 5 + ((r() * 5) | 0)
      for (let i = x; i < x + w - 1; i += s) line(0.1 + r() * 0.12, i, y, 1.4, hh)
      const s2 = 14 + r() * 26
      for (let j = y; j < y + hh; j += s2) line(0.32, x, j, w, 2)
    } else if (kind < 0.66) { // 标准单元
      const s = 7
      for (let j = y; j < y + hh; j += s) {
        let i = x
        while (i < x + w) { const l = 4 + r() * 38; if (r() > 0.32) line(0.06 + r() * 0.22, i, j, Math.min(l, x + w - i), 3); i += l + 3 }
      }
    } else if (kind < 0.86) { // 运算阵列
      const s = 24 + r() * 22
      for (let i = x + 3; i < x + w - s * 0.7; i += s) for (let j = y + 3; j < y + hh - s * 0.7; j += s) {
        line(0.12 + r() * 0.16, i, j, s * 0.72, s * 0.72); line(0.24, i + s * 0.2, j + s * 0.2, s * 0.32, s * 0.32)
      }
    } else for (let k = 0; k < (w * hh) / 160; k++) line(r() * 0.3, x + r() * w, y + r() * hh, 2 + r() * 8, 2)
    g.strokeStyle = 'rgba(0,0,0,.75)'; g.lineWidth = 5; g.strokeRect(x, y, w, hh)
    h.strokeStyle = '#101010'; h.lineWidth = 5; h.strokeRect(x, y, w, hh)
  }
  const split = (x: number, y: number, w: number, hh: number, d: number) => {
    if (d <= 0 || (w < 150 && hh < 150) || (d < 3 && r() < 0.16)) return fill(x, y, w, hh)
    const f = 0.3 + r() * 0.4
    if (w > hh) { split(x, y, w * f, hh, d - 1); split(x + w * f, y, w * (1 - f), hh, d - 1) }
    else { split(x, y, w, hh * f, d - 1); split(x, y + hh * f, w, hh * (1 - f), d - 1) }
  }
  split(44, 44, N - 88, N - 88, 7)
  // 对称的 GPU 核心阵列
  for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) { const s = 164; fill(1120 + i * s, 1180 + j * s, s - 8, s - 8) }
  for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) fill(120 + i * 152, 150 + j * 200, 144, 192)
  // 金色供电网与焊盘环
  g.globalAlpha = 0.18; g.fillStyle = '#ffcf87'
  for (let i = 0; i < N; i += 64) { g.fillRect(i, 0, 3, N); g.fillRect(0, i, N, 3) }
  g.globalAlpha = 1
  for (let i = 24; i < N - 24; i += 26) for (const [x, y] of [[i, 12], [i, N - 28], [12, i], [N - 28, i]]) {
    g.fillStyle = '#d9a860'; g.fillRect(x, y, 15, 15); h.fillStyle = '#fff'; h.fillRect(x, y, 15, 15)
  }
  return { map: tex(c), normal: tex(normalFrom(hC, 2.2, false), false) }
})

export const roundGlow = () => once('roundGlow', () => {
  const [c, g] = canvas(256, 256)
  const k = g.createRadialGradient(128, 128, 0, 128, 128, 128)
  k.addColorStop(0, 'rgba(255,255,255,1)'); k.addColorStop(0.25, 'rgba(255,255,255,.55)'); k.addColorStop(0.6, 'rgba(255,255,255,.12)'); k.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = k; g.fillRect(0, 0, 256, 256)
  return tex(c)
})
export const woodMaps = () => once('wood', () => {
  const W = 2048, H = 1024, r = rng(5)
  const [c, g] = canvas(W, H), [hC, h] = canvas(W, H)
  const planks = 5, ph = H / planks
  h.fillStyle = '#808080'; h.fillRect(0, 0, W, H)
  for (let p = 0; p < planks; p++) {
    const base = 26 + r() * 6
    g.fillStyle = `hsl(${base},${34 + r() * 8}%,${25 + r() * 7}%)`; g.fillRect(0, p * ph, W, ph)
    g.save(); g.beginPath(); g.rect(0, p * ph, W, ph); g.clip()
    h.save(); h.beginPath(); h.rect(0, p * ph, W, ph); h.clip()
    const cy = p * ph + r() * ph, f = 0.002 + r() * 0.002, ph0 = r() * 9
    for (let i = 0; i < 150; i++) {
      const o = (i - 75) * (2 + r() * 2.2)
      const dark = r() < 0.5
      g.strokeStyle = dark ? `rgba(28,12,4,${0.08 + r() * 0.24})` : `rgba(236,180,120,${0.03 + r() * 0.09})`
      h.strokeStyle = `rgba(0,0,0,${dark ? 0.3 : 0.05})`
      g.lineWidth = h.lineWidth = 0.6 + r() * 2
      g.beginPath(); h.beginPath()
      for (let x = 0; x <= W; x += 32) {
        const y = cy + o * (1 + 0.45 * Math.sin(x * f + ph0)) + Math.sin(x * f * 3 + ph0) * 9
        x ? (g.lineTo(x, y), h.lineTo(x, y)) : (g.moveTo(x, y), h.moveTo(x, y))
      }
      g.stroke(); h.stroke()
    }
    g.restore(); h.restore()
    g.fillStyle = 'rgba(8,3,1,.85)'; g.fillRect(0, p * ph - 1.5, W, 3)
    h.fillStyle = '#000'; h.fillRect(0, p * ph - 2, W, 4)
  }
  return { map: tex(c, true, true), normal: tex(normalFrom(hC, 1.3), false, true) }
})
export const marbleMap = () => once('marble', () => {
  const N = 1024, r = rng(17)
  const [c, g] = canvas(N, N)
  g.fillStyle = '#0d0e12'; g.fillRect(0, 0, N, N)
  g.globalAlpha = 0.24; g.drawImage(noiseCanvas(N, 3, [200, 90, 40]), 0, 0); g.globalAlpha = 0.86; g.fillStyle = '#0c0d11'; g.fillRect(0, 0, N, N); g.globalAlpha = 1
  for (let i = 0; i < 26; i++) {
    let x = r() * N, y = r() * N, a = r() * 6.3
    g.strokeStyle = `rgba(210,214,226,${0.05 + r() * 0.22})`; g.lineWidth = 0.5 + r() * 1.7; g.beginPath(); g.moveTo(x, y)
    for (let k = 0; k < 60; k++) { a += (r() - 0.5) * 0.7; x += Math.cos(a) * 17; y += Math.sin(a) * 17; g.lineTo(x, y) }
    g.stroke()
  }
  return tex(c, true, true)
})

/** 文字标签（丝印 / 铭牌 / 霓虹） */
export function label(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  return once('lb:' + key, () => { const [c, g] = canvas(w, h); draw(g, w, h); return tex(c) })
}
