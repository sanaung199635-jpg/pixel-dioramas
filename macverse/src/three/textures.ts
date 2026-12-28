// 全部贴图均在运行时用 Canvas 绘制，跨图层共享（同一份 CPU 数据供每层电脑复用）。
import * as THREE from 'three'
import { APPLE_PATH } from './geometry'
import { KEYS, KB_Z, PITCH_X, PITCH_Z, COLS, ROWS, isLetter, keyRect } from './keys'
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

/** 灰度高度图 → 切线空间法线贴图 */
export function normalFrom(src: HTMLCanvasElement, strength = 1, wrap = true) {
  const { width: w, height: h } = src
  const s = src.getContext('2d')!.getImageData(0, 0, w, h).data
  const [c, g] = canvas(w, h)
  const out = g.createImageData(w, h), d = out.data
  const H = (x: number, y: number) => {
    if (wrap) { x = (x + w) % w; y = (y + h) % h } else { x = clamp(x, 0, w - 1); y = clamp(y, 0, h - 1) }
    return s[(y * w + x) * 4]
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = ((H(x - 1, y) - H(x + 1, y)) / 255) * strength
    const dy = ((H(x, y + 1) - H(x, y - 1)) / 255) * strength
    const l = 1 / Math.hypot(dx, dy, 1), i = (y * w + x) * 4
    d[i] = (dx * l * 0.5 + 0.5) * 255
    d[i + 1] = (dy * l * 0.5 + 0.5) * 255
    d[i + 2] = (l * 0.5 + 0.5) * 255
    d[i + 3] = 255
  }
  g.putImageData(out, 0, 0)
  return c
}

const noiseCanvas = (size: number, seed: number, octaves: number[]) => {
  const r = rng(seed)
  const [c, g] = canvas(size, size)
  g.fillStyle = '#808080'
  g.fillRect(0, 0, size, size)
  octaves.forEach((cell, i) => {
    const n = Math.ceil(size / cell)
    const [t, tg] = canvas(n, n)
    const im = tg.createImageData(n, n)
    for (let k = 0; k < n * n; k++) { const v = r() * 255; im.data.set([v, v, v, 255], k * 4) }
    tg.putImageData(im, 0, 0)
    g.globalAlpha = 1 / (i + 1.4)
    g.imageSmoothingEnabled = cell > 1
    g.drawImage(t, 0, 0, size, size)
  })
  g.globalAlpha = 1
  return c
}

/** 喷砂阳极氧化铝的微观颗粒 */
export const blastNormal = () => once('blast', () => {
  const t = tex(normalFrom(noiseCanvas(512, 7, [1, 2, 3]), 0.9), false, true)
  t.repeat.set(7, 7)
  return t
})
export const blastRough = () => once('blastR', () => {
  const [c, g] = canvas(512, 512)
  g.drawImage(noiseCanvas(512, 9, [1, 2, 5]), 0, 0)
  g.globalAlpha = 0.72
  g.fillStyle = '#d2d2d2'
  g.fillRect(0, 0, 512, 512)
  const t = tex(c, false, true)
  t.repeat.set(3, 3)
  return t
})
export const plasticNormal = () => once('plastic', () => {
  const t = tex(normalFrom(noiseCanvas(256, 21, [1, 2]), 0.5), false, true)
  t.repeat.set(9, 9)
  return t
})

/** 整张键盘的字符图集：UV 直接等于键盘平面坐标 */
export const KB_W = COLS * PITCH_X
export const KB_D = ROWS * PITCH_Z
export const keyLegends = () => once('legends', () => {
  const W = 3072, H = Math.round((W * KB_D) / KB_W), S = W / COLS
  const [c, g] = canvas(W, H)
  g.clearRect(0, 0, W, H)
  g.fillStyle = '#fff'
  g.textBaseline = 'middle'
  const font = (px: number, wgt = 400) => (g.font = `${wgt} ${px}px "SF Pro Display","Inter Variable","Segoe UI",system-ui,sans-serif`)
  KEYS.forEach((k) => {
    const q = keyRect(k)
    const cx = ((q.x + KB_W / 2) / KB_W) * W, cy = ((q.z - KB_Z + KB_D / 2) / KB_D) * H
    const w = (q.w / KB_W) * W, h = (q.d / KB_D) * H
    const l = cx - w / 2 + S * 0.13, r = cx + w / 2 - S * 0.13
    g.textAlign = 'center'
    if (k.code === 'Power') return
    if (k.fn) {
      drawFn(g, k.code, cx, cy - h * 0.14, S * 0.17)
      font(S * 0.125, 500)
      g.fillText(k.label, cx, cy + h * 0.27)
    } else if (k.half != null || k.code.startsWith('Arrow')) {
      const s = S * 0.085, a = { ArrowLeft: Math.PI, ArrowRight: 0, ArrowUp: -Math.PI / 2, ArrowDown: Math.PI / 2 }[k.code]!
      g.save(); g.translate(cx, cy); g.rotate(a)
      g.beginPath(); g.moveTo(s, 0); g.lineTo(-s * 0.8, -s); g.lineTo(-s * 0.8, s); g.fill(); g.restore()
    } else if (k.align !== 'c') {
      font(S * 0.165, 400)
      g.textAlign = k.align === 'l' ? 'left' : 'right'
      g.fillText(k.label, k.align === 'l' ? l : r, cy + h * 0.29)
      if (k.sub) { font(S * 0.21); g.fillText(k.sub, k.align === 'l' ? l : r, cy - h * 0.24) }
    } else if (k.shift) {
      font(S * 0.27, 400)
      g.fillText(k.shift, cx, cy - h * 0.21)
      g.fillText(k.label, cx, cy + h * 0.22)
    } else if (isLetter(k)) {
      font(S * 0.36, 400)
      g.fillText(k.label, cx, cy + S * 0.02)
    }
  })
  const t = tex(c)
  t.flipY = false
  return t
})
function drawFn(g: CanvasRenderingContext2D, code: string, x: number, y: number, s: number) {
  g.save(); g.translate(x, y); g.lineWidth = s * 0.13; g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineJoin = 'round'
  const sun = (r: number) => {
    g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke()
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; g.beginPath(); g.moveTo(Math.cos(a) * r * 1.8, Math.sin(a) * r * 1.8); g.lineTo(Math.cos(a) * r * 2.4, Math.sin(a) * r * 2.4); g.stroke() }
  }
  const tri = (dx: number, dir: number) => { g.beginPath(); g.moveTo(dx + dir * s * 0.42, 0); g.lineTo(dx - dir * s * 0.32, -s * 0.42); g.lineTo(dx - dir * s * 0.32, s * 0.42); g.fill() }
  const spk = (w: number) => {
    g.beginPath(); g.moveTo(-s * 0.7, -s * 0.2); g.lineTo(-s * 0.4, -s * 0.2); g.lineTo(0, -s * 0.5); g.lineTo(0, s * 0.5); g.lineTo(-s * 0.4, s * 0.2); g.lineTo(-s * 0.7, s * 0.2); g.fill()
    for (let i = 1; i <= w; i++) { g.beginPath(); g.arc(0, 0, s * 0.28 * i + s * 0.05, -0.8, 0.8); g.stroke() }
  }
  switch (code) {
    case 'F1': sun(s * 0.22); break
    case 'F2': sun(s * 0.32); break
    case 'F3': g.strokeRect(-s * 0.7, -s * 0.5, s * 0.8, s * 0.6); g.strokeRect(s * 0.25, -s * 0.5, s * 0.45, s * 0.25); g.strokeRect(s * 0.25, -s * 0.05, s * 0.45, s * 0.5); break
    case 'F4': g.beginPath(); g.arc(-s * 0.1, -s * 0.1, s * 0.42, 0, 7); g.moveTo(s * 0.22, s * 0.22); g.lineTo(s * 0.55, s * 0.55); g.stroke(); break
    case 'F5': g.beginPath(); g.roundRect(-s * 0.42, s * 0.12, s * 0.84, s * 0.2, s * 0.1); g.fill(); g.beginPath(); for (let i = 0; i < 5; i++) { const an = Math.PI * (1.1 + i * 0.2), c = Math.cos(an), n = Math.sin(an); g.moveTo(c * s * 0.36, n * s * 0.36); g.lineTo(c * s * 0.6, n * s * 0.6) } g.stroke(); break
    case 'F6': g.beginPath(); g.arc(0, 0, s * 0.5, 0.5, 4.4); g.quadraticCurveTo(-s * 0.15, s * 0.3, s * 0.44, s * 0.24); g.fill(); break
    case 'F7': tri(-s * 0.3, -1); tri(s * 0.35, -1); break
    case 'F8': tri(-s * 0.35, 1); g.fillRect(s * 0.2, -s * 0.4, s * 0.16, s * 0.8); g.fillRect(s * 0.5, -s * 0.4, s * 0.16, s * 0.8); break
    case 'F9': tri(-s * 0.35, 1); tri(s * 0.3, 1); break
    case 'F10': spk(0); g.beginPath(); g.moveTo(s * 0.25, -s * 0.25); g.lineTo(s * 0.7, s * 0.25); g.moveTo(s * 0.7, -s * 0.25); g.lineTo(s * 0.25, s * 0.25); g.stroke(); break
    case 'F11': spk(1); break
    case 'F12': spk(3); break
  }
  g.restore()
}

/** 键帽四周透出的背光 */
export const keyGlow = () => once('glow', () => {
  const W = 1024, H = Math.round((W * KB_D) / KB_W)
  const [c, g] = canvas(W, H)
  g.fillStyle = '#000'
  g.fillRect(0, 0, W, H)
  for (const pass of [{ b: 7, a: 0.5, e: 2 }, { b: 2, a: 0.9, e: 1 }]) {
    g.shadowColor = `rgba(255,255,255,${pass.a})`
    g.shadowBlur = pass.b
    g.fillStyle = `rgba(190,205,255,${pass.a * 0.5})`
    KEYS.forEach((k) => {
      const q = keyRect(k)
      const x = ((q.x - q.w / 2 + KB_W / 2) / KB_W) * W, y = ((q.z - q.d / 2 - KB_Z + KB_D / 2) / KB_D) * H
      g.fillRect(x - pass.e, y - pass.e, (q.w / KB_W) * W + pass.e * 2, (q.d / KB_D) * H + pass.e * 2)
    })
  }
  const t = tex(c)
  t.flipY = false
  return t
})

/** 芯片裸晶：递归划分功能区块，返回颜色、法线、粗糙度 */
export const dieMaps = () => once('die', () => {
  const N = 2048
  const r = rng(2026)
  const [c, g] = canvas(N, N)
  const [hC, h] = canvas(N, N)
  g.fillStyle = '#0b0a12'; g.fillRect(0, 0, N, N)
  h.fillStyle = '#404040'; h.fillRect(0, 0, N, N)
  // 硅片的薄膜干涉色：沿对角线连续过渡，区块之间只有细微差别
  const ramp = [[18, 52, 66], [30, 74, 92], [48, 72, 116], [82, 62, 112], [118, 66, 92], [134, 88, 66], [120, 98, 62]]
  const tone = (x: number, y: number) => { const t = Math.min(0.999, Math.max(0, (x * 0.62 + y * 0.38) / N + Math.sin(y / 420) * 0.05)) * (ramp.length - 1), i = t | 0, f = t - i, j = (r() - 0.5) * 0.24 + 0.94; return `rgb(${ramp[i].map((v, k) => Math.round((v + (ramp[i + 1][k] - v) * f) * j)).join(',')})` }
  const fill = (x: number, y: number, w: number, hh: number, as?: number) => {
    g.fillStyle = tone(x + w / 2, y + hh / 2); g.fillRect(x, y, w, hh)
    const lv = 70 + r() * 70
    h.fillStyle = `rgb(${lv},${lv},${lv})`; h.fillRect(x, y, w, hh)
    const kind = as ?? r()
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
    g.strokeStyle = 'rgba(4,6,10,.8)'; g.lineWidth = 3; g.strokeRect(x, y, w, hh)
    h.strokeStyle = '#202020'; h.lineWidth = 3; h.strokeRect(x, y, w, hh)
  }
  const split = (x: number, y: number, w: number, hh: number, d: number) => {
    if (d <= 0 || (w < 150 && hh < 150) || (d < 3 && r() < 0.16)) return fill(x, y, w, hh)
    const f = 0.3 + r() * 0.4
    if (w > hh) { split(x, y, w * f, hh, d - 1); split(x + w * f, y, w * (1 - f), hh, d - 1) }
    else { split(x, y, w, hh * f, d - 1); split(x, y + hh * f, w, hh * (1 - f), d - 1) }
  }
  // 版图：左侧两组 CPU 核心，中部系统缓存，右侧图形核心阵列，上下两边是内存接口
  const area = (x: number, y: number, w: number, hh: number, nx: number, ny: number, kind?: number, gap = 8) => { for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) fill(x + (i * w) / nx, y + (j * hh) / ny, w / nx - gap, hh / ny - gap, kind) }
  area(48, 48, N - 96, 96, 16, 1, 0.1, 6); area(48, N - 144, N - 96, 96, 16, 1, 0.1, 6)
  area(48, 160, 660, 700, 2, 3, 0.5); area(76, 190, 610, 90, 4, 1, 0.2, 10)
  area(48, 876, 660, 300, 3, 1, 0.2)
  area(48, 1192, 660, 340, 4, 2, 0.8)
  split(48, 1548, 652, 340, 3)
  area(724, 160, 220, 1728, 1, 9, 0.2)
  area(960, 160, 1040, 1728, 5, 8, 0.7)
  for (let i = 0; i < 5; i++) for (let j = 0; j < 8; j++) fill(960 + i * 208 + 60, 160 + j * 216 + 74, 80, 60, 0.2)
  // 金色供电网与焊盘环
  g.globalAlpha = 0.07; g.fillStyle = '#ffdfae'
  for (let i = 0; i < N; i += 64) { g.fillRect(i, 0, 3, N); g.fillRect(0, i, N, 3) }
  g.globalAlpha = 1
  for (let i = 24; i < N - 24; i += 26) for (const [x, y] of [[i, 12], [i, N - 28], [12, i], [N - 28, i]]) {
    g.fillStyle = '#d9a860'; g.fillRect(x, y, 15, 15); h.fillStyle = '#fff'; h.fillRect(x, y, 15, 15)
  }
  return { map: tex(c), normal: tex(normalFrom(hC, 2.2, false), false) }
})

/** 芯片顶盖蚀刻字样 */
export const chipLabel = () => once('chipLabel', () => {
  const [c, g] = canvas(1024, 1024)
  g.clearRect(0, 0, 1024, 1024)
  g.fillStyle = '#fff'
  const p = new Path2D(APPLE_PATH)
  g.save(); g.translate(212, 400); g.scale(1.22, 1.22); g.fill(p); g.restore()
  g.font = '600 196px "Inter Variable","SF Pro Display","Segoe UI",sans-serif'
  g.textBaseline = 'middle'
  g.fillText('M4', 408, 508)
  g.font = '500 74px "Inter Variable","SF Pro Display","Segoe UI",sans-serif'
  g.letterSpacing = '22px'
  g.fillText('MAX', 418, 640)
  return tex(c)
})

/** 主板：走线、过孔、焊盘与丝印 */
export const pcbMaps = () => once('pcb', () => {
  const W = 2048, H = 1024, r = rng(88)
  const [c, g] = canvas(W, H), [hC, h] = canvas(W, H), [mC, m] = canvas(W, H)
  g.fillStyle = '#0b0f10'; g.fillRect(0, 0, W, H)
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
  g.fillStyle = 'rgba(214,222,226,.42)'
  g.font = '9px "Consolas",monospace'
  for (let i = 0; i < 150; i++) g.fillText(`${'RCULQ'[(r() * 5) | 0]}${1000 + ((r() * 8999) | 0)}`, r() * W, r() * H)
  g.font = '600 26px "Consolas",monospace'
  g.fillText('MACVERSE 820-2026-A', 880, 990)
  const o = [tex(c, true, true), tex(normalFrom(hC, 1.6), false, true), tex(mC, false, true)] as const
  o.forEach((t) => t.repeat.set(1 / 2.4, 1 / 1.2))
  return { map: o[0], normal: o[1], orm: o[2] }
})

export const batteryLabel = () => once('battery', () => {
  const [c, g] = canvas(1024, 1024)
  g.fillStyle = '#101113'; g.fillRect(0, 0, 1024, 1024)
  g.strokeStyle = '#1c1d20'; g.lineWidth = 6; g.strokeRect(30, 30, 964, 964)
  g.fillStyle = '#c9cbd0'
  g.font = '600 54px "Inter Variable","Segoe UI",sans-serif'
  g.fillText('Li-ion Polymer', 90, 140)
  g.font = '34px "Inter Variable","Segoe UI",sans-serif'
  ;['Rechargeable Battery', '11.58 V  ⎓  8693 mAh', '100 Wh (simulated)', '可充电锂离子聚合物电池'].forEach((s, i) => g.fillText(s, 90, 220 + i * 54))
  g.strokeStyle = '#c9cbd0'; g.lineWidth = 4
  for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(150 + i * 130, 540, 44, 0, 7); g.stroke(); g.beginPath(); g.moveTo(125 + i * 130, 565); g.lineTo(175 + i * 130, 515); g.stroke() }
  g.fillStyle = '#c9cbd0'
  for (let i = 0, x = 90; i < 60; i++) { const w = 2 + ((i * 37) % 9); g.fillRect(x, 700, w, 110); x += w + 4 }
  return tex(c)
})
export const bottomText = () => once('bottomText', () => {
  const [c, g] = canvas(2048, 256)
  g.fillStyle = '#fff'; g.textAlign = 'center'
  g.font = '500 40px "Inter Variable","Segoe UI",sans-serif'
  g.fillText('MacBook Pro', 1024, 60)
  g.font = '27px "Inter Variable","Segoe UI",sans-serif'
  g.fillText('MacVerse procedural model · Assembled in your browser · Simulated device, not an Apple product', 1024, 122)
  g.fillText('Model MV-16  ·  Rated 20.3V ⎓ 4.7A  ·  Serial MV16-SAN-0001', 1024, 172)
  return tex(c)
})
export const roundGlow = () => once('roundGlow', () => {
  const [c, g] = canvas(256, 256)
  const k = g.createRadialGradient(128, 128, 0, 128, 128, 128)
  k.addColorStop(0, 'rgba(255,255,255,1)'); k.addColorStop(0.25, 'rgba(255,255,255,.55)'); k.addColorStop(0.6, 'rgba(255,255,255,.12)'); k.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = k; g.fillRect(0, 0, 256, 256)
  return tex(c)
})
/** 机身下方的烘焙接触阴影 */
export const contactShadow = () => once('contact', () => {
  const [c, g] = canvas(1024, 768)
  g.filter = 'blur(46px)'; g.fillStyle = 'rgba(0,0,0,.62)'; g.beginPath(); g.roundRect(150, 140, 724, 488, 50); g.fill()
  g.filter = 'blur(13px)'; g.fillStyle = 'rgba(0,0,0,.72)'; g.beginPath(); g.roundRect(184, 172, 656, 424, 40); g.fill()
  return tex(c)
})
export const fingerprint = () => once('finger', () => {
  const [c, g] = canvas(128, 128)
  g.strokeStyle = '#fff'; g.lineWidth = 2
  for (let i = 1; i < 8; i++) { g.beginPath(); g.ellipse(64, 70, i * 6, i * 7.4, 0, Math.PI * (0.9 + (i % 3) * 0.12), Math.PI * (2.2 - (i % 2) * 0.2)); g.stroke() }
  return tex(c)
})

export const eachCached = (f: (v: any) => void) => cache.forEach(f)
