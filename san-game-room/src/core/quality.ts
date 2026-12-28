import { create } from 'zustand'

export type Tier = 'low' | 'medium' | 'high' | 'cinema'
export interface TierCfg {
  zh: string; dpr: number; samples: number; shadow: number; ao: boolean; bloom: boolean; dof: boolean; dust: number; env: number; lod: number
  /** 产品摄影棚地面倒影分辨率 */ reflect: number
  /** 房间三面平面镜的分辨率：地板、黑玻璃茶几、落地窗（0 = 退回环境贴图反射） */ floor: number; table: number; window: number
  /** 地毯绒毛层数 */ pile: number
  /** 房间静止时逐帧累积，达到离线渲染的平滑度 */ still: boolean
}
export const TIERS: Record<Tier, TierCfg> = {
  low: { zh: '标准', dpr: 0.85, samples: 2, shadow: 1024, ao: false, bloom: true, dof: false, reflect: 256, dust: 0, env: 512, lod: 0, floor: 192, table: 0, window: 0, pile: 6, still: false },
  medium: { zh: '高画质', dpr: 1, samples: 4, shadow: 2048, ao: true, bloom: true, dof: true, reflect: 512, dust: 120, env: 512, lod: 1, floor: 384, table: 256, window: 0, pile: 10, still: false },
  high: { zh: '超高画质', dpr: 1.5, samples: 4, shadow: 2048, ao: true, bloom: true, dof: true, reflect: 512, dust: 200, env: 512, lod: 2, floor: 512, table: 512, window: 384, pile: 14, still: false },
  cinema: { zh: '摄影级', dpr: 2, samples: 8, shadow: 4096, ao: true, bloom: true, dof: true, reflect: 1024, dust: 320, env: 512, lod: 2, floor: 1024, table: 768, window: 768, pile: 18, still: true },
}
export const ORDER: Tier[] = ['low', 'medium', 'high', 'cinema']

/** 依据显卡名称估计初始档位，之后由实时帧率自适应 */
function detect(): Tier {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (!gl) return 'low'
    const e = gl.getExtension('WEBGL_debug_renderer_info')
    const n = String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '')
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    if (/swiftshader|llvmpipe|software|basic render/i.test(n)) return 'low'
    if (/RTX|RX [6-9]\d{3}|Apple M\d+ (Pro|Max|Ultra)|Arc/i.test(n)) return 'high'
    if (/GTX|Radeon RX|Apple M\d/i.test(n)) return 'high'
    return 'medium'
  } catch { return 'medium' }
}
interface Q { tier: Tier; auto: boolean; scale: number; fps: number; calls: number; tris: number; set(p: Partial<Q>): void }
const KEY = 'sgr:quality'
const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') } catch { return null } })()
export const useQuality = create<Q>((set) => ({
  tier: saved?.tier && TIERS[saved.tier as Tier] ? saved.tier : typeof document === 'undefined' ? 'high' : detect(),
  auto: saved?.auto ?? true, scale: 1, fps: 60, calls: 0, tris: 0, set: (p) => set(p),
}))
useQuality.subscribe((s, p) => { if (s.tier !== p.tier || s.auto !== p.auto) try { localStorage.setItem(KEY, JSON.stringify({ tier: s.tier, auto: s.auto })) } catch {} })

/** 动态分辨率：连续低帧先降像素比、再降档；余量充足时回升像素比 */
export function adaptive() {
  let n = 0, acc = 0, low = 0, high = 0
  return (dt: number) => {
    if (dt > 0.25) return
    acc += dt; n++
    if (acc < 1) return
    const fps = n / acc
    n = 0; acc = 0
    const q = useQuality.getState()
    q.set({ fps: Math.round(fps) })
    if (!q.auto) { if (q.scale !== 1) q.set({ scale: 1 }); return }
    if (q.tier !== 'cinema' && fps < 50 || fps < 34) { low++; high = 0 } else if (fps > 57) { high++; low = 0 } else { low = Math.max(0, low - 1); high = 0 }
    if (low >= 2) {
      low = 0
      if (q.scale > 0.62) q.set({ scale: Math.max(0.6, q.scale - 0.15) })
      else { const i = ORDER.indexOf(q.tier); if (i > 0) q.set({ tier: ORDER[i - 1], scale: 0.85 }) }
    } else if (high >= 8 && q.scale < 1) { high = 0; q.set({ scale: Math.min(1, q.scale + 0.1) }) }
  }
}
