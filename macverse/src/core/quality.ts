import { create } from 'zustand'

export type Tier = 'low' | 'medium' | 'high' | 'ultra'
export const TIERS: Record<Tier, { zh: string; en: string; dpr: number; samples: number; shadow: number; ao: boolean; bloom: boolean; dof: boolean; reflect: number; dust: number; env: number }> = {
  low: { zh: '低', en: 'Low', dpr: 0.85, samples: 0, shadow: 512, ao: false, bloom: false, dof: false, reflect: 0, dust: 0, env: 128 },
  medium: { zh: '中', en: 'Medium', dpr: 1, samples: 4, shadow: 1024, ao: false, bloom: true, dof: false, reflect: 0, dust: 160, env: 256 },
  high: { zh: '高', en: 'High', dpr: 1.5, samples: 4, shadow: 2048, ao: true, bloom: true, dof: true, reflect: 512, dust: 320, env: 256 },
  ultra: { zh: '极致', en: 'Ultra', dpr: 2, samples: 8, shadow: 4096, ao: true, bloom: true, dof: true, reflect: 1024, dust: 520, env: 512 },
}
export const ORDER: Tier[] = ['low', 'medium', 'high', 'ultra']

/** 依据显卡名称估计初始档位，之后由实时帧率自适应 */
function detect(): Tier {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (!gl) return 'low'
    const e = gl.getExtension('WEBGL_debug_renderer_info')
    const n = String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '')
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    if (/swiftshader|llvmpipe|software|basic render/i.test(n)) return 'low'
    if (/RTX|RX [6-9]\d{3}|Apple M\d+ (Pro|Max|Ultra)|Arc/i.test(n)) return 'ultra'
    if (/GTX|Radeon RX|Apple M\d/i.test(n)) return 'high'
    return 'medium'
  } catch { return 'medium' }
}

interface Q {
  tier: Tier
  auto: boolean
  /** 自适应像素比系数 0.55..1 */
  scale: number
  fps: number
  frameMs: number
  calls: number
  tris: number
  set(p: Partial<Q>): void
}
const saved = (() => { try { return JSON.parse(localStorage.getItem('macverse:quality') || 'null') } catch { return null } })()
export const useQuality = create<Q>((set) => ({
  tier: saved?.tier && !saved.auto ? saved.tier : typeof document === 'undefined' ? 'high' : detect(),
  auto: saved?.auto ?? true,
  scale: 1, fps: 60, frameMs: 16, calls: 0, tris: 0,
  set: (p) => set(p),
}))
useQuality.subscribe((s, p) => {
  if (s.tier !== p.tier || s.auto !== p.auto) try { localStorage.setItem('macverse:quality', JSON.stringify({ tier: s.tier, auto: s.auto })) } catch {}
})

/** 每帧调用一次；连续低帧先降像素比，再降档；余量充足时回升像素比 */
export function adaptive() {
  let n = 0, acc = 0, low = 0, high = 0
  return (dt: number) => {
    if (dt > 0.25) return
    acc += dt; n++
    if (acc < 1) return
    const fps = n / acc
    n = 0; acc = 0
    const q = useQuality.getState()
    q.set({ fps: Math.round(fps), frameMs: 1000 / fps })
    if (!q.auto) { if (q.scale !== 1) q.set({ scale: 1 }); return }
    if (fps < 44) { low++; high = 0 } else if (fps > 56) { high++; low = 0 } else { low = Math.max(0, low - 1); high = 0 }
    if (low >= 2) {
      low = 0
      if (q.scale > 0.62) q.set({ scale: Math.max(0.6, q.scale - 0.15) })
      else { const i = ORDER.indexOf(q.tier); if (i > 0) q.set({ tier: ORDER[i - 1], scale: 0.85 }) }
    } else if (high >= 8 && q.scale < 1) { high = 0; q.set({ scale: Math.min(1, q.scale + 0.1) }) }
  }
}
