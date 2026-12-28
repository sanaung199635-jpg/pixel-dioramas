import { expect, it } from 'vitest'
import { renderTrack } from '../src/os/synth'
import { TRACKS } from '../src/os/tracks'
it('每首内置曲目都有声音、不失真、无异常值、收尾静音', () => {
  for (const t of TRACKS) {
    const [l, r] = renderTrack(t); let peak = 0, sum = 0
    for (const c of [l, r]) for (const v of c) { if (!Number.isFinite(v)) throw new Error('NaN'); peak = Math.max(peak, Math.abs(v)); sum += v * v }
    expect(peak).toBeGreaterThan(0.1); expect(peak).toBeLessThan(1); expect(Math.sqrt(sum / l.length / 2)).toBeGreaterThan(0.02); expect(Math.abs(l[l.length - 1])).toBeLessThan(0.001)
  }
})
