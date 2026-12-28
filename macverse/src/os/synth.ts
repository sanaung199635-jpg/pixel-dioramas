// 纯计算的小型合成器：不依赖 WebAudio，可在后台线程运行。
import { rng } from '../core/util'
export const SR = 22050
export interface Track { seed: number; bpm: number; root: number; prog: number[][]; drums?: boolean }
type Wave = 'sine' | 'triangle' | 'sawtooth'
const LEN = 32
export function renderTrack(T: Track): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const N = SR * LEN, L = new Float32Array(N), R = new Float32Array(N), wetL = new Float32Array(N), wetR = new Float32Array(N), r = rng(T.seed)
  const beat = 60 / T.bpm, bar = beat * 4
  const note = (m: number, t: number, d: number, g: number, wave: Wave, cut: number, wet = 0, pan = 0) => {
    const hz = 440 * 2 ** ((m - 69 + ((r() - 0.5) * 9) / 100) / 12), s0 = Math.round(t * SR), n = Math.min(N - s0, Math.round(d * SR))
    if (n <= 0) return
    // 二阶低通（RBJ，Q = 1）
    const w = (2 * Math.PI * cut) / SR, cs = Math.cos(w), al = Math.sin(w) / 2, a0 = 1 + al, b1 = (1 - cs) / a0, b0 = b1 / 2, a1 = (-2 * cs) / a0, a2 = (1 - al) / a0
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, ph = 0
    const dp = hz / SR, at = Math.min(0.5, d * 0.25) * SR, decay = (0.0008 / g) ** (1 / Math.max(1, d * SR - at)), th = ((pan + 1) * Math.PI) / 4, gl = Math.cos(th), gr = Math.sin(th)
    let env = 0
    for (let i = 0; i < n; i++) {
      const x = wave === 'sine' ? Math.sin(2 * Math.PI * ph) : wave === 'sawtooth' ? 2 * ph - 1 : 1 - 4 * Math.abs(ph - 0.5)
      ph += dp; if (ph >= 1) ph -= 1
      const y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2
      x2 = x1; x1 = x; y2 = y1; y1 = y
      env = i < at ? (g * i) / at : env * decay
      const v = y * env, k = s0 + i
      L[k] += v * gl; R[k] += v * gr
      if (wet) { wetL[k] += v * gl * wet; wetR[k] += v * gr * wet }
    }
  }
  const kick = (t: number) => {
    const s0 = Math.round(t * SR), n = Math.min(N - s0, (0.26 * SR) | 0); let ph = 0
    for (let i = 0; i < n; i++) { const s = i / SR, f = s < 0.12 ? 130 * (42 / 130) ** (s / 0.12) : 42; ph += f / SR; const v = Math.sin(2 * Math.PI * ph) * 0.5 * (0.002) ** (s / 0.24) * 0.707; L[s0 + i] += v; R[s0 + i] += v }
  }
  const hat = (t: number, g: number) => {
    const s0 = Math.round(t * SR), n = Math.min(N - s0, (0.06 * SR) | 0); let p = 0
    for (let i = 0; i < n; i++) { const x = (r() * 2 - 1) * (1 - i / n) ** 3, v = (x - p) * 0.6 * g * 0.707; p = x; L[s0 + i] += v; R[s0 + i] += v }
  }
  for (let b = 0; b * bar < LEN; b++) {
    const ch = T.prog[b % 4], t = b * bar
    ch.forEach((n, k) => { note(T.root + n, t, bar * 1.15, 0.075, 'sawtooth', 620, 0, k * 0.3 - 0.45); note(T.root + n + 0.06, t, bar * 1.15, 0.06, 'triangle', 1500) })
    note(T.root + ch[0] - 12, t, bar * 0.9, 0.22, 'sine', 400)
    for (let e = 0; e < 8; e++) if (r() < 0.72) note(T.root + 12 + ch[(r() * 4) | 0] + (r() < 0.2 ? 12 : 0), t + e * beat * 0.5, 0.05 + beat * 0.9, 0.09, 'triangle', 3200, 0.5, r() - 0.5)
    if (T.drums && b > 1) for (let q = 0; q < 4; q++) { const k = t + q * beat; if (k > LEN - 1) break; if (q % 2 === 0) kick(k); hat(k + beat / 2, q % 2 ? 0.22 : 0.08) }
  }
  // 回声与总音量淡入淡出
  const D = Math.round(beat * 0.75 * SR), fin = 1.2 * SR, out = N - 3 * SR
  for (let i = 0; i < N; i++) {
    if (i >= D) { const a = wetL[i - D], b = wetR[i - D]; wetL[i] += a * 0.36; wetR[i] += b * 0.36; L[i] += a; R[i] += b }
    const g = 0.7 * Math.min(1, i / fin, 1 - (i - out) / (N - out)); L[i] *= g; R[i] *= g
  }
  return [L, R]
}
