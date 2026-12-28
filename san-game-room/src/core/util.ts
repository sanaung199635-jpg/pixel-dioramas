export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t) }
export const smoother = (t: number) => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10) }
export const range = (t: number, a: number, b: number) => clamp((t - a) / (b - a))
/** 与帧率无关的指数阻尼 */
export const damp = (a: number, b: number, k: number, dt: number) => lerp(a, b, 1 - Math.exp(-k * dt))
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
export const TZ = 'Asia/Bangkok'

export function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export function fmtBytes(n: number) {
  if (n < 1000) return `${n} B`
  const u = ['KB', 'MB', 'GB']
  let i = -1
  do { n /= 1000; i++ } while (n >= 1000 && i < u.length - 1)
  return `${n.toFixed(n < 10 ? 1 : 0)} ${u[i]}`
}
/** 秒 → “1 小时 12 分” */
export function fmtPlay(s: number) {
  if (s < 60) return s < 1 ? '尚未游玩' : `${Math.round(s)} 秒`
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60)
  return h ? `${h} 小时 ${m} 分` : `${m} 分钟`
}
export const fmtDate = (t: number) => new Intl.DateTimeFormat('zh-CN', { timeZone: TZ, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(t)
/** 曼谷时区的日期键 YYYY-MM-DD */
export const dayKey = (t = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(t)
export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}
export function pickFile(accept: string): Promise<File | null> {
  return new Promise((res) => {
    const i = document.createElement('input')
    i.type = 'file'; i.accept = accept; i.style.display = 'none'
    document.body.appendChild(i)
    i.onchange = () => { res(i.files?.[0] ?? null); i.remove() }
    i.oncancel = () => { res(null); i.remove() }
    i.click()
  })
}
