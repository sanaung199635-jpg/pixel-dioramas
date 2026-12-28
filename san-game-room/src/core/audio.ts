// 界面与设备音效：全部用 WebAudio 实时合成，不使用任何录音或官方音效。
import { room, useRoom } from './store'

let ctx: AudioContext | null = null, master: GainNode, noise: AudioBuffer
let fan: { g: GainNode; f: BiquadFilterNode } | null = null, spin: { g: GainNode; o: OscillatorNode } | null = null
export function ac() {
  if (!ctx) {
    ctx = new AudioContext()
    master = ctx.createGain(); master.connect(ctx.destination); master.gain.value = room().volume
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const d = noise.getChannelData(0)
    let b = 0
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = 0.97 * b + 0.03 * w; d[i] = w * 0.35 + b * 3 }
    useRoom.subscribe((s, p) => { if (s.volume !== p.volume) master.gain.setTargetAtTime(s.volume, ctx!.currentTime, 0.05) })
  }
  return ctx
}
/** 首次用户手势后解锁 */
export const unlock = () => { const c = ac(); if (c.state === 'suspended') void c.resume() }

function tone(f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'sine', at = 0) {
  if (!ctx || ctx.state !== 'running') return
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain()
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur)
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05)
}
function hiss(dur: number, vol: number, freq: number, q = 1, at = 0, type: BiquadFilterType = 'bandpass', to = freq) {
  if (!ctx || ctx.state !== 'running') return
  const t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain()
  s.buffer = noise; s.loop = true; f.type = type; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(to, t + dur); f.Q.value = q
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(0.03, dur / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  s.connect(f).connect(g).connect(master); s.start(t, Math.random()); s.stop(t + dur + 0.05)
}
const S = {
  move: () => tone(760, 700, 0.05, 0.05), ok: () => { tone(520, 780, 0.09, 0.09); tone(1040, 1180, 0.12, 0.04, 'sine', 0.03) },
  back: () => tone(560, 380, 0.1, 0.07), deny: () => tone(180, 140, 0.16, 0.1, 'triangle'),
  open: () => { tone(300, 620, 0.22, 0.06); hiss(0.22, 0.02, 2000, 1, 0, 'bandpass', 4000) },
  trophy: () => { [659, 831, 988].forEach((f, i) => tone(f, f, 0.5, 0.08, 'sine', i * 0.09)) },
  power: () => { tone(880, 880, 0.1, 0.12); tone(110, 220, 0.8, 0.05, 'sine', 0.08) },
  off: () => { tone(660, 660, 0.08, 0.1); tone(660, 660, 0.08, 0.1, 'sine', 0.16) },
  eject: () => { tone(780, 780, 0.07, 0.1); hiss(0.7, 0.09, 700, 2, 0.1, 'bandpass', 420) },
  insert: () => { hiss(0.9, 0.09, 380, 2, 0, 'bandpass', 800); tone(90, 60, 0.12, 0.2, 'sine', 0.85) },
  seek: () => { for (let i = 0; i < 5; i++) hiss(0.05, 0.05, 1500 + i * 180, 8, i * 0.13 + Math.random() * 0.05) },
  box: () => { hiss(0.09, 0.16, 1700, 1.5); tone(240, 120, 0.07, 0.08, 'triangle') },
  tick: () => hiss(0.025, 0.1, 2600, 3), click: () => { hiss(0.02, 0.12, 3200, 2); tone(320, 180, 0.03, 0.05, 'triangle') },
  shutter: () => { hiss(0.05, 0.16, 2600, 1); hiss(0.07, 0.12, 1700, 1, 0.09) },
  join: () => { tone(440, 440, 0.09, 0.09); tone(660, 660, 0.14, 0.09, 'sine', 0.1) },
  assemble: () => { hiss(0.05, 0.1, 900, 2); tone(140, 80, 0.08, 0.12, 'triangle') },
}
export type Sfx = keyof typeof S
const uiOnly = new Set<Sfx>(['move', 'ok', 'back', 'deny', 'open'])
export const sfx = (k: Sfx) => { if (uiOnly.has(k) && !room().uiSound) return; if (ctx) S[k]() }

/** 风扇与光驱底噪：由主机状态每帧驱动 */
export function hum(fanV: number, discV: number) {
  if (!ctx || ctx.state !== 'running') return
  const on = room().ambience ? 1 : 0
  if (!fan) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain()
    s.buffer = noise; s.loop = true; f.type = 'lowpass'; g.gain.value = 0; s.connect(f).connect(g).connect(master); s.start(); fan = { g, f }
    const o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'triangle'; og.gain.value = 0; o.connect(og).connect(master); o.start(); spin = { g: og, o }
  }
  const t = ctx.currentTime
  fan.g.gain.setTargetAtTime(fanV * 0.035 * on, t, 0.2); fan.f.frequency.setTargetAtTime(140 + fanV * 520, t, 0.2)
  spin!.g.gain.setTargetAtTime(discV * 0.012 * on, t, 0.15); spin!.o.frequency.setTargetAtTime(50 + discV * 110, t, 0.3)
}
