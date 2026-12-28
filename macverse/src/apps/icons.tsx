// 自绘应用图标（SVG）。
import { useId, type ReactNode } from 'react'
import type { AppId } from './registry'

const R = 23
function Base({ a, b, children, id, ang = 90 }: { a: string; b: string; children?: ReactNode; id: string; ang?: number }) {
  return (
    <>
      <defs>
        <linearGradient id={id} gradientTransform={`rotate(${ang})`}><stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} /></linearGradient>
        <linearGradient id={id + 'h'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".55" /><stop offset=".12" stopColor="#fff" stopOpacity=".08" /><stop offset="1" stopColor="#fff" stopOpacity=".12" /></linearGradient>
      </defs>
      <rect x="2" y="2" width="96" height="96" rx={R} fill={`url(#${id})`} />
      {children}
      <rect x="2.6" y="2.600" width="94.8" height="94.8" rx={R - 0.6} fill="none" stroke={`url(#${id}h)`} strokeWidth="1.2" />
    </>
  )
}
const ticks = (n: number, r1: number, r2: number, cx = 50, cy = 50) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return `M${cx + Math.sin(a) * r1} ${cy - Math.cos(a) * r1}L${cx + Math.sin(a) * r2} ${cy - Math.cos(a) * r2}` }).join('')

const ICON: Record<AppId, (id: string, day: Date) => ReactNode> = {
  finder: (i) => (
    <Base id={i} a="#4db8ff" b="#0a6cf0"><path d="M54 2h21a23 23 0 0 1 23 23v50a23 23 0 0 1-23 23H58c-3-12-4-22-4-32H43C43 40 47 20 54 2Z" fill="#eef6ff" /><path d="M54 2C47 20 43 40 43 66h11c0 10 1 20 4 32" fill="none" stroke="#0b3a78" strokeWidth="2.600" /><path d="M29 32v10M71 32v10" stroke="#0b3a78" strokeWidth="4.600" strokeLinecap="round" /><path d="M23 63c15 15 40 15 55 0" stroke="#0b3a78" strokeWidth="4" fill="none" strokeLinecap="round" /></Base>
  ),
  safari: (i) => (
    <Base id={i} a="#fdfdfe" b="#dfe3ea"><defs><linearGradient id={i + 'c'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#36c6ff" /><stop offset="1" stopColor="#0a62e8" /></linearGradient></defs><circle cx="50" cy="50" r="39" fill={`url(#${i}c)`} /><path d={ticks(60, 32, 36)} stroke="#fff" strokeWidth="1" opacity=".75" /><path d={ticks(12, 30, 36)} stroke="#fff" strokeWidth="1.600" /><path d="M75 25 55 55 45 45Z" fill="#ff4338" /><path d="M25 75 45 45 55 55Z" fill="#fff" /></Base>
  ),
  notes: (i) => (
    <Base id={i} a="#fffefb" b="#f3f1ea"><path d="M2 32V25A23 23 0 0 1 25 2h50a23 23 0 0 1 23 23v7Z" fill="#ffca2c" /><path d="M2 32h96" stroke="#d9a514" strokeWidth="1.400" /><path d="M17 50h66M17 63h66M17 76h42" stroke="#c4c1b7" strokeWidth="3" strokeLinecap="round" /><circle cx="50" cy="17" r="0" /></Base>
  ),
  calculator: (i) => (
    <Base id={i} a="#5b5d63" b="#232428"><rect x="17" y="14" width="66" height="18" rx="5" fill="#101114" /><path d="M74 19v8" stroke="#ffb03a" strokeWidth="3" strokeLinecap="round" />{[0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((c) => <circle key={`${r}${c}`} cx={24 + c * 17.400} cy={44 + r * 17} r="6.600" fill={c === 3 ? '#ff9f0a' : r === 0 ? '#a8abb3' : '#74777f'} />))}</Base>
  ),
  photos: (i) => (
    <Base id={i} a="#ffffff" b="#eceef2"><g style={{ mixBlendMode: 'multiply' }}>{['#ff9f0a', '#ffd60a', '#a4d931', '#34c78a', '#3aa0ff', '#6e6bf2', '#c65bdb', '#ff4f5e'].map((c, k) => <ellipse key={c} cx="50" cy="29" rx="11.500" ry="19" fill={c} opacity=".85" transform={`rotate(${k * 45} 50 50)`} />)}</g></Base>
  ),
  music: (i) => (
    <Base id={i} a="#ff6b7d" b="#f4143f"><path d="M40 69V31.500l31-7V62" fill="none" stroke="#fff" strokeWidth="5.500" strokeLinejoin="round" /><path d="M40 39l31-7v-7.500l-31 7Z" fill="#fff" /><ellipse cx="33" cy="70" rx="10" ry="8" fill="#fff" /><ellipse cx="64" cy="63" rx="10" ry="8" fill="#fff" /></Base>
  ),
  calendar: (i, d) => (
    <Base id={i} a="#ffffff" b="#f0f0f3"><text x="50" y="27" textAnchor="middle" fontSize="15" fontWeight="600" fill="#ff3b30">{['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()]}</text><text x="50" y="77" textAnchor="middle" fontSize="52" fontWeight="300" fill="#1c1c1e" fontFamily="Inter Variable">{d.getDate()}</text></Base>
  ),
  clock: (i, d) => {
    const m = (d.getMinutes() / 60) * 360, h = ((d.getHours() % 12) / 12) * 360 + m / 12
    return <Base id={i} a="#2b2c30" b="#0c0c0e"><circle cx="50" cy="50" r="38" fill="#fdfdfd" /><path d={ticks(12, 30, 35)} stroke="#222" strokeWidth="2.600" /><path d="M50 52V30" stroke="#111" strokeWidth="4.600" strokeLinecap="round" transform={`rotate(${h} 50 50)`} /><path d="M50 54V20" stroke="#111" strokeWidth="3.200" strokeLinecap="round" transform={`rotate(${m} 50 50)`} /><path d="M50 58V19" stroke="#ff9500" strokeWidth="1.600" transform="rotate(140 50 50)" /><circle cx="50" cy="50" r="3" fill="#ff9500" /></Base>
  },
  terminal: (i) => (
    <Base id={i} a="#4a4c52" b="#17181b"><rect x="9" y="9" width="82" height="82" rx="17" fill="#0c0d0f" /><path d="M23 30l12 10-12 10" fill="none" stroke="#f2f3f5" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /><path d="M42 52h19" stroke="#f2f3f5" strokeWidth="5" strokeLinecap="round" /></Base>
  ),
  settings: (i) => (
    <Base id={i} a="#b4b7be" b="#666a73"><path d={ticks(24, 32, 40)} stroke="#2a2c31" strokeWidth="6" /><circle cx="50" cy="50" r="34" fill="#2a2c31" /><circle cx="50" cy="50" r="29" fill="none" stroke="#d6d9df" strokeWidth="5" /><circle cx="50" cy="50" r="9" fill="none" stroke="#d6d9df" strokeWidth="5" />{[0, 120, 240].map((a) => <path key={a} d="M50 41V23" stroke="#d6d9df" strokeWidth="5" transform={`rotate(${a} 50 50)`} />)}</Base>
  ),
  appstore: (i) => (
    <Base id={i} a="#2cc5ff" b="#0a62f0"><g stroke="#fff" strokeWidth="7.500" strokeLinecap="round"><path d="M55 24 34 61" /><path d="M45 24l25 44" /><path d="M21 62h36" /><path d="M66 62h13" /><path d="M29 70l-3 5M74 75l1.500 2.500" /></g></Base>
  ),
  vscode: (i) => (
    <Base id={i} a="#2f3440" b="#14161c"><path d="M69 17 86 25v50l-17 8L33 52l-12 9-6-3.500V42.500l6-3.500 12 9Z" fill="#249be8" /><path d="M69 17 86 25v50l-17 8Z" fill="#5cc0ff" /><path d="M69 36v28L50 50Z" fill="#171a21" /></Base>
  ),
  paint: (i) => (
    <Base id={i} a="#fff8ee" b="#f3dfc4"><path d="M49 17c-20 0-34 14-34 32 0 19 15 33 32 33 7 0 9-4 7-9-2-6 1-10 8-10h9c9 0 14-6 14-15 0-18-16-31-36-31Z" fill="#c78a52" /><circle cx="33" cy="42" r="6.500" fill="#ff453a" /><circle cx="48" cy="31" r="6.500" fill="#ffd60a" /><circle cx="66" cy="35" r="6.500" fill="#30d158" /><circle cx="31" cy="60" r="6.500" fill="#0a84ff" /><path d="M88 14 60 58" stroke="#5a3a22" strokeWidth="6" strokeLinecap="round" /><path d="M62 51c-7 2-9 9-13 13 9 2 17-1 18-9Z" fill="#7a5cff" /></Base>
  ),
  quicktime: (i) => (
    <Base id={i} a="#3c4150" b="#0d0f15"><defs><linearGradient id={i + 'q'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#6fe0ff" /><stop offset="1" stopColor="#2256f0" /></linearGradient></defs><circle cx="49" cy="49" r="28" fill="none" stroke={`url(#${i}q)`} strokeWidth="11" /><path d="M61 61 79 79" stroke={`url(#${i}q)`} strokeWidth="11" strokeLinecap="round" /></Base>
  ),
  textedit: (i) => (
    <Base id={i} a="#fefefe" b="#e6e8ec"><path d="M18 24h52M18 36h58M18 48h46M18 60h52M18 72h30" stroke="#b9bdc6" strokeWidth="3" strokeLinecap="round" /><path d="m86 22-36 44-3 12 11-6 36-43Z" fill="#6d7079" /><path d="m50 66-3 12 11-6Z" fill="#e8c79a" /></Base>
  ),
  activity: (i) => (
    <Base id={i} a="#3a3c42" b="#131417"><rect x="10" y="16" width="80" height="68" rx="13" fill="#07140d" /><path d="M10 38h80M10 50h80M10 62h80M30 16v68M50 16v68M70 16v68" stroke="#1b4a31" strokeWidth="1" /><path d="M12 55h16l6-14 9 32 9-44 8 32 5-10h23" fill="none" stroke="#3cf08a" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" /></Base>
  ),
  maps: (i) => (
    <Base id={i} a="#d7efc6" b="#a9d99a"><defs><clipPath id={i + 'm'}><rect x="2" y="2" width="96" height="96" rx={R} /></clipPath></defs><g clipPath={`url(#${i}m)`}><path d="M-5 62C25 50 40 80 105 60V105H-5Z" fill="#79c6f5" /><path d="M20-5 46 105" stroke="#fff" strokeWidth="13" /><path d="M-5 32 105 14" stroke="#ffd45c" strokeWidth="11" /></g><path d="M66 24c10 0 17 7 17 16 0 12-17 28-17 28S49 52 49 40c0-9 7-16 17-16Z" fill="#ff3b45" /><circle cx="66" cy="40" r="6.500" fill="#fff" /></Base>
  ),
  trash: (i) => (
    <><defs><linearGradient id={i} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#c9ced8" /><stop offset=".45" stopColor="#f7f9fc" /><stop offset="1" stopColor="#a9b0bd" /></linearGradient></defs><path d="M19 23h62l-7 66a8 8 0 0 1-8 7H34a8 8 0 0 1-8-7Z" fill={`url(#${i})`} opacity=".88" />{[31, 40, 50, 60, 69].map((x) => <path key={x} d={`M${x} 32 ${50 + (x - 50) * 0.82} 88`} stroke="#7f8794" strokeWidth="1.600" opacity=".6" />)}<ellipse cx="50" cy="23" rx="32" ry="7.500" fill="#e9edf3" stroke="#98a0ae" strokeWidth="2" /><ellipse cx="50" cy="23" rx="25" ry="4.600" fill="#69707c" /></>
  ),
  reminders: (i) => <Base id={i} a="#ffffff" b="#edeef1">{['#0a84ff', '#ff453a', '#ff9f0a'].map((c, k) => <g key={c}><circle cx="24" cy={28 + k * 22} r="7" fill={k ? 'none' : c} stroke={c} strokeWidth="3" /><path d={`M40 ${28 + k * 22}h${42 - k * 7}`} stroke="#c3c6cd" strokeWidth="4" strokeLinecap="round" /></g>)}</Base>,
  pomodoro: (i) => <Base id={i} a="#fff1ec" b="#ffd5c8"><circle cx="50" cy="56" r="29" fill="#f2452f" /><path d="M50 30c-8-8-17-6-20-3 7 1 9 6 20 5 11 1 13-4 20-5-3-3-12-5-20 3Z" fill="#3a9b46" /><path d="M50 56V40M50 56l10 6" stroke="#fff" strokeWidth="4.600" strokeLinecap="round" /></Base>,
  weather: (i) => <Base id={i} a="#2f8df5" b="#8fd0ff"><circle cx="38" cy="38" r="16" fill="#ffd23c" /><path d="M36 74a15 15 0 0 1 1-30 20 20 0 0 1 37 6 12.500 12.500 0 0 1 0 24Z" fill="#fff" /></Base>,
  g2048: (i) => <Base id={i} a="#f7e7c9" b="#e8c98f">{[['2', '#eee4da', '#776e65', 13, 13], ['0', '#f2b179', '#fff', 52, 13], ['4', '#f59563', '#fff', 13, 52], ['8', '#edc22e', '#fff', 52, 52]].map(([n, c, f, x, y]) => <g key={n as string}><rect x={x as number} y={y as number} width="35" height="35" rx="7" fill={c as string} /><text x={(x as number) + 17.500} y={(y as number) + 26} textAnchor="middle" fontSize="24" fontWeight="700" fill={f as string}>{n}</text></g>)}</Base>,
  mines: (i) => <Base id={i} a="#8f9bb0" b="#48536a"><path d={ticks(8, 20, 34)} stroke="#14171f" strokeWidth="7" strokeLinecap="round" /><circle cx="50" cy="50" r="23" fill="#14171f" /><circle cx="42" cy="42" r="6" fill="#fff" opacity=".85" /></Base>,
  piano: (i) => <Base id={i} a="#2b2d33" b="#0c0d10"><rect x="14" y="22" width="72" height="58" rx="6" fill="#fafafa" /><path d="M32 22v58M50 22v58M68 22v58" stroke="#9ea2ab" strokeWidth="1.500" /><path d="M27 22h10v34H27ZM45 22h10v34H45ZM63 22h10v34H63Z" fill="#111" /></Base>,
}
export function AppIcon({ id, size = 48, day }: { id: AppId; size?: number | string; day?: Date }) {
  const u = 'i' + useId().replace(/[^a-zA-Z0-9]/g, '')
  return <svg className="app-icon" viewBox="0 0 100 100" width={size} height={size} aria-hidden>{ICON[id]?.(u, day ?? new Date())}</svg>
}

export function FileIcon({ kind, ext, size = 56, thumb }: { kind: string; ext?: string; size?: number; thumb?: string | null }) {
  const u = 'f' + useId().replace(/[^a-zA-Z0-9]/g, '')
  if (kind === 'dir') return (
    <svg viewBox="0 0 100 84" width={size} height={size * 0.84} className="file-icon"><defs><linearGradient id={u} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8fd2ff" /><stop offset="1" stopColor="#3fa3f2" /></linearGradient></defs><path d="M6 14a7 7 0 0 1 7-7h21c3 0 4 1 6 3l4 4h43a7 7 0 0 1 7 7v50a7 7 0 0 1-7 7H13a7 7 0 0 1-7-7Z" fill="#3b95dd" /><path d="M6 27a5 5 0 0 1 5-5h78a5 5 0 0 1 5 5v44a7 7 0 0 1-7 7H13a7 7 0 0 1-7-7Z" fill={`url(#${u})`} /><path d="M7 27a4 4 0 0 1 4-4h78a4 4 0 0 1 4 4" fill="none" stroke="#fff" opacity=".6" /></svg>
  )
  if (thumb) return <span className="file-thumb" style={{ width: size, height: size }}><img src={thumb} alt="" draggable={false} /></span>
  const col = { image: '#30b0c7', audio: '#ff375f', video: '#5e5ce6', code: '#ff9f0a', text: '#8e8e93', binary: '#636366' }[kind] ?? '#8e8e93'
  return (
    <svg viewBox="0 0 80 100" width={size * 0.8} height={size} className="file-icon"><path d="M10 4h40l22 22v66a5 5 0 0 1-5 5H13a5 5 0 0 1-5-5V8a4 4 0 0 1 2-4Z" fill="#fbfbfd" stroke="#c9ccd4" /><path d="M50 4v17a5 5 0 0 0 5 5h17Z" fill="#dfe2e8" />{kind === 'text' ? <path d="M19 40h42M19 50h42M19 60h42M19 70h26" stroke="#c4c8d0" strokeWidth="3" strokeLinecap="round" /> : kind === 'audio' ? <path d="M33 68V44l18-4v22" fill="none" stroke={col} strokeWidth="4" /> : kind === 'video' ? <path d="M32 40v26l22-13Z" fill={col} /> : kind === 'code' ? <path d="m31 42-11 11 11 11M49 42l11 11-11 11" fill="none" stroke={col} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /> : <path d="m18 68 14-18 10 12 7-8 13 14Z" fill={col} />}<text x="40" y="89" textAnchor="middle" fontSize="12" fontWeight="700" fill={col}>{(ext || '').slice(0, 5).toUpperCase()}</text></svg>
  )
}
export function AppleMark({ size = 16, className }: { size?: number; className?: string }) {
  return <svg className={className} viewBox="0 0 170 170" width={size} height={size} fill="currentColor" aria-hidden><path d="M150.370 130.250c-2.450 5.660-5.350 10.870-8.710 15.660-4.580 6.530-8.330 11.050-11.220 13.560-4.480 4.120-9.280 6.230-14.420 6.350-3.690 0-8.140-1.050-13.320-3.180-5.197-2.120-9.973-3.170-14.340-3.170-4.580 0-9.492 1.050-14.746 3.170-5.262 2.130-9.501 3.240-12.742 3.350-4.929.210-9.842-1.960-14.746-6.520-3.130-2.730-7.045-7.410-11.735-14.040-5.032-7.080-9.169-15.290-12.410-24.650-3.471-10.110-5.211-19.900-5.211-29.378 0-10.857 2.346-20.221 7.045-28.068 3.693-6.303 8.606-11.275 14.755-14.925s12.793-5.510 19.948-5.629c3.915 0 9.049 1.211 15.429 3.591 6.362 2.388 10.447 3.599 12.238 3.599 1.339 0 5.877-1.416 13.570-4.239 7.275-2.618 13.415-3.702 18.445-3.275 13.630 1.100 23.870 6.473 30.680 16.153-12.190 7.386-18.220 17.731-18.100 31.002.110 10.337 3.860 18.939 11.230 25.769 3.340 3.170 7.070 5.620 11.220 7.360-.900 2.610-1.850 5.110-2.860 7.510zM119.110 7.240c0 8.102-2.960 15.667-8.860 22.669-7.120 8.324-15.732 13.134-25.071 12.375a25.222 25.222 0 0 1-.188-3.070c0-7.778 3.386-16.102 9.399-22.908 3.002-3.446 6.820-6.311 11.450-8.597 4.620-2.252 8.990-3.497 13.100-3.710.120 1.083.170 2.166.170 3.240z" /></svg>
}
const AV = [['#8f8fb4', '#4a4a72'], ['#dba183', '#9c5642'], ['#8fb8ab', '#3f7070'], ['#dcc08a', '#a07a3e'], ['#9a9da4', '#4a4d54'], ['#c9a0b0', '#7a5168']]
export const AVATARS = AV.map((_, i) => `g${i}`)
export function Avatar({ v, name, size = 40 }: { v: string; name: string; size?: number }) {
  const g = AV[+v.slice(1)] ?? AV[0]
  if (v.startsWith('data:')) return <img className="avatar" src={v} style={{ width: size, height: size }} alt="" />
  return <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.44, background: `linear-gradient(145deg,${g[0]},${g[1]})` }}>{name.slice(0, 1).toUpperCase()}</span>
}
