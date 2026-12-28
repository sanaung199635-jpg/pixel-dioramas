// 所有提示音都由 WebAudio 实时合成，不依赖音频素材。
let ctx: AudioContext | null = null
export function audio() {
  if (!ctx) ctx = new AudioContext()
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  return ctx
}
let muted = false
let volume = 0.6
export const setSystemVolume = (v: number, m: boolean) => { volume = v; muted = m }
export const systemGain = () => (muted ? 0 : volume)

function tone(freq: number, at: number, dur: number, gain: number, type: OscillatorType = 'sine') {
  const c = audio()
  const o = c.createOscillator(), g = c.createGain()
  o.type = type
  o.frequency.value = freq
  const t = c.currentTime + at
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(gain * systemGain(), t + 0.015)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g).connect(c.destination)
  o.start(t)
  o.stop(t + dur + 0.05)
}
const armed = () => systemGain() > 0 && (navigator as any).userActivation?.hasBeenActive !== false

export function chime() {
  if (!armed()) return
  ;[92.5, 185, 277.18, 370, 466.16, 740].forEach((f, i) => tone(f, 0, 2.6, 0.11 / (1 + i * 0.35), i < 2 ? 'triangle' : 'sine'))
}
export function ding() {
  if (!armed()) return
  tone(880, 0, 0.5, 0.09)
  tone(1318, 0.09, 0.6, 0.07)
}
export function alarmTone() {
  for (let i = 0; i < 6; i++) { tone(988, i * 0.32, 0.2, 0.16, 'triangle'); tone(1318, i * 0.32 + 0.1, 0.2, 0.12, 'triangle') }
}
export function keyClick() {
  if (!armed()) return
  const c = audio()
  const len = 0.03
  const b = c.createBuffer(1, c.sampleRate * len, c.sampleRate)
  const d = b.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 5)
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
  s.buffer = b
  f.type = 'bandpass'
  f.frequency.value = 2400 + Math.random() * 600
  g.gain.value = 0.22 * systemGain()
  s.connect(f).connect(g).connect(c.destination)
  s.start()
}
