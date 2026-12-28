// 三首示例曲目：离线合成为 WAV，无需任何音频素材。
import { renderTrack, SR } from './synth'

export const TRACKS = [
  { zh: '晨雾', en: 'Morning Mist', artist: 'MacVerse Synth', bpm: 72, root: 57, prog: [[0, 7, 12, 16], [-4, 3, 8, 12], [-7, 0, 5, 9], [-2, 5, 10, 14]], seed: 4, drums: false },
  { zh: '河畔夜航', en: 'Night Ferry', artist: 'MacVerse Synth', bpm: 96, root: 53, prog: [[0, 7, 10, 15], [5, 12, 15, 20], [-2, 5, 10, 14], [3, 10, 14, 19]], seed: 9, drums: true },
  { zh: '轨道', en: 'Orbit', artist: 'MacVerse Synth', bpm: 116, root: 50, prog: [[0, 7, 12, 15], [-4, 3, 8, 12], [3, 10, 15, 19], [-2, 5, 10, 14]], seed: 15, drums: true },
]
const cache = new Map<number, Promise<Blob>>()
export function trackBlob(i: number) {
  if (!cache.has(i)) cache.set(i, synth(i).catch((e) => { cache.delete(i); throw e }))
  return cache.get(i)!
}
/** 在后台线程合成，界面不会卡顿；线程不可用时退回主线程 */
function synth(i: number): Promise<Blob> {
  const main = async () => pcm(renderTrack(TRACKS[i] ?? TRACKS[0]), SR)
  let w: Worker
  try { w = new Worker(new URL('./synth.worker.ts', import.meta.url), { type: 'module' }) } catch { return main() }
  return new Promise<Blob>((ok, no) => {
    w.onmessage = (e: MessageEvent<Float32Array[]>) => { w.terminate(); ok(pcm(e.data, SR)) }
    w.onerror = () => { w.terminate(); main().then(ok, no) }
    w.postMessage(TRACKS[i] ?? TRACKS[0])
  })
}
export const wav = (b: AudioBuffer) => pcm(Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i)), b.sampleRate)
function pcm(d: Float32Array[], rate: number): Blob {
  const n = d[0].length, ch = d.length, v = new DataView(new ArrayBuffer(44 + n * ch * 2))
  const s = (o: number, t: string) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)) }
  s(0, 'RIFF'); v.setUint32(4, 36 + n * ch * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true); v.setUint32(24, rate, true); v.setUint32(28, rate * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * ch * 2, true)
  for (let i = 0, o = 44; i < n; i++) for (let k = 0; k < ch; k++, o += 2) v.setInt16(o, Math.max(-1, Math.min(1, d[k][i])) * 32767, true)
  return new Blob([v.buffer], { type: 'audio/wav' })
}
